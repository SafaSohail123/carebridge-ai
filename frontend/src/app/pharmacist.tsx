import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import axios from "axios";
import { useTranslation } from "react-i18next";

import { MedicineScheduleCard } from "../components/MedicineScheduleCard";
import {
  SymptomIntakeFlow,
  type SymptomIntakePayload,
} from "../components/SymptomIntakeFlow";
import { RADIUS } from "../constants/carebridge";
import { getGoogleMapsUrl } from "../data/hospitals";
import { VERIFIED_PHARMACIES } from "../data/pharmacies";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  askPharmacist,
  fetchMedicineById,
  isAuthRequiredError,
  reviewPrescription,
  suggestMedicines,
  type ApiMedicineRecord,
  type MedicineSuggestion,
  type PharmacistRequest,
  type PharmacistResponse,
  type PrescriptionReviewResponse,
} from "../services/api";
import { recordSessionActivity } from "../state/activityBus";
import { onClearConsultation } from "../state/consultationBus";
import {
  clearConfirmedPrescriptions,
  saveConfirmedPrescription,
  type ConfirmedPrescriptionRecord,
  type ConfirmedPrescriptionSource,
} from "../state/prescriptionSession";
import {
  Text,
  TextInput,
  shadow,
  useAppTheme,
  useColors,
  useResponsive,
  type ColorScheme,
  type ThemeColors,
} from "../theme";
import { isConfirmedOtc, isConfirmedRx } from "../utils/medicineFormat";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

type ActiveMode = "home" | "symptoms" | "medicine" | "prescription" | "alternatives";

type SelectedFile = {
  uri: string;
  name: string;
  mimeType: string;
  isImage: boolean;
  fromCamera?: boolean;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: PharmacistResponse | PrescriptionReviewResponse;
  details?: Record<number, ApiMedicineRecord>;
  isError?: boolean;
  retryPayload?: PharmacistRequest;
};

const QUICK_CITIES = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Peshawar",
  "Multan",
  "Hyderabad",
  "Quetta",
];

function PulsingHeartIcon() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.22,
          duration: 180,
          easing: Easing.out(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 160,
          easing: Easing.in(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1.14,
          duration: 150,
          easing: Easing.out(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 240,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.delay(950),
      ])
    );

    if (!reducedMotion) loop.start();
    return () => loop.stop();
  }, [scale, reducedMotion]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name="heart" size={14} color={COLORS.mintAccent} />
    </Animated.View>
  );
}

function getRxBadge(
  COLORS: ThemeColors,
  status: string | null | undefined,
  t: (key: string) => string
) {
  if (isConfirmedRx(status)) {
    return {
      label: t("medicines.rxRequired"),
      bg: COLORS.warningBg,
      border: COLORS.warningBorder,
      text: COLORS.warningText,
    };
  }
  if (isConfirmedOtc(status)) {
    return {
      label: t("medicines.noRx"),
      bg: COLORS.mintSurface,
      border: COLORS.mintBorder,
      text: COLORS.primary,
    };
  }
  return null;
}

export default function PharmacistScreen() {
  const COLORS = useColors();
  const { scheme } = useAppTheme();
  const { backIcon, isRtl, aiLanguage } = usePreferences();
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams();
  const router = useRouter();
  const { width, gutter } = useResponsive();
  const isDesktop = width >= 820;
  const reverseRow = Platform.OS !== "web" && isRtl;
  const styles = useMemo(
    () => createStyles(COLORS, scheme, isRtl, reverseRow),
    [COLORS, scheme, isRtl, reverseRow]
  );
  const webPointer =
    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const abortRef = useRef<AbortController | null>(null);
  const suggestCounter = useRef(0);
  const lastPayloadRef = useRef<PharmacistRequest | null>(null);

  const [activeMode, setActiveMode] = useState<ActiveMode>(
    params.mode === "with"
      ? "prescription"
      : params.focus === "symptoms"
      ? "symptoms"
      : "home"
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composerText, setComposerText] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingElapsedSec, setLoadingElapsedSec] = useState(0);
  const [inlineError, setInlineError] = useState("");

  useEffect(() => {
    if (!loading) {
      setLoadingElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setLoadingElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [loading]);

  // Autocomplete & spelling confirmation
  const [confirmedSelection, setConfirmedSelection] =
    useState<MedicineSuggestion | null>(null);
  const [liveSuggestions, setLiveSuggestions] = useState<MedicineSuggestion[]>([]);
  const [livePrompt, setLivePrompt] = useState<string | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);

  // Per-card UI expand toggles
  const [openMoreInfoIds, setOpenMoreInfoIds] = useState<Record<string, boolean>>({});
  const [openPharmaciesIds, setOpenPharmaciesIds] = useState<Record<string, boolean>>({});
  const [openSourcesMsgIds, setOpenSourcesMsgIds] = useState<Record<string, boolean>>({});

  // Prescription Review state (in-memory only)
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [rxMedicineName, setRxMedicineName] = useState("");
  const [rxStrength, setRxStrength] = useState("");
  const [rxQuantity, setRxQuantity] = useState("");
  const [rxDosage, setRxDosage] = useState("");
  const [rxFrequency, setRxFrequency] = useState("");
  const [rxTiming, setRxTiming] = useState("");
  const [rxDuration, setRxDuration] = useState("");
  const [rxFood, setRxFood] = useState("");
  const [rxNotes, setRxNotes] = useState("");
  const [rxReviewDraft, setRxReviewDraft] =
    useState<ConfirmedPrescriptionRecord | null>(null);
  const [rxConfirmedRecord, setRxConfirmedRecord] =
    useState<ConfirmedPrescriptionRecord | null>(null);

  const responseLang: "en" | "ur" =
    aiLanguage === "ur"
      ? "ur"
      : aiLanguage === "en"
      ? "en"
      : i18n.language?.startsWith("ur")
      ? "ur"
      : "en";

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }, []);

  useEffect(() => {
    recordSessionActivity({
      labelKey: "activity.visitedPharmacist",
      path: params.mode === "with" ? "/pharmacist?mode=with" : "/pharmacist",
      icon: params.mode === "with" ? "scan-outline" : "chatbubbles-outline",
    });
  }, [params.mode]);

  const resetConversation = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages([]);
    setActiveMode("home");
    setComposerText("");
    setInlineError("");
    setConfirmedSelection(null);
    setLiveSuggestions([]);
    setLivePrompt(null);
    setOpenMoreInfoIds({});
    setOpenPharmaciesIds({});
    setOpenSourcesMsgIds({});
    setSelectedFile(null);
    setRxMedicineName("");
    setRxStrength("");
    setRxQuantity("");
    setRxDosage("");
    setRxFrequency("");
    setRxTiming("");
    setRxDuration("");
    setRxFood("");
    setRxNotes("");
    setRxReviewDraft(null);
    setRxConfirmedRecord(null);
    lastPayloadRef.current = null;
    clearConfirmedPrescriptions();
  }, []);

  useEffect(() => onClearConsultation(resetConversation), [resetConversation]);

  // Sync URL params (deep-links from Directory & Dashboard)
  useEffect(() => {
    if (params.mode === "with") setActiveMode("prescription");
    else if (params.focus === "symptoms") setActiveMode("symptoms");
  }, [params.mode, params.focus]);

  useEffect(() => {
    const rawId =
      typeof params.medicine_id === "string" ? Number(params.medicine_id) : NaN;
    const rawName =
      typeof params.medicine_name === "string"
        ? params.medicine_name.trim()
        : "";
    if (!Number.isFinite(rawId) || rawId <= 0) return;

    const targetMode: ActiveMode =
      params.mode === "with" ? "prescription" : "medicine";
    let cancelled = false;
    setActiveMode(targetMode);

    fetchMedicineById(rawId)
      .then((res) => {
        if (cancelled || !res?.medicine) return;
        const m = res.medicine;
        const sug: MedicineSuggestion = {
          id: m.id,
          name: m.name,
          ingredients: m.ingredients ?? null,
          strength: m.strength ?? null,
          formulation: m.formulation ?? null,
          normalized_dosage_form: m.normalized_dosage_form ?? null,
          dosage_form_source: m.dosage_form_source ?? null,
          manufacturer: m.manufacturer ?? null,
          prescription_status: m.prescription_status ?? null,
          source_file: m.source_file,
          source_record_id: m.source_record_id ?? null,
          source_row_number: m.source_row_number,
          authority_type: m.authority_type,
          verification_status: m.verification_status,
          jurisdiction: m.jurisdiction,
          match_type: "exact",
          matched_field: "brand",
          similarity_score: 1,
          edit_distance: 0,
          requires_confirmation: false,
        };
        setConfirmedSelection(sug);
        if (targetMode === "prescription") {
          setRxMedicineName(m.name);
          setRxStrength(m.strength ?? "");
        } else {
          setComposerText(
            `${m.name}${m.strength ? ` ${m.strength}` : ""} uses and side effects`
          );
        }
      })
      .catch(() => {
        if (cancelled || !rawName) return;
        const strength =
          typeof params.strength === "string" ? params.strength : null;
        const form = typeof params.form === "string" ? params.form : null;
        setConfirmedSelection({
          id: rawId,
          name: rawName,
          strength,
          normalized_dosage_form: form,
          source_file: "",
          source_row_number: 0,
          authority_type: "",
          verification_status: "",
          jurisdiction: "",
          match_type: "exact",
          matched_field: "brand",
          similarity_score: 1,
          edit_distance: 0,
          requires_confirmation: false,
        });
        if (targetMode === "prescription") {
          setRxMedicineName(rawName);
          setRxStrength(strength ?? "");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    params.mode,
    params.medicine_id,
    params.medicine_name,
    params.strength,
    params.form,
  ]);

  // Live spelling & autocomplete suggestions for composer
  useEffect(() => {
    const raw = composerText.trim();
    if (
      raw.length < 2 ||
      activeMode === "prescription" ||
      activeMode === "symptoms"
    ) {
      setLiveSuggestions([]);
      setLivePrompt(null);
      return;
    }
    if (
      confirmedSelection &&
      raw.toLowerCase().includes(confirmedSelection.name.toLowerCase())
    ) {
      setLiveSuggestions([]);
      return;
    }

    const NON_MED_TOKENS = new Set([
      "side", "effect", "effects", "use", "uses", "used", "for", "about", "what",
      "is", "are", "the", "a", "an", "and", "or", "to", "of", "in", "on", "with",
      "how", "can", "should", "take", "alternative", "alternatives", "substitute",
      "instead", "please", "tell", "me", "my", "check", "dose", "dosage", "info",
      "information", "review", "find", "hai", "hain", "aur", "mein", "ka", "ki",
      "ke", "kya", "dard", "bukhar", "khansi", "gala", "kharab", "pait", "sar",
      "tablet", "tablets", "capsule", "capsules", "syrup", "drops", "cream",
      "ointment", "gel", "inhaler", "injection", "spray", "sachet", "patch",
    ]);
    const parts = raw
      .replace(/[^A-Za-z0-9\s\-]/g, " ")
      .split(/\s+/)
      .filter((p) => p.length >= 3 && !/^\d/.test(p) && !NON_MED_TOKENS.has(p.toLowerCase()));
    if (parts.length === 0) {
      setLiveSuggestions([]);
      setLivePrompt(null);
      return;
    }
    const term = parts.length === 1 ? parts[0] : parts[0];
    const reqId = ++suggestCounter.current;
    const timer = setTimeout(async () => {
      setSuggestLoading(true);
      try {
        const res = await suggestMedicines(term, { limit: 5 });
        if (reqId === suggestCounter.current) {
          setLiveSuggestions(res.suggestions);
          setLivePrompt(
            res.needs_confirmation ? res.confirmation_prompt ?? null : null
          );
        }
      } catch {
        if (reqId === suggestCounter.current) setLiveSuggestions([]);
      } finally {
        if (reqId === suggestCounter.current) setSuggestLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [composerText, activeMode, confirmedSelection]);

  const enrichDetails = useCallback(
    async (
      resp: PharmacistResponse | PrescriptionReviewResponse
    ): Promise<Record<number, ApiMedicineRecord>> => {
      if (!resp.sources || resp.sources.length === 0) return {};
      const ids = Array.from(new Set(resp.sources.map((s) => s.id))).slice(0, 4);
      const map: Record<number, ApiMedicineRecord> = {};
      const outcomes = await Promise.allSettled(
        ids.map((id) => fetchMedicineById(id))
      );
      outcomes.forEach((o) => {
        if (o.status === "fulfilled" && o.value?.medicine) {
          map[o.value.medicine.id] = o.value.medicine;
        }
      });
      return map;
    },
    []
  );

  const sendConsult = useCallback(
    async (payload: PharmacistRequest, userBubbleText: string) => {
      setInlineError("");
      setLiveSuggestions([]);
      setLivePrompt(null);
      lastPayloadRef.current = payload;

      const userMsgId = `u-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", text: userBubbleText },
      ]);
      scrollToBottom();

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      try {
        const resp = await askPharmacist(
          { ...payload, response_language: responseLang },
          controller.signal
        );
        const details = await enrichDetails(resp);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: resp.structured.summary,
            response: resp,
            details,
          },
        ]);
        scrollToBottom();
      } catch (err) {
        if (
          axios.isCancel(err) ||
          (err instanceof Error && err.name === "CanceledError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        const authMsg = isAuthRequiredError(err)
          ? t("demoAccess.authRequiredError")
          : null;
        const serverDetail =
          axios.isAxiosError(err) &&
          typeof err.response?.data?.detail === "string"
            ? err.response.data.detail
            : null;
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text: authMsg || serverDetail || t("aiChat.requestFailedMessage"),
            isError: true,
            retryPayload: payload,
          },
        ]);
        scrollToBottom();
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [enrichDetails, responseLang, scrollToBottom, t]
  );

  const handleCancelRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const handleSendComposer = () => {
    const clean = composerText.trim();
    if (clean.length < 2 || loading) return;
    const intentMode =
      activeMode === "alternatives"
        ? "alternatives"
        : activeMode === "medicine"
        ? "medicine_info"
        : undefined;
    const payload: PharmacistRequest = {
      symptoms: clean,
      confirmed_medicine: confirmedSelection?.name,
      confirmed_record_id: confirmedSelection?.id,
      intent: intentMode,
    };
    setComposerText("");
    if (activeMode === "home") setActiveMode("medicine");
    void sendConsult(payload, clean);
  };

  const handleSymptomIntakeSubmit = (intake: SymptomIntakePayload) => {
    const catText = intake.categories.join(", ");
    const free = intake.symptomsText.trim();
    const combined = [free, catText].filter(Boolean).join(" — ") || "General symptoms";
    const summaryParts = [
      combined,
      intake.age ? `Age: ${intake.age}` : "",
      intake.duration ? `Duration: ${intake.duration}` : "",
      intake.severity ? `Severity: ${intake.severity}` : "",
      intake.city ? `City: ${intake.city}` : "",
    ].filter(Boolean);

    setActiveMode("medicine");
    void sendConsult(
      {
        intent: "symptoms",
        patient_for: intake.patientFor,
        age: intake.age.trim() ? Number(intake.age) : null,
        weight: intake.weight.trim() ? Number(intake.weight) : null,
        symptom_categories: intake.categories,
        symptoms: combined,
        duration: intake.duration || undefined,
        severity: intake.severity || undefined,
        discomfort_location: intake.discomfortLocation.trim() || undefined,
        city: intake.city || undefined,
        allergies: intake.allergies.trim(),
        medications: intake.medications.trim(),
        conditions: intake.conditions.trim(),
        pregnancy_breastfeeding:
          intake.pregnancyBreastfeeding !== "na"
            ? intake.pregnancyBreastfeeding
            : undefined,
        additional_details: intake.additionalDetails.trim() || undefined,
      },
      summaryParts.join(" · ")
    );
  };

  const handleCityQuickReply = (city: string) => {
    const base = lastPayloadRef.current;
    if (!base || loading) return;
    void sendConsult(
      { ...base, city, intent: "find_care" },
      `${t("aiChat.findCareInCity", { city })}`
    );
  };

  const handleConfirmMedicineSuggestion = (
    item: MedicineSuggestion,
    autoAsk = false
  ) => {
    setConfirmedSelection(item);
    setLiveSuggestions([]);
    setLivePrompt(null);
    if (autoAsk) {
      setComposerText("");
      const intentMode =
        activeMode === "alternatives" ? "alternatives" : "medicine_info";
      const label = `${item.name}${item.strength ? ` ${item.strength}` : ""}`;
      void sendConsult(
        {
          symptoms: label,
          confirmed_medicine: item.name,
          confirmed_record_id: item.id,
          intent: intentMode,
        },
        intentMode === "alternatives"
          ? `${t("aiChat.alternativesFor")} ${label}`
          : label
      );
    }
  };

  // Prescription Scanner / Upload handlers
  const scanWithCamera = async () => {
    setInlineError("");
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setInlineError(t("pharmacist.cameraPermissionDenied"));
        return;
      }
      const shot = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (!shot.canceled && shot.assets[0]) {
        const asset = shot.assets[0];
        setSelectedFile({
          uri: asset.uri,
          name: asset.fileName || "scanned_prescription.jpg",
          mimeType: asset.mimeType || "image/jpeg",
          isImage: true,
          fromCamera: true,
        });
      }
    } catch {
      setInlineError(t("pharmacist.cameraUnavailableWeb"));
    }
  };

  const pickImage = async () => {
    setInlineError("");
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      setSelectedFile({
        uri: asset.uri,
        name: asset.fileName || "prescription.jpg",
        mimeType: asset.mimeType || "image/jpeg",
        isImage: true,
      });
    }
  };

  const pickDocument = async () => {
    setInlineError("");
    const res = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "text/plain", "image/*"],
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      const mime = asset.mimeType || "application/pdf";
      setSelectedFile({
        uri: asset.uri,
        name: asset.name || "prescription.pdf",
        mimeType: mime,
        isImage: mime.startsWith("image/"),
      });
    }
  };

  const buildRxDraft = (): ConfirmedPrescriptionRecord | null => {
    const cleanName = (
      rxMedicineName.trim() ||
      confirmedSelection?.name ||
      ""
    ).trim();
    const hasManual = Boolean(
      cleanName ||
        rxStrength.trim() ||
        rxQuantity.trim() ||
        rxDosage.trim() ||
        rxFrequency.trim() ||
        rxTiming.trim() ||
        rxDuration.trim() ||
        rxFood.trim()
    );
    if (!hasManual && !selectedFile) return null;

    const norm = (s?: string | null) =>
      (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const nameMatch =
      !confirmedSelection ||
      !rxMedicineName.trim() ||
      norm(rxMedicineName).includes(norm(confirmedSelection.name)) ||
      norm(confirmedSelection.name).includes(norm(rxMedicineName));
    const strMatch =
      !confirmedSelection?.strength ||
      !rxStrength.trim() ||
      norm(rxStrength) === norm(confirmedSelection.strength);

    let sourceType: ConfirmedPrescriptionSource = "manual";
    if (selectedFile && hasManual) sourceType = "upload_and_manual";
    else if (selectedFile?.fromCamera) sourceType = "camera";
    else if (selectedFile) sourceType = "upload";

    return {
      medicineId: confirmedSelection?.id,
      medicineName: cleanName || confirmedSelection?.name || "",
      strength: rxStrength.trim() || confirmedSelection?.strength || undefined,
      form: confirmedSelection?.normalized_dosage_form ?? undefined,
      quantity: rxQuantity.trim() || undefined,
      dosage: rxDosage.trim() || undefined,
      frequency: rxFrequency.trim() || undefined,
      timing: rxTiming.trim() || undefined,
      duration: rxDuration.trim() || undefined,
      foodInstructions: rxFood.trim() || undefined,
      sourceType,
      uploadedFilename: selectedFile?.name,
      confirmedAt: new Date().toISOString(),
      matchesSelectedMedicine: nameMatch && strMatch,
    };
  };

  const handleReviewPrescription = async () => {
    setInlineError("");
    const hasManual = Boolean(
      rxMedicineName.trim() ||
        rxStrength.trim() ||
        rxQuantity.trim() ||
        rxDosage.trim() ||
        rxFrequency.trim() ||
        rxTiming.trim() ||
        rxDuration.trim() ||
        rxFood.trim() ||
        rxNotes.trim()
    );
    if (!selectedFile && !hasManual) {
      setInlineError(t("pharmacist.rxFileOrManualRequired"));
      return;
    }

    setRxConfirmedRecord(null);
    const draft = buildRxDraft();
    setRxReviewDraft(draft);

    if (!selectedFile) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const formData = new FormData();
      if (Platform.OS === "web") {
        const blobRes = await fetch(selectedFile.uri);
        const blob = await blobRes.blob();
        formData.append("file", blob, selectedFile.name);
      } else {
        formData.append("file", {
          uri: selectedFile.uri,
          name: selectedFile.name,
          type: selectedFile.mimeType,
        } as unknown as Blob);
      }
      const notesSummary = [
        rxMedicineName.trim() || confirmedSelection?.name,
        rxStrength.trim(),
        rxQuantity.trim() ? `Qty: ${rxQuantity.trim()}` : "",
        rxDosage.trim() ? `Dose: ${rxDosage.trim()}` : "",
        rxFrequency.trim() ? `Freq: ${rxFrequency.trim()}` : "",
        rxTiming.trim() ? `Timing: ${rxTiming.trim()}` : "",
        rxDuration.trim() ? `Duration: ${rxDuration.trim()}` : "",
        rxFood.trim() ? `Food: ${rxFood.trim()}` : "",
        rxNotes.trim(),
      ]
        .filter(Boolean)
        .join(" · ");
      if (notesSummary) formData.append("notes", notesSummary);
      formData.append("response_language", responseLang);

      const resp = await reviewPrescription(formData, controller.signal);
      // Pre-fill extracted fields if found and user left them empty, and sync draft
      if (resp.extracted_fields) {
        const f = resp.extracted_fields;
        const nextName = rxMedicineName.trim() || f.medicine_name || undefined;
        const nextStrength = rxStrength.trim() || f.strength || undefined;
        const nextQuantity = rxQuantity.trim() || f.quantity || undefined;
        const nextDosage = rxDosage.trim() || f.dosage || undefined;
        const nextFrequency = rxFrequency.trim() || f.frequency || undefined;
        const nextTiming = rxTiming.trim() || f.timing || undefined;
        const nextDuration = rxDuration.trim() || f.duration || undefined;
        const nextFood = rxFood.trim() || f.food_instructions || undefined;

        if (!rxMedicineName.trim() && f.medicine_name) setRxMedicineName(f.medicine_name);
        if (!rxStrength.trim() && f.strength) setRxStrength(f.strength);
        if (!rxQuantity.trim() && f.quantity) setRxQuantity(f.quantity);
        if (!rxDosage.trim() && f.dosage) setRxDosage(f.dosage);
        if (!rxFrequency.trim() && f.frequency) setRxFrequency(f.frequency);
        if (!rxTiming.trim() && f.timing) setRxTiming(f.timing);
        if (!rxDuration.trim() && f.duration) setRxDuration(f.duration);
        if (!rxFood.trim() && f.food_instructions) setRxFood(f.food_instructions);

        setRxReviewDraft((prev) =>
          prev
            ? {
                ...prev,
                medicineName: nextName ?? prev.medicineName,
                strength: nextStrength ?? prev.strength,
                quantity: nextQuantity ?? prev.quantity,
                dosage: nextDosage ?? prev.dosage,
                frequency: nextFrequency ?? prev.frequency,
                timing: nextTiming ?? prev.timing,
                duration: nextDuration ?? prev.duration,
                foodInstructions: nextFood ?? prev.foodInstructions,
              }
            : prev
        );
      }
      const details = await enrichDetails(resp);
      setMessages((prev) => [
        ...prev,
        {
          id: `rx-${Date.now()}`,
          role: "assistant",
          text: resp.structured.summary,
          response: resp,
          details,
        },
      ]);
      scrollToBottom();
    } catch (err) {
      if (
        axios.isCancel(err) ||
        (err instanceof Error && err.name === "CanceledError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      const authMsg = isAuthRequiredError(err)
        ? t("demoAccess.authRequiredError")
        : null;
      const serverDetail =
        axios.isAxiosError(err) &&
        typeof err.response?.data?.detail === "string"
          ? err.response.data.detail
          : null;
      setInlineError(authMsg || serverDetail || t("aiChat.requestFailedMessage"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleConfirmPrescription = () => {
    if (!rxReviewDraft) return;
    const saved: ConfirmedPrescriptionRecord = {
      ...rxReviewDraft,
      confirmedAt: new Date().toISOString(),
    };
    saveConfirmedPrescription(saved);
    setRxConfirmedRecord(saved);
    setRxReviewDraft(null);
  };

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const startOptions: {
    key: Exclude<ActiveMode, "home">;
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    desc: string;
  }[] = [
    {
      key: "symptoms",
      icon: "pulse-outline",
      title: t("aiChat.start.symptomsTitle"),
      desc: t("aiChat.start.symptomsDesc"),
    },
    {
      key: "medicine",
      icon: "medkit-outline",
      title: t("aiChat.start.medicineTitle"),
      desc: t("aiChat.start.medicineDesc"),
    },
    {
      key: "prescription",
      icon: "scan-outline",
      title: t("aiChat.start.prescriptionTitle"),
      desc: t("aiChat.start.prescriptionDesc"),
    },
    {
      key: "alternatives",
      icon: "git-compare-outline",
      title: t("aiChat.start.alternativesTitle"),
      desc: t("aiChat.start.alternativesDesc"),
    },
  ];

  const suggestedQuestions =
    activeMode === "alternatives"
      ? [
          t("aiChat.suggestions.altPanadol"),
          t("aiChat.suggestions.altBrufen"),
        ]
      : [
          t("aiChat.suggestions.panadolUses"),
          t("aiChat.suggestions.brufinSpelling"),
          t("aiChat.suggestions.romanBukhar"),
        ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      {/* Compact Clean Header */}
      <View style={styles.header}>
        <View style={[styles.headerInner, { paddingHorizontal: gutter }]}>
          <View style={styles.headerTopRow}>
            <Pressable
              accessibilityRole="button"
              style={[styles.backBtn, webPointer]}
              onPress={() => router.replace("/dashboard")}
            >
              <Ionicons name={backIcon} size={17} color={COLORS.onBanner} />
              <Text style={styles.backText}>
                {t("pharmacist.backToDashboard")}
              </Text>
            </Pressable>

            <View style={styles.headerActions}>
              <PulsingHeartIcon />
              {(messages.length > 0 || activeMode !== "home") && (
                <Pressable
                  accessibilityRole="button"
                  style={[styles.newChatBtn, webPointer]}
                  onPress={resetConversation}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={15}
                    color={COLORS.onBanner}
                  />
                  <Text style={styles.newChatText}>
                    {t("pharmacist.newConsultation")}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          <View style={styles.headerMain}>
            <View style={styles.headerIcon}>
              <Ionicons
                name="chatbubbles-outline"
                size={26}
                color={COLORS.onBanner}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t("pharmacist.title")}</Text>
              <Text style={styles.subtitle}>{t("aiChat.cleanSubtitle")}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Main Conversational Body */}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Welcome & 4 Starting Options */}
        {activeMode === "home" && messages.length === 0 && (
          <View style={styles.welcomeWrap}>
            <View style={styles.welcomeBubble}>
              <Text style={styles.welcomeHeading}>
                {t("aiChat.welcomeTitle")}
              </Text>
              <Text style={styles.welcomeText}>{t("aiChat.welcomeBody")}</Text>
            </View>

            <View style={styles.startGrid}>
              {startOptions.map((opt) => (
                <Pressable
                  key={opt.key}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.startCard,
                    { width: isDesktop ? "48.6%" : "100%" },
                    pressed && { opacity: 0.9 },
                    webPointer,
                  ]}
                  onPress={() => setActiveMode(opt.key)}
                >
                  <View style={styles.startIconBox}>
                    <Ionicons name={opt.icon} size={22} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.startTitle}>{opt.title}</Text>
                    <Text style={styles.startDesc}>{opt.desc}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Mode Switcher Bar when inside a consultation */}
        {activeMode !== "home" && (
          <View style={styles.modeStrip}>
            {startOptions.map((opt) => (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                onPress={() => setActiveMode(opt.key)}
                style={[
                  styles.modeChip,
                  activeMode === opt.key && styles.modeChipActive,
                  webPointer,
                ]}
              >
                <Text
                  style={[
                    styles.modeChipText,
                    activeMode === opt.key && styles.modeChipTextActive,
                  ]}
                >
                  {opt.title}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Phase 3: Guided Symptom Intake */}
        {activeMode === "symptoms" && (
          <SymptomIntakeFlow
            onSubmit={handleSymptomIntakeSubmit}
            onCancel={() => setActiveMode("home")}
          />
        )}

        {/* Phase 11 & 15: Prescription Review & Medicine Schedule */}
        {activeMode === "prescription" && (
          <View style={styles.panelCard}>
            <Text style={styles.panelTitle}>
              {t("aiChat.start.prescriptionTitle")}
            </Text>

            {confirmedSelection && (
              <View style={styles.confirmedBanner}>
                <Ionicons
                  name="medkit-outline"
                  size={17}
                  color={COLORS.primary}
                />
                <Text style={styles.confirmedBannerText}>
                  {t("pharmacist.rxSelectedDirectoryMedicine")}{" "}
                  {confirmedSelection.name}
                  {confirmedSelection.strength
                    ? ` · ${confirmedSelection.strength}`
                    : ""}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setConfirmedSelection(null)}
                  style={webPointer}
                >
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              </View>
            )}

            <View style={styles.uploadBox}>
              <View style={styles.pickerRow}>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.pickerBtn, webPointer]}
                  onPress={scanWithCamera}
                >
                  <Ionicons
                    name="camera-outline"
                    size={17}
                    color={COLORS.primary}
                  />
                  <Text style={styles.pickerBtnText}>
                    {t("pharmacist.scanWithCamera")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.pickerBtn, webPointer]}
                  onPress={pickImage}
                >
                  <Ionicons
                    name="image-outline"
                    size={17}
                    color={COLORS.primary}
                  />
                  <Text style={styles.pickerBtnText}>
                    {t("pharmacist.chooseImage")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.pickerBtn, webPointer]}
                  onPress={pickDocument}
                >
                  <Ionicons
                    name="document-text-outline"
                    size={17}
                    color={COLORS.primary}
                  />
                  <Text style={styles.pickerBtnText}>
                    {t("pharmacist.choosePdfTxt")}
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.helperText}>{t("pharmacist.uploadHint")}</Text>
            </View>

            {selectedFile && (
              <View style={styles.filePreview}>
                {selectedFile.isImage ? (
                  <Image
                    source={{ uri: selectedFile.uri }}
                    style={styles.previewImg}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={styles.fileName}>{selectedFile.name}</Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  style={webPointer}
                  onPress={() => setSelectedFile(null)}
                >
                  <Text style={styles.removeFileText}>
                    {t("pharmacist.removeFile")}
                  </Text>
                </Pressable>
              </View>
            )}

            <Text style={styles.fieldGroupTitle}>
              {t("pharmacist.manualRxSectionTitle")}
            </Text>
            <Text style={styles.helperText}>
              {t("pharmacist.manualRxSectionHint")}
            </Text>

            <View style={styles.twoCol}>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldMedicine")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderMedicine")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxMedicineName}
                  onChangeText={setRxMedicineName}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldStrength")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderStrength")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxStrength}
                  onChangeText={setRxStrength}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldQuantity")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderQuantity")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxQuantity}
                  onChangeText={setRxQuantity}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldDosage")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderDosage")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxDosage}
                  onChangeText={setRxDosage}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldFrequency")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderFrequency")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxFrequency}
                  onChangeText={setRxFrequency}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldTiming")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderTiming")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxTiming}
                  onChangeText={setRxTiming}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldDuration")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderDuration")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxDuration}
                  onChangeText={setRxDuration}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.inputLabel}>
                  {t("pharmacist.rxFieldFood")}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t("pharmacist.rxPlaceholderFood")}
                  placeholderTextColor={COLORS.textSecondary}
                  value={rxFood}
                  onChangeText={setRxFood}
                />
              </View>
            </View>

            <TextInput
              style={[styles.input, { minHeight: 60 }]}
              multiline
              placeholder={t("pharmacist.prescriptionNotesPlaceholder")}
              placeholderTextColor={COLORS.textSecondary}
              value={rxNotes}
              onChangeText={setRxNotes}
            />

            <Pressable
              accessibilityRole="button"
              style={[styles.primaryCta, loading && { opacity: 0.6 }, webPointer]}
              disabled={loading}
              onPress={handleReviewPrescription}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.onPrimary} size="small" />
              ) : (
                <Ionicons
                  name="document-text-outline"
                  size={17}
                  color={COLORS.onPrimary}
                />
              )}
              <Text style={styles.primaryCtaText}>
                {t("pharmacist.reviewPrescription")}
              </Text>
            </Pressable>

            {!!inlineError && <Text style={styles.errorText}>{inlineError}</Text>}

            {/* Review & Confirm Card */}
            {(rxReviewDraft || rxConfirmedRecord) && (() => {
              const active = rxConfirmedRecord ?? rxReviewDraft!;
              const isConfirmed = Boolean(rxConfirmedRecord);
              const rows = [
                { k: t("pharmacist.rxFieldMedicine"), v: active.medicineName },
                { k: t("pharmacist.rxFieldStrength"), v: active.strength },
                { k: t("pharmacist.rxFieldQuantity"), v: active.quantity },
                { k: t("pharmacist.rxFieldDosage"), v: active.dosage },
                { k: t("pharmacist.rxFieldFrequency"), v: active.frequency },
                { k: t("pharmacist.rxFieldTiming"), v: active.timing },
                { k: t("pharmacist.rxFieldDuration"), v: active.duration },
                { k: t("pharmacist.rxFieldFood"), v: active.foodInstructions },
              ].filter((r) => Boolean(r.v));

              return (
                <View
                  style={[
                    styles.rxConfirmCard,
                    isConfirmed && styles.rxConfirmCardSaved,
                  ]}
                >
                  <Text style={styles.rxConfirmTitle}>
                    {isConfirmed
                      ? t("pharmacist.rxConfirmedHeading")
                      : t("pharmacist.rxReviewConfirmTitle")}
                  </Text>
                  {!active.matchesSelectedMedicine && (
                    <Text style={styles.warnText}>
                      {t("pharmacist.rxMismatchWarning")}
                    </Text>
                  )}
                  {rows.map((r) => (
                    <View key={r.k} style={styles.rxRow}>
                      <Text style={styles.rxKey}>{r.k}</Text>
                      <Text style={styles.rxVal}>{r.v}</Text>
                    </View>
                  ))}
                  <Text style={styles.helperText}>
                    {t("pharmacist.rxValidityDisclaimer")}
                  </Text>

                  {!isConfirmed ? (
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.primaryCta, webPointer]}
                      onPress={handleConfirmPrescription}
                    >
                      <Ionicons
                        name="checkmark-outline"
                        size={17}
                        color={COLORS.onPrimary}
                      />
                      <Text style={styles.primaryCtaText}>
                        {t("pharmacist.rxConfirmBtn")}
                      </Text>
                    </Pressable>
                  ) : (
                    <>
                      <MedicineScheduleCard record={active} />
                      <View style={styles.inlineBtnsRow}>
                        <Pressable
                          accessibilityRole="button"
                          style={[styles.outlineBtn, webPointer]}
                          onPress={() => {
                            setRxReviewDraft(rxConfirmedRecord);
                            setRxConfirmedRecord(null);
                          }}
                        >
                          <Text style={styles.outlineBtnText}>
                            {t("pharmacist.rxEditDetailsBtn")}
                          </Text>
                        </Pressable>
                        {active.medicineName ? (
                          <Pressable
                            accessibilityRole="link"
                            style={[styles.outlineBtn, webPointer]}
                            onPress={() =>
                              router.push(
                                `/medicines?q=${encodeURIComponent(
                                  active.medicineName
                                )}` as never
                              )
                            }
                          >
                            <Text style={styles.outlineBtnText}>
                              {t("pharmacist.rxBackToDirectoryBtn")}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </>
                  )}
                </View>
              );
            })()}
          </View>
        )}

        {/* Conversational Messages Thread */}
        {messages.map((msg) => {
          const isUser = msg.role === "user";
          const resp = msg.response;
          const isUrgent = resp?.triage_level === "urgent";
          const isFallback = resp?.model_status === "fallback_deterministic";
          const sourcesOpen = Boolean(openSourcesMsgIds[msg.id]);

          return (
            <View
              key={msg.id}
              style={[
                styles.msgWrap,
                isUser ? styles.msgWrapUser : styles.msgWrapAssistant,
              ]}
            >
              <View
                style={[
                  styles.bubble,
                  isUser ? styles.bubbleUser : styles.bubbleAssistant,
                  isUrgent && styles.bubbleUrgent,
                ]}
              >
                {isUrgent && (
                  <View style={styles.urgentBanner}>
                    <Ionicons name="alert-circle" size={20} color={COLORS.error} />
                    <Text style={styles.urgentTitle}>
                      {t("aiChat.urgentCareTitle")}
                    </Text>
                  </View>
                )}

                {isFallback && !isUrgent && (
                  <View style={styles.refNotice}>
                    <Ionicons
                      name="information-circle-outline"
                      size={15}
                      color={COLORS.accentBlue}
                    />
                    <Text style={styles.refNoticeText}>
                      {t("aiChat.referenceModeNotice")}
                    </Text>
                  </View>
                )}

                <Text
                  selectable
                  style={[
                    styles.bubbleText,
                    isUser && { color: COLORS.onPrimary },
                  ]}
                >
                  {msg.text}
                </Text>

                {isUser && (
                  <Pressable
                    accessibilityRole="button"
                    style={[{ alignSelf: "flex-end", marginTop: 4 }, webPointer]}
                    onPress={() => {
                      setComposerText(msg.text);
                      if (activeMode === "home") setActiveMode("medicine");
                    }}
                  >
                    <Text style={{ fontSize: 11, color: COLORS.onBannerMuted, textDecorationLine: "underline" }}>
                      {t("aiChat.editAndReask")}
                    </Text>
                  </Pressable>
                )}

                {resp?.triage_review_notice && (isUrgent || resp.intent === "symptoms") && (
                  <Text style={styles.helperText}>
                    {resp.triage_review_notice}
                  </Text>
                )}

                {msg.isError && msg.retryPayload && (
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.outlineBtn, { marginTop: 8 }, webPointer]}
                    onPress={() => void sendConsult(msg.retryPayload!, msg.retryPayload!.symptoms)}
                  >
                    <Ionicons name="refresh" size={14} color={COLORS.primary} />
                    <Text style={styles.outlineBtnText}>
                      {t("aiChat.retryBtn")}
                    </Text>
                  </Pressable>
                )}

                {/* Confirmation Gate ("Did you mean?") */}
                {resp?.needs_confirmation &&
                  resp.suggested_medicines &&
                  resp.suggested_medicines.length > 0 && (
                    <View style={styles.confirmList}>
                      {resp.suggested_medicines.map((cand) => (
                        <Pressable
                          key={`${cand.id}-${cand.name}`}
                          accessibilityRole="button"
                          style={[styles.confirmRow, webPointer]}
                          onPress={() =>
                            handleConfirmMedicineSuggestion(cand, true)
                          }
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.confirmName}>{cand.name}</Text>
                            <Text style={styles.helperText}>
                              {[
                                cand.strength,
                                cand.normalized_dosage_form,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </Text>
                          </View>
                          <Text style={styles.confirmAction}>
                            {t("pharmacist.confirm")}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                {/* Safety Warnings */}
                {resp &&
                  !isUrgent &&
                  resp.structured.safety_warnings.length > 0 && (
                    <View style={styles.warnBox}>
                      {resp.structured.safety_warnings.slice(0, 4).map((w, i) => (
                        <Text key={i} selectable style={styles.warnText}>
                          • {w}
                        </Text>
                      ))}
                    </View>
                  )}

                {/* Simplified Medicine Cards */}
                {resp && resp.sources.length > 0 && (
                  <View style={styles.cardsStack}>
                    {resp.sources.slice(0, 3).map((src) => {
                      const detail = msg.details?.[src.id];
                      const rxStatus =
                        detail?.prescription_status ?? src.prescription_status;
                      const rxBadge = getRxBadge(COLORS, rxStatus, t);
                      const rxConfirmed = isConfirmedRx(rxStatus);
                      const otcConfirmed = isConfirmedOtc(rxStatus);
                      const strength = detail?.strength ?? src.strength;
                      const form =
                        detail?.normalized_dosage_form ??
                        detail?.formulation ??
                        src.formulation;
                      const route = detail?.route_of_administration ?? src.route_of_administration;
                      const releaseType = detail?.release_type ?? src.release_type;
                      const genericLabel =
                        detail?.generic_name ||
                        src.generic_name ||
                        (detail?.ingredients?.length ? detail.ingredients.join(", ") : null);
                      const shortUses = (detail?.reported_uses ?? []).slice(0, 3);
                      const shortSe = (detail?.side_effects ?? []).slice(0, 5);
                      const precautions = [
                        ...(detail?.warnings ?? []),
                        ...(detail?.contraindications ?? []),
                      ];
                      const cardKey = `${msg.id}-${src.id}`;
                      const moreOpen = Boolean(openMoreInfoIds[cardKey]);
                      const pharmsOpen = Boolean(openPharmaciesIds[cardKey]);
                      const hasMore =
                        Boolean(detail?.manufacturer) ||
                        Boolean(detail?.storage_instructions) ||
                        (detail?.interactions?.length ?? 0) > 0 ||
                        (detail?.unverified_substitutes?.length ?? 0) > 0;

                      return (
                        <View key={src.id} style={styles.medCard}>
                          <View style={styles.medHeader}>
                            <View style={{ flex: 1, gap: 2 }}>
                              <Text style={styles.medName}>{src.name}</Text>
                              {genericLabel ? (
                                <Text style={styles.medGeneric}>
                                  {genericLabel}
                                </Text>
                              ) : null}
                              {(strength || form || route || releaseType) && (
                                <Text style={styles.medMeta}>
                                  {[strength, form, route, releaseType].filter(Boolean).join(" · ")}
                                </Text>
                              )}
                            </View>
                            {rxBadge && (
                              <View
                                style={[
                                  styles.rxBadge,
                                  {
                                    backgroundColor: rxBadge.bg,
                                    borderColor: rxBadge.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.rxBadgeText,
                                    { color: rxBadge.text },
                                  ]}
                                >
                                  {rxBadge.label}
                                </Text>
                              </View>
                            )}
                          </View>

                          {shortUses.length > 0 && (
                            <View style={styles.medSection}>
                              <Text style={styles.medSectionLabel}>
                                {t("medicines.usedForTitle")}
                              </Text>
                              {shortUses.map((u, i) => (
                                <Text key={i} style={styles.medBodyText}>
                                  • {u}
                                </Text>
                              ))}
                            </View>
                          )}

                          <View style={styles.medSection}>
                            <Text style={styles.medSectionLabel}>
                              {t("medicines.dosageSectionTitle")}
                            </Text>
                            {rxConfirmed ? (
                              <View style={{ gap: 6 }}>
                                <Text style={styles.medBodyText}>
                                  {t("medicines.rxDosageGuidance")}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  style={[styles.outlineBtn, webPointer]}
                                  onPress={() => {
                                    setActiveMode("prescription");
                                    setRxMedicineName(src.name);
                                    setRxStrength(strength ?? "");
                                    setConfirmedSelection({
                                      id: src.id,
                                      name: src.name,
                                      strength: strength ?? null,
                                      normalized_dosage_form: form ?? null,
                                      source_file: src.source_file,
                                      source_row_number: src.source_row_number,
                                      authority_type: src.authority_type,
                                      verification_status:
                                        src.verification_status,
                                      jurisdiction: src.jurisdiction,
                                      match_type: "exact",
                                      matched_field: "brand",
                                      similarity_score: 1,
                                      edit_distance: 0,
                                      requires_confirmation: false,
                                    });
                                  }}
                                >
                                  <Ionicons
                                    name="scan-outline"
                                    size={14}
                                    color={COLORS.primary}
                                  />
                                  <Text style={styles.outlineBtnText}>
                                    {t("medicines.reviewMyPrescriptionBtn")}
                                  </Text>
                                </Pressable>
                              </View>
                            ) : otcConfirmed ? (
                              <Text style={styles.medBodyText}>
                                {detail?.dosage_administration?.trim() ||
                                  t("medicines.otcDosageFallback")}
                              </Text>
                            ) : detail?.dosage_administration?.trim() ? (
                              <View style={{ gap: 4 }}>
                                <Text style={styles.medBodyText}>
                                  {detail.dosage_administration}
                                </Text>
                                <Text style={styles.helperText}>
                                  {t("medicines.unknownRxGuidance")}
                                </Text>
                              </View>
                            ) : (
                              <Text style={styles.medBodyText}>
                                {t("medicines.unknownRxGuidance")}
                              </Text>
                            )}
                            {detail?.frequency ? (
                              <Text style={styles.helperText}>
                                {t("aiChat.frequencyLabel")}: {detail.frequency}
                              </Text>
                            ) : null}
                            {detail?.treatment_duration ? (
                              <Text style={styles.helperText}>
                                {t("aiChat.durationLabel")}: {detail.treatment_duration}
                              </Text>
                            ) : null}
                            {detail?.max_dose ? (
                              <Text style={styles.helperText}>
                                {t("aiChat.maxDoseLabel")}: {detail.max_dose}
                              </Text>
                            ) : null}
                            <Text style={styles.helperText}>
                              {t("aiChat.labelVsAdviceNote")}
                            </Text>
                          </View>

                          {shortSe.length > 0 && (
                            <View style={styles.medSection}>
                              <Text style={styles.medSectionLabel}>
                                {t("medicines.sideEffectsTitle")}
                              </Text>
                              <Text style={styles.medBodyText}>
                                {shortSe.join(" · ")}
                              </Text>
                            </View>
                          )}

                          {(precautions.length > 0 || detail?.age_restriction || detail?.pregnancy_breastfeeding_warnings) && (
                            <View style={styles.medSection}>
                              <Text style={styles.medSectionLabel}>
                                {t("medicines.precautionsTitle")}
                              </Text>
                              {precautions.length > 0 && (
                                <Text style={styles.medBodyText}>
                                  {precautions.slice(0, 3).join(" ")}
                                </Text>
                              )}
                              {detail?.age_restriction ? (
                                <Text style={styles.helperText}>
                                  {t("aiChat.ageRestrictionsLabel")}: {detail.age_restriction}
                                </Text>
                              ) : null}
                              {detail?.pregnancy_breastfeeding_warnings ? (
                                <Text style={styles.helperText}>
                                  {t("aiChat.pregnancyWarningsLabel")}: {detail.pregnancy_breastfeeding_warnings}
                                </Text>
                              ) : null}
                            </View>
                          )}

                          <View style={styles.inlineBtnsRow}>
                            {otcConfirmed ? (
                              <Pressable
                                accessibilityRole="button"
                                style={[styles.outlineBtn, webPointer]}
                                onPress={() =>
                                  setOpenPharmaciesIds((p) => ({
                                    ...p,
                                    [cardKey]: !pharmsOpen,
                                  }))
                                }
                              >
                                <Ionicons
                                  name="storefront-outline"
                                  size={14}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.outlineBtnText}>
                                  {t("medicines.viewPharmaciesBtn")}
                                </Text>
                              </Pressable>
                            ) : (
                              <Pressable
                                accessibilityRole="link"
                                style={[styles.outlineBtn, webPointer]}
                                onPress={() =>
                                  router.push("/pharmacies" as never)
                                }
                              >
                                <Ionicons
                                  name="storefront-outline"
                                  size={14}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.outlineBtnText}>
                                  {t("medicines.viewPharmaciesBtn")}
                                </Text>
                              </Pressable>
                            )}

                            {hasMore && (
                              <Pressable
                                accessibilityRole="button"
                                style={[styles.outlineBtn, webPointer]}
                                onPress={() =>
                                  setOpenMoreInfoIds((p) => ({
                                    ...p,
                                    [cardKey]: !moreOpen,
                                  }))
                                }
                              >
                                <Text style={styles.outlineBtnText}>
                                  {t("medicines.moreInformationTitle")}
                                </Text>
                                <Ionicons
                                  name={
                                    moreOpen ? "chevron-up" : "chevron-down"
                                  }
                                  size={13}
                                  color={COLORS.primary}
                                />
                              </Pressable>
                            )}
                          </View>

                          {otcConfirmed && pharmsOpen && (
                            <View style={styles.pharmBox}>
                              {VERIFIED_PHARMACIES.map((p) => (
                                <Pressable
                                  key={p.id}
                                  accessibilityRole="link"
                                  style={[styles.pharmRow, webPointer]}
                                  onPress={() => openUrl(p.website)}
                                >
                                  <Text style={styles.pharmName}>{p.name}</Text>
                                  <Text style={styles.helperText}>
                                    {p.phone}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          )}

                          {moreOpen && (
                            <View style={styles.moreBox}>
                              {detail?.manufacturer ? (
                                <Text style={styles.helperText}>
                                  {t("medicines.manufacturerLabel")}:{" "}
                                  {detail.manufacturer}
                                </Text>
                              ) : null}
                              {detail?.storage_instructions ? (
                                <Text style={styles.helperText}>
                                  {t("aiChat.storageLabel")}:{" "}
                                  {detail.storage_instructions}
                                </Text>
                              ) : null}
                              {detail?.interactions &&
                                detail.interactions.length > 0 && (
                                  <Text style={styles.helperText}>
                                    {t("medicines.interactions")}:{" "}
                                    {detail.interactions.join(" · ")}
                                  </Text>
                                )}
                              {detail?.unverified_substitutes &&
                                detail.unverified_substitutes.length > 0 && (
                                  <Text style={styles.helperText}>
                                    {t("medicines.alternativesTitle")}:{" "}
                                    {detail.unverified_substitutes.join(", ")} (
                                    {t("pharmacist.alternativesWarning")})
                                  </Text>
                                )}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}

                {/* Alternatives Comparison Cards (Phase 12) */}
                {resp?.alternatives_comparison &&
                  resp.alternatives_comparison.length > 0 &&
                  resp.intent === "alternatives" && (
                    <View style={styles.cardsStack}>
                      <Text style={styles.medSectionLabel}>
                        {t("aiChat.alternativesHeading")}
                      </Text>
                      <Text style={styles.helperText}>
                        {t("medicines.alternativesUnverifiedNote")}
                      </Text>
                      {resp.alternatives_comparison.map((alt, i) => {
                        const isSameIng =
                          alt.comparison_category === "same_ingredient_candidate";
                        return (
                          <View key={`${alt.name}-${i}`} style={styles.medCard}>
                            <View style={styles.medHeader}>
                              <Text style={[styles.medName, { flex: 1 }]}>
                                {alt.name}
                              </Text>
                              <View
                                style={[
                                  styles.rxBadge,
                                  {
                                    backgroundColor: isSameIng
                                      ? COLORS.mintSurface
                                      : COLORS.surfaceAlt,
                                    borderColor: isSameIng
                                      ? COLORS.mintBorder
                                      : COLORS.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.rxBadgeText,
                                    {
                                      color: isSameIng
                                        ? COLORS.primary
                                        : COLORS.textSecondary,
                                    },
                                  ]}
                                >
                                  {isSameIng
                                    ? t("aiChat.sameIngredientBadge")
                                    : t("aiChat.referenceOnlyBadge")}
                                </Text>
                              </View>
                            </View>
                            {alt.ingredients.length > 0 && (
                              <Text style={styles.medGeneric}>
                                {alt.ingredients.join(", ")}
                              </Text>
                            )}
                            <Text style={styles.helperText}>
                              {[
                                alt.strength
                                  ? `${t("aiChat.compareStrengthLabel")}: ${alt.strength}`
                                  : null,
                                alt.dosage_form
                                  ? `${t("aiChat.compareFormLabel")}: ${alt.dosage_form}`
                                  : null,
                                alt.route_of_administration
                                  ? `${t("aiChat.compareRouteLabel")}: ${alt.route_of_administration}`
                                  : null,
                                alt.release_type
                                  ? `${t("aiChat.compareReleaseLabel")}: ${alt.release_type}`
                                  : null,
                                alt.prescription_status
                                  ? `${t("aiChat.compareRxLabel")}: ${alt.prescription_status}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </Text>
                            {alt.differences.length > 0 && (
                              <Text style={styles.warnText}>
                                {alt.differences.join(" · ")}
                              </Text>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}

                {/* Connected Verified Hospitals & Doctors (Phase 13) */}
                {resp?.care_recommendations && (
                  <View style={styles.cardsStack}>
                    {resp.care_recommendations.ask_for_city && (
                      <View style={styles.cityBox}>
                        <Text style={styles.medSectionLabel}>
                          {t("aiChat.selectCityPrompt")}
                        </Text>
                        <View style={styles.chipWrap}>
                          {QUICK_CITIES.map((c) => (
                            <Pressable
                              key={c}
                              accessibilityRole="button"
                              style={[styles.quickChip, webPointer]}
                              onPress={() => handleCityQuickReply(c)}
                            >
                              <Text style={styles.quickChipText}>{c}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}

                    {resp.care_recommendations.hospitals.length > 0 && (
                      <View style={styles.cardsStack}>
                        <Text style={styles.medSectionLabel}>
                          {isUrgent
                            ? t("aiChat.emergencyHospitalsTitle")
                            : t("aiChat.recommendedHospitalsTitle")}
                        </Text>
                        {resp.care_recommendations.hospitals.map((h) => (
                          <View key={h.id} style={styles.careCard}>
                            <Text style={styles.careName}>{h.name}</Text>
                            <Text style={styles.helperText}>
                              {[h.area, h.city].filter(Boolean).join(", ")} ·{" "}
                              {h.phone}
                            </Text>
                            <View style={styles.inlineBtnsRow}>
                              <Pressable
                                accessibilityRole="link"
                                style={[styles.outlineBtn, webPointer]}
                                onPress={() =>
                                  openUrl(getGoogleMapsUrl(h.name, h.address))
                                }
                              >
                                <Text style={styles.outlineBtnText}>
                                  {t("hospitals.directionsBtn")}
                                </Text>
                              </Pressable>
                              <Pressable
                                accessibilityRole="link"
                                style={[styles.outlineBtn, webPointer]}
                                onPress={() => openUrl(h.website)}
                              >
                                <Text style={styles.outlineBtnText}>
                                  {t("hospitals.websiteBtn")}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        ))}
                      </View>
                    )}

                    {resp.care_recommendations.doctors.length > 0 && (
                      <View style={styles.cardsStack}>
                        <Text style={styles.medSectionLabel}>
                          {t("aiChat.recommendedDoctorsTitle")}
                        </Text>
                        {resp.care_recommendations.doctors.map((d) => (
                          <View key={d.id} style={styles.careCard}>
                            <Text style={styles.careName}>{d.name}</Text>
                            <Text style={styles.helperText}>
                              {d.specialty} · {d.hospital_name}
                            </Text>
                            {d.consultation_timings ? (
                              <Text style={styles.helperText}>
                                {d.consultation_timings}
                              </Text>
                            ) : null}
                            <Pressable
                              accessibilityRole="link"
                              style={[styles.outlineBtn, webPointer]}
                              onPress={() => openUrl(d.appointment_url)}
                            >
                              <Text style={styles.outlineBtnText}>
                                {t("doctors.officialBookingBtn")}
                              </Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}

                {/* Follow-up quick questions */}
                {resp?.follow_up_questions &&
                  resp.follow_up_questions.length > 0 && (
                    <View style={styles.chipWrap}>
                      {resp.follow_up_questions.map((fq, idx) => (
                        <Pressable
                          key={idx}
                          accessibilityRole="button"
                          style={[styles.quickChip, webPointer]}
                          onPress={() => setComposerText(fq)}
                        >
                          <Text style={styles.quickChipText}>{fq}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                {/* Collapsed Clinical References (no DB IDs/filenames in main view) */}
                {resp && resp.sources.length > 0 && (
                  <View style={styles.sourcesWrap}>
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.sourcesBtn, webPointer]}
                      onPress={() =>
                        setOpenSourcesMsgIds((p) => ({
                          ...p,
                          [msg.id]: !sourcesOpen,
                        }))
                      }
                    >
                      <Text style={styles.sourcesBtnText}>
                        {sourcesOpen
                          ? t("pharmacist.hideSourceInfo")
                          : t("pharmacist.viewSourceInfo")}
                      </Text>
                      <Ionicons
                        name={sourcesOpen ? "chevron-up" : "chevron-down"}
                        size={14}
                        color={COLORS.textSecondary}
                      />
                    </Pressable>
                    {sourcesOpen && (
                      <View style={styles.sourcesBody}>
                        {resp.sources.map((s) => {
                          const ref = s.source_reference;
                          const label =
                            ref?.extraction_status === "extracted_text"
                              ? t("aiChat.officialDocPendingReview")
                              : s.authority_type === "official_drap"
                              ? t("aiChat.officialDocLinkOnly")
                              : s.authority_type === "drap_formulary_reference"
                              ? t("aiChat.formularyRefLabel")
                              : t("aiChat.generalCatalogRefLabel");
                          return (
                            <View key={s.id} style={{ gap: 2 }}>
                              <Text style={styles.sourceTitle}>
                                {ref?.document_title || s.name}
                              </Text>
                              <Text style={styles.helperText}>{label}</Text>
                              <View style={styles.inlineBtnsRow}>
                                {s.document_url && (
                                  <Pressable
                                    accessibilityRole="link"
                                    style={webPointer}
                                    onPress={() => openUrl(s.document_url!)}
                                  >
                                    <Text style={styles.outlineBtnText}>
                                      {t("medicines.openOfficialPdf")}
                                    </Text>
                                  </Pressable>
                                )}
                                {ref?.archive_url && (
                                  <Pressable
                                    accessibilityRole="link"
                                    style={webPointer}
                                    onPress={() => openUrl(ref.archive_url!)}
                                  >
                                    <Text style={styles.outlineBtnText}>
                                      {t("aiChat.openArchivePdf")}
                                    </Text>
                                  </Pressable>
                                )}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}
              </View>
            </View>
          );
        })}

        {/* Ask Another Question shortcut after replies */}
        {!loading && messages.length > 0 && activeMode !== "symptoms" && (
          <View style={styles.inlineBtnsRow}>
            <Pressable
              accessibilityRole="button"
              style={[styles.outlineBtn, webPointer]}
              onPress={() => {
                setConfirmedSelection(null);
                setComposerText("");
                setActiveMode("medicine");
              }}
            >
              <Ionicons name="add-circle-outline" size={14} color={COLORS.primary} />
              <Text style={styles.outlineBtnText}>
                {t("aiChat.askAnotherQuestion")}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Loading indicator with elapsed seconds and Cancel button */}
        {loading && (
          <View style={styles.loadingBubble}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={styles.loadingText}>
              {t("aiChat.thinking")}
              {loadingElapsedSec >= 2
                ? ` (${t("aiChat.elapsedSeconds", { seconds: loadingElapsedSec })})`
                : ""}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.cancelBtn, webPointer]}
              onPress={handleCancelRequest}
            >
              <Text style={styles.cancelBtnText}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* Bottom Sticky Chat Composer (hidden inside Guided Symptom Flow) */}
      {activeMode !== "symptoms" && (
        <View style={[styles.composerDock, { paddingHorizontal: gutter }]}>
          <View style={styles.composerInner}>
            {confirmedSelection && activeMode !== "prescription" && (
              <View style={styles.confirmedMini}>
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color={COLORS.primary}
                />
                <Text style={styles.confirmedMiniText} numberOfLines={1}>
                  {confirmedSelection.name}
                  {confirmedSelection.strength
                    ? ` · ${confirmedSelection.strength}`
                    : ""}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={webPointer}
                  onPress={() => setConfirmedSelection(null)}
                >
                  <Ionicons
                    name="close-circle"
                    size={16}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              </View>
            )}

            {(suggestLoading || liveSuggestions.length > 0) && (
              <View style={styles.suggestBar}>
                {livePrompt && (
                  <Text style={styles.warnText}>{livePrompt}</Text>
                )}
                {liveSuggestions.slice(0, 4).map((item) => (
                  <Pressable
                    key={`${item.id}-${item.name}`}
                    accessibilityRole="button"
                    style={[styles.suggestRow, webPointer]}
                    onPress={() => handleConfirmMedicineSuggestion(item, true)}
                  >
                    <Text style={styles.confirmName}>
                      {item.name}
                      {item.strength ? ` · ${item.strength}` : ""}
                      {item.normalized_dosage_form
                        ? ` · ${item.normalized_dosage_form}`
                        : ""}
                    </Text>
                    <Text style={styles.confirmAction}>
                      {t("pharmacist.select")}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            {messages.length === 0 && (
              <View style={styles.chipWrap}>
                {suggestedQuestions.map((q) => (
                  <Pressable
                    key={q}
                    accessibilityRole="button"
                    style={[styles.quickChip, webPointer]}
                    onPress={() => setComposerText(q)}
                  >
                    <Text style={styles.quickChipText}>{q}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <View style={styles.composerRow}>
              <TextInput
                style={styles.composerInput}
                placeholder={t("aiChat.composerPlaceholder")}
                placeholderTextColor={COLORS.textSecondary}
                value={composerText}
                onChangeText={setComposerText}
                onSubmitEditing={handleSendComposer}
                returnKeyType="send"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("aiChat.sendBtn")}
                disabled={loading || composerText.trim().length < 2}
                style={[
                  styles.sendBtn,
                  (loading || composerText.trim().length < 2) && {
                    opacity: 0.45,
                  },
                  webPointer,
                ]}
                onPress={handleSendComposer}
              >
                <Ionicons name="send" size={17} color={COLORS.onPrimary} />
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (
  COLORS: ThemeColors,
  scheme: ColorScheme,
  isRtl: boolean,
  reverseRow: boolean
) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: COLORS.background,
    },
    header: {
      backgroundColor: COLORS.bannerBg,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.bannerBorder,
      paddingVertical: 16,
    },
    headerInner: {
      width: "100%",
      maxWidth: 1000,
      alignSelf: "center",
      gap: 10,
    },
    headerTopRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
    },
    backBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.onBannerBorder,
    },
    backText: {
      color: COLORS.onBanner,
      fontSize: 12.5,
      fontWeight: "600",
    },
    headerActions: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
    },
    newChatBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.onBannerPillBg,
    },
    newChatText: {
      color: COLORS.onBanner,
      fontSize: 12,
      fontWeight: "700",
    },
    headerMain: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 12,
    },
    headerIcon: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.bannerIconBg,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      color: COLORS.onBanner,
      fontSize: 22,
      fontWeight: "800",
      textAlign: isRtl ? "right" : "left",
    },
    subtitle: {
      color: COLORS.onBannerMuted,
      fontSize: 13,
      marginTop: 2,
      textAlign: isRtl ? "right" : "left",
    },
    scrollContent: {
      width: "100%",
      maxWidth: 1000,
      alignSelf: "center",
      paddingVertical: 18,
      gap: 14,
      paddingBottom: 28,
    },
    welcomeWrap: {
      gap: 14,
    },
    welcomeBubble: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 18,
      gap: 6,
      ...shadow(scheme, 1),
    },
    welcomeHeading: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    welcomeText: {
      fontSize: 14,
      lineHeight: 21,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    startGrid: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 12,
    },
    startCard: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 12,
      padding: 16,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      ...shadow(scheme, 1),
    },
    startIconBox: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    startTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    startDesc: {
      fontSize: 12.5,
      lineHeight: 18,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    modeStrip: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 8,
    },
    modeChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surface,
    },
    modeChipActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.mintSurface,
    },
    modeChipText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },
    modeChipTextActive: {
      color: COLORS.primary,
    },
    panelCard: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 18,
      gap: 12,
      ...shadow(scheme, 1),
    },
    panelTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    confirmedBanner: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
      padding: 10,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
    },
    confirmedBannerText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.primary,
    },
    uploadBox: {
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: COLORS.primary,
      borderRadius: RADIUS.lg,
      padding: 14,
      gap: 8,
      backgroundColor: COLORS.surfaceAlt,
    },
    pickerRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 8,
    },
    pickerBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    pickerBtnText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.primary,
    },
    filePreview: {
      alignItems: "center",
      gap: 8,
      padding: 10,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    previewImg: {
      width: "100%",
      height: 180,
      borderRadius: RADIUS.sm,
    },
    fileName: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.text,
    },
    removeFileText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.error,
    },
    fieldGroupTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
      marginTop: 4,
      textAlign: isRtl ? "right" : "left",
    },
    twoCol: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 10,
    },
    col: {
      minWidth: 180,
      flexGrow: 1,
      flexBasis: "46%",
      gap: 4,
    },
    inputLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    input: {
      minHeight: 40,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      paddingHorizontal: 11,
      paddingVertical: 7,
      fontSize: 13.5,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    helperText: {
      fontSize: 12,
      lineHeight: 17,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    primaryCta: {
      minHeight: 44,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      backgroundColor: COLORS.primary,
      borderRadius: RADIUS.md,
      paddingHorizontal: 16,
    },
    primaryCtaText: {
      color: COLORS.onPrimary,
      fontSize: 14,
      fontWeight: "700",
    },
    errorText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.error,
    },
    rxConfirmCard: {
      borderWidth: 1.5,
      borderColor: COLORS.primary,
      borderRadius: RADIUS.lg,
      padding: 14,
      gap: 8,
      backgroundColor: COLORS.surface,
    },
    rxConfirmCardSaved: {
      borderColor: COLORS.mintBorder,
      backgroundColor: COLORS.mintSurface,
    },
    rxConfirmTitle: {
      fontSize: 15,
      fontWeight: "800",
      color: COLORS.primary,
    },
    rxRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      justifyContent: "space-between",
      gap: 10,
      paddingVertical: 5,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    rxKey: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    rxVal: {
      fontSize: 13,
      color: COLORS.text,
    },
    msgWrap: {
      width: "100%",
    },
    msgWrapUser: {
      alignItems: "flex-end",
    },
    msgWrapAssistant: {
      alignItems: "flex-start",
    },
    bubble: {
      maxWidth: "92%",
      borderRadius: RADIUS.lg,
      padding: 14,
      gap: 10,
    },
    bubbleUser: {
      backgroundColor: COLORS.primary,
    },
    bubbleAssistant: {
      width: "100%",
      maxWidth: "100%",
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      ...shadow(scheme, 1),
    },
    bubbleUrgent: {
      borderColor: COLORS.error,
      borderWidth: 1.5,
    },
    urgentBanner: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
      padding: 10,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.warningBg,
    },
    urgentTitle: {
      fontSize: 14.5,
      fontWeight: "800",
      color: COLORS.error,
    },
    refNotice: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: RADIUS.sm,
      backgroundColor: COLORS.lightBlueBg,
    },
    refNoticeText: {
      flex: 1,
      fontSize: 12,
      color: COLORS.accentBlue,
    },
    bubbleText: {
      fontSize: 14,
      lineHeight: 21,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    warnBox: {
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.md,
      padding: 10,
      gap: 4,
    },
    warnText: {
      fontSize: 12.5,
      lineHeight: 18,
      color: COLORS.warningText,
      textAlign: isRtl ? "right" : "left",
    },
    confirmList: {
      gap: 6,
    },
    confirmRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      backgroundColor: COLORS.mintSurface,
    },
    confirmName: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    confirmAction: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    cardsStack: {
      gap: 10,
    },
    medCard: {
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      padding: 14,
      gap: 9,
    },
    medHeader: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 8,
    },
    medName: {
      fontSize: 15.5,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    medGeneric: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.accentBlue,
      textAlign: isRtl ? "right" : "left",
    },
    medMeta: {
      fontSize: 12.5,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    rxBadge: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: RADIUS.full,
      borderWidth: 1,
    },
    rxBadgeText: {
      fontSize: 11.5,
      fontWeight: "700",
    },
    medSection: {
      gap: 3,
    },
    medSectionLabel: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
      textAlign: isRtl ? "right" : "left",
    },
    medBodyText: {
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    inlineBtnsRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 2,
    },
    outlineBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.surface,
    },
    outlineBtnText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    pharmBox: {
      gap: 6,
      paddingTop: 4,
    },
    pharmRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      justifyContent: "space-between",
      padding: 8,
      borderRadius: RADIUS.sm,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    pharmName: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    moreBox: {
      paddingTop: 6,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      gap: 4,
    },
    cityBox: {
      gap: 8,
      paddingTop: 4,
    },
    careCard: {
      padding: 11,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.lightBlueBg,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      gap: 5,
    },
    careName: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    chipWrap: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 7,
    },
    quickChip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
    },
    quickChipText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.primary,
    },
    sourcesWrap: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 8,
      gap: 6,
    },
    sourcesBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 5,
    },
    sourcesBtnText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },
    sourcesBody: {
      gap: 6,
    },
    sourceTitle: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.text,
    },
    loadingBubble: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderRadius: RADIUS.lg,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignSelf: "flex-start",
    },
    loadingText: {
      fontSize: 13,
      color: COLORS.textSecondary,
    },
    cancelBtn: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    cancelBtnText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.error,
    },
    composerDock: {
      backgroundColor: COLORS.surface,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingVertical: 10,
    },
    composerInner: {
      width: "100%",
      maxWidth: 1000,
      alignSelf: "center",
      gap: 8,
    },
    confirmedMini: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
    },
    confirmedMiniText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.primary,
    },
    suggestBar: {
      gap: 6,
      padding: 8,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    suggestRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 4,
    },
    composerRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
    },
    composerInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.surfaceAlt,
      paddingHorizontal: 16,
      paddingVertical: 8,
      fontSize: 14,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.primary,
      alignItems: "center",
      justifyContent: "center",
    },
  });
