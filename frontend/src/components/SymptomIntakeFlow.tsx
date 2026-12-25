import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { RADIUS } from "../constants/carebridge";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  Text,
  TextInput,
  useAppTheme,
  useColors,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

export type SymptomIntakePayload = {
  patientFor: "self" | "family";
  age: string;
  weight: string;
  categories: string[];
  symptomsText: string;
  duration: string;
  severity: "mild" | "moderate" | "severe" | "";
  discomfortLocation: string;
  city: string;
  allergies: string;
  medications: string;
  conditions: string;
  pregnancyBreastfeeding: "yes" | "no" | "na";
  additionalDetails: string;
};

type Props = {
  onSubmit: (data: SymptomIntakePayload) => void;
  onCancel: () => void;
};

const SYMPTOM_CATEGORY_KEYS = [
  "fever",
  "headache",
  "cough",
  "cold",
  "sore_throat",
  "body_pain",
  "stomach_discomfort",
  "nausea",
  "rash",
  "itching",
  "other",
] as const;

const DURATION_OPTIONS = [
  { value: "Hours (under 24h)", labelKey: "aiChat.intake.durationHours" },
  { value: "1–3 days", labelKey: "aiChat.intake.durationDays1to3" },
  { value: "4–7 days", labelKey: "aiChat.intake.durationDays4to7" },
  { value: "1–2 weeks", labelKey: "aiChat.intake.durationWeeks1to2" },
  { value: "Over 2 weeks", labelKey: "aiChat.intake.durationWeeksOver2" },
] as const;
const CITY_QUICK_OPTIONS = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Peshawar",
  "Multan",
  "Hyderabad",
  "Quetta",
  "Faisalabad",
];

const LOCATION_RELEVANT_CATS = new Set([
  "headache",
  "stomach_discomfort",
  "rash",
  "itching",
  "body_pain",
  "sore_throat",
  "other",
]);

export function SymptomIntakeFlow({ onSubmit, onCancel }: Props) {
  const COLORS = useColors();
  const { scheme } = useAppTheme();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();
  const reverseRow = Platform.OS !== "web" && isRtl;
  const styles = useMemo(
    () => createStyles(COLORS, scheme, isRtl, reverseRow),
    [COLORS, scheme, isRtl, reverseRow]
  );
  const webPointer =
    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [step, setStep] = useState(0);
  const [validationError, setValidationError] = useState("");
  const [showAdultWeight, setShowAdultWeight] = useState(false);
  const [followUpAnswer, setFollowUpAnswer] = useState("");
  const [data, setData] = useState<SymptomIntakePayload>({
    patientFor: "self",
    age: "",
    weight: "",
    categories: [],
    symptomsText: "",
    duration: "",
    severity: "",
    discomfortLocation: "",
    city: "",
    allergies: "",
    medications: "",
    conditions: "",
    pregnancyBreastfeeding: "na",
    additionalDetails: "",
  });

  const numericAge = data.age.trim() ? Number(data.age) : NaN;
  const showWeightField =
    (!Number.isNaN(numericAge) && numericAge < 16) || showAdultWeight;
  const showLocationField =
    data.categories.length === 0 ||
    data.categories.some((c) => LOCATION_RELEVANT_CATS.has(c));
  const showPregnancyField = Number.isNaN(numericAge) || numericAge >= 12;

  const conditionalFollowUp = useMemo(() => {
    const cats = new Set(data.categories);
    if (cats.has("fever")) return t("aiChat.intake.followUpFever");
    if (cats.has("cough") || cats.has("cold")) return t("aiChat.intake.followUpResp");
    if (cats.has("rash") || cats.has("itching")) return t("aiChat.intake.followUpSkin");
    if (cats.has("stomach_discomfort") || cats.has("nausea"))
      return t("aiChat.intake.followUpStomach");
    return null;
  }, [data.categories, t]);

  const catLabels: Record<string, string> = useMemo(
    () => ({
      fever: t("aiChat.symptoms.fever"),
      headache: t("aiChat.symptoms.headache"),
      cough: t("aiChat.symptoms.cough"),
      cold: t("aiChat.symptoms.cold"),
      sore_throat: t("aiChat.symptoms.sore_throat"),
      body_pain: t("aiChat.symptoms.body_pain"),
      stomach_discomfort: t("aiChat.symptoms.stomach_discomfort"),
      nausea: t("aiChat.symptoms.nausea"),
      rash: t("aiChat.symptoms.rash"),
      itching: t("aiChat.symptoms.itching"),
      other: t("aiChat.symptoms.other"),
    }),
    [t]
  );

  const toggleCategory = (cat: string) => {
    setData((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const handleNext = () => {
    setValidationError("");
    if (step === 0) {
      if (
        !data.age.trim() ||
        !Number.isFinite(numericAge) ||
        numericAge < 0 ||
        numericAge > 120
      ) {
        setValidationError(t("aiChat.intake.ageRequiredError"));
        return;
      }
    }
    if (step === 1) {
      if (data.categories.length === 0 && data.symptomsText.trim().length < 2) {
        setValidationError(t("aiChat.intake.symptomRequiredError"));
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const handleBack = () => {
    setValidationError("");
    if (step === 0) onCancel();
    else setStep((s) => s - 1);
  };

  const totalSteps = 5;

  return (
    <View style={styles.card}>
      {/* Header & Progress */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stepPill}>
            {t("aiChat.intake.stepProgress", { current: step + 1, total: totalSteps })}
          </Text>
          <Text style={styles.title}>{t("aiChat.intake.title")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={onCancel}
          style={[styles.closeBtn, webPointer]}
        >
          <Ionicons name="close" size={18} color={COLORS.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${((step + 1) / totalSteps) * 100}%` },
          ]}
        />
      </View>

      {/* Step 0: Who + Age + optional Weight */}
      {step === 0 && (
        <View style={styles.body}>
          <Text style={styles.question}>{t("aiChat.intake.whoLabel")}</Text>
          <View style={styles.chipWrap}>
            {(["self", "family"] as const).map((opt) => (
              <Pressable
                key={opt}
                accessibilityRole="button"
                onPress={() => setData((p) => ({ ...p, patientFor: opt }))}
                style={[
                  styles.chip,
                  data.patientFor === opt && styles.chipActive,
                  webPointer,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    data.patientFor === opt && styles.chipTextActive,
                  ]}
                >
                  {opt === "self"
                    ? t("aiChat.intake.whoSelf")
                    : t("aiChat.intake.whoFamily")}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.question}>{t("pharmacist.ageLabel")}</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            placeholder={t("pharmacist.agePlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.age}
            onChangeText={(val) => setData((p) => ({ ...p, age: val }))}
          />

          {showWeightField ? (
            <>
              <Text style={styles.question}>{t("pharmacist.weightLabel")}</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                placeholder={t("pharmacist.weightPlaceholder")}
                placeholderTextColor={COLORS.textSecondary}
                value={data.weight}
                onChangeText={(val) => setData((p) => ({ ...p, weight: val }))}
              />
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowAdultWeight(true)}
              style={[{ alignSelf: isRtl ? "flex-end" : "flex-start", paddingVertical: 4 }, webPointer]}
            >
              <Text style={styles.editLink}>
                + {t("aiChat.intake.addWeightToggle")}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Step 1: Symptoms multi-select + free-text EN/UR/Roman Urdu */}
      {step === 1 && (
        <View style={styles.body}>
          <Text style={styles.question}>
            {t("aiChat.intake.selectSymptomsLabel")}
          </Text>
          <View style={styles.chipWrap}>
            {SYMPTOM_CATEGORY_KEYS.map((key) => {
              const selected = data.categories.includes(key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  onPress={() => toggleCategory(key)}
                  style={[
                    styles.chip,
                    selected && styles.chipActive,
                    webPointer,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextActive,
                    ]}
                  >
                    {catLabels[key]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.question}>
            {t("aiChat.intake.describeSymptomsLabel")}
          </Text>
          <Text style={styles.hint}>{t("pharmacist.inputLanguageHint")}</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            multiline
            placeholder={t("aiChat.intake.describePlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.symptomsText}
            onChangeText={(val) => setData((p) => ({ ...p, symptomsText: val }))}
          />
        </View>
      )}

      {/* Step 2: Duration + Severity + Location + City */}
      {step === 2 && (
        <View style={styles.body}>
          <Text style={styles.question}>{t("aiChat.intake.durationLabel")}</Text>
          <View style={styles.chipWrap}>
            {DURATION_OPTIONS.map((opt) => (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                onPress={() => setData((p) => ({ ...p, duration: opt.value }))}
                style={[
                  styles.chip,
                  data.duration === opt.value && styles.chipActive,
                  webPointer,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    data.duration === opt.value && styles.chipTextActive,
                  ]}
                >
                  {t(opt.labelKey)}
                </Text>
              </Pressable>
            ))}
          </View>

          {conditionalFollowUp && (
            <>
              <Text style={styles.question}>
                {t("aiChat.intake.followUpTitle")}: {conditionalFollowUp}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={t("aiChat.intake.followUpPlaceholder")}
                placeholderTextColor={COLORS.textSecondary}
                value={followUpAnswer}
                onChangeText={setFollowUpAnswer}
              />
            </>
          )}

          <Text style={styles.question}>{t("aiChat.intake.severityLabel")}</Text>
          <View style={styles.chipWrap}>
            {(["mild", "moderate", "severe"] as const).map((lvl) => (
              <Pressable
                key={lvl}
                accessibilityRole="button"
                onPress={() => setData((p) => ({ ...p, severity: lvl }))}
                style={[
                  styles.chip,
                  data.severity === lvl && styles.chipActive,
                  webPointer,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    data.severity === lvl && styles.chipTextActive,
                  ]}
                >
                  {lvl === "mild"
                    ? t("aiChat.intake.severityMild")
                    : lvl === "moderate"
                    ? t("aiChat.intake.severityModerate")
                    : t("aiChat.intake.severitySevere")}
                </Text>
              </Pressable>
            ))}
          </View>

          {showLocationField && (
            <>
              <Text style={styles.question}>
                {t("aiChat.intake.locationLabel")}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={t("aiChat.intake.locationPlaceholder")}
                placeholderTextColor={COLORS.textSecondary}
                value={data.discomfortLocation}
                onChangeText={(val) =>
                  setData((p) => ({ ...p, discomfortLocation: val }))
                }
              />
            </>
          )}

          <Text style={styles.question}>{t("aiChat.intake.cityLabel")}</Text>
          <View style={styles.chipWrap}>
            {CITY_QUICK_OPTIONS.map((cityName) => (
              <Pressable
                key={cityName}
                accessibilityRole="button"
                onPress={() =>
                  setData((p) => ({
                    ...p,
                    city: p.city === cityName ? "" : cityName,
                  }))
                }
                style={[
                  styles.chip,
                  data.city === cityName && styles.chipActive,
                  webPointer,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    data.city === cityName && styles.chipTextActive,
                  ]}
                >
                  {cityName}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* Step 3: Safety Context */}
      {step === 3 && (
        <View style={styles.body}>
          <Text style={styles.question}>{t("pharmacist.allergiesLabel")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("pharmacist.optionalListPlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.allergies}
            onChangeText={(val) => setData((p) => ({ ...p, allergies: val }))}
          />

          <Text style={styles.question}>{t("pharmacist.medicationsLabel")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("pharmacist.optionalListPlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.medications}
            onChangeText={(val) => setData((p) => ({ ...p, medications: val }))}
          />

          <Text style={styles.question}>{t("pharmacist.conditionsLabel")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("pharmacist.optionalListPlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.conditions}
            onChangeText={(val) => setData((p) => ({ ...p, conditions: val }))}
          />

          {showPregnancyField && (
            <>
              <Text style={styles.question}>
                {t("aiChat.intake.pregnancyLabel")}
              </Text>
              <View style={styles.chipWrap}>
                {(["yes", "no", "na"] as const).map((opt) => (
                  <Pressable
                    key={opt}
                    accessibilityRole="button"
                    onPress={() =>
                      setData((p) => ({ ...p, pregnancyBreastfeeding: opt }))
                    }
                    style={[
                      styles.chip,
                      data.pregnancyBreastfeeding === opt && styles.chipActive,
                      webPointer,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        data.pregnancyBreastfeeding === opt &&
                          styles.chipTextActive,
                      ]}
                    >
                      {opt === "yes"
                        ? t("aiChat.intake.pregnancyYes")
                        : opt === "no"
                        ? t("aiChat.intake.pregnancyNo")
                        : t("aiChat.intake.pregnancyNA")}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <Text style={styles.question}>
            {t("aiChat.intake.additionalDetailsLabel")}
          </Text>
          <TextInput
            style={styles.input}
            placeholder={t("pharmacist.optionalListPlaceholder")}
            placeholderTextColor={COLORS.textSecondary}
            value={data.additionalDetails}
            onChangeText={(val) =>
              setData((p) => ({ ...p, additionalDetails: val }))
            }
          />
        </View>
      )}

      {/* Step 4: Review Screen before Submit */}
      {step === 4 && (
        <View style={styles.body}>
          <Text style={styles.question}>{t("aiChat.intake.reviewTitle")}</Text>
          <View style={styles.reviewBox}>
            {[
              {
                label: t("aiChat.intake.whoLabel"),
                val:
                  data.patientFor === "self"
                    ? t("aiChat.intake.whoSelf")
                    : t("aiChat.intake.whoFamily"),
                editStep: 0,
              },
              {
                label: t("pharmacist.ageLabel"),
                val: `${data.age}${data.weight ? ` · ${data.weight} kg` : ""}`,
                editStep: 0,
              },
              {
                label: t("aiChat.intake.selectSymptomsLabel"),
                val: [
                  ...data.categories.map((c) => catLabels[c]),
                  data.symptomsText.trim(),
                ]
                  .filter(Boolean)
                  .join(" · "),
                editStep: 1,
              },
              ...(data.duration || data.severity || data.city
                ? [
                    {
                      label: t("aiChat.intake.durationSeverityLabel"),
                      val: [data.duration, data.severity, data.city]
                        .filter(Boolean)
                        .join(" · "),
                      editStep: 2,
                    },
                  ]
                : []),
              ...(data.allergies.trim() || data.medications.trim()
                ? [
                    {
                      label: t("aiChat.intake.safetySummaryLabel"),
                      val: [
                        data.allergies.trim()
                          ? `${t("pharmacist.allergiesLabel")}: ${data.allergies.trim()}`
                          : "",
                        data.medications.trim()
                          ? `${t("pharmacist.medicationsLabel")}: ${data.medications.trim()}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · "),
                      editStep: 3,
                    },
                  ]
                : []),
              ...(data.conditions.trim()
                ? [
                    {
                      label: t("aiChat.intake.conditionsLabel"),
                      val: data.conditions.trim(),
                      editStep: 3,
                    },
                  ]
                : []),
              ...(data.pregnancyBreastfeeding !== "na"
                ? [
                    {
                      label: t("aiChat.intake.pregnancySummaryLabel"),
                      val:
                        data.pregnancyBreastfeeding === "yes"
                          ? t("aiChat.intake.pregnancyYes")
                          : t("aiChat.intake.pregnancyNo"),
                      editStep: 3,
                    },
                  ]
                : []),
              ...(followUpAnswer.trim() || data.additionalDetails.trim()
                ? [
                    {
                      label: t("aiChat.intake.followUpSummaryLabel"),
                      val: [followUpAnswer.trim(), data.additionalDetails.trim()]
                        .filter(Boolean)
                        .join(" · "),
                      editStep: followUpAnswer.trim() ? 2 : 3,
                    },
                  ]
                : []),
            ].map((row) => (
              <View key={row.label} style={styles.reviewRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.reviewKey}>{row.label}</Text>
                  <Text style={styles.reviewVal}>{row.val}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setStep(row.editStep)}
                  style={webPointer}
                >
                  <Text style={styles.editLink}>{t("aiChat.intake.edit")}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      )}

      {!!validationError && (
        <Text style={styles.errorText}>{validationError}</Text>
      )}

      {/* Navigation Footer */}
      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          onPress={handleBack}
          style={[styles.secondaryBtn, webPointer]}
        >
          <Text style={styles.secondaryBtnText}>
            {step === 0 ? t("common.cancel") : t("aiChat.intake.back")}
          </Text>
        </Pressable>

        {step < 4 ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleNext}
            style={[styles.primaryBtn, webPointer]}
          >
            <Text style={styles.primaryBtnText}>{t("aiChat.intake.next")}</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onSubmit({
                ...data,
                additionalDetails: [
                  followUpAnswer.trim(),
                  data.additionalDetails.trim(),
                ]
                  .filter(Boolean)
                  .join(" | "),
              })
            }
            style={[styles.primaryBtn, webPointer]}
          >
            <Ionicons
              name="checkmark-outline"
              size={17}
              color={COLORS.onPrimary}
            />
            <Text style={styles.primaryBtnText}>
              {t("aiChat.intake.submit")}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (
  COLORS: ThemeColors,
  _scheme: ColorScheme,
  isRtl: boolean,
  reverseRow: boolean
) =>
  StyleSheet.create({
    card: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.xl,
      padding: 18,
      gap: 14,
    },
    header: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
    },
    stepPill: {
      fontSize: 11.5,
      fontWeight: "700",
      color: COLORS.primary,
      textAlign: isRtl ? "right" : "left",
    },
    title: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    progressTrack: {
      height: 5,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: {
      height: "100%",
      backgroundColor: COLORS.primary,
      borderRadius: RADIUS.full,
    },
    body: {
      gap: 10,
    },
    question: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
      marginTop: 2,
    },
    hint: {
      fontSize: 12,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    chipWrap: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 8,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    chipActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.mintSurface,
    },
    chipText: {
      fontSize: 13,
      fontWeight: "500",
      color: COLORS.text,
    },
    chipTextActive: {
      color: COLORS.primary,
      fontWeight: "700",
    },
    input: {
      minHeight: 42,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 14,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    textarea: {
      minHeight: 78,
      textAlignVertical: "top",
    },
    reviewBox: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      overflow: "hidden",
    },
    reviewRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    reviewKey: {
      fontSize: 11.5,
      fontWeight: "700",
      color: COLORS.primary,
      textAlign: isRtl ? "right" : "left",
    },
    reviewVal: {
      fontSize: 13.5,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    editLink: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.accentBlue,
    },
    errorText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.error,
      textAlign: isRtl ? "right" : "left",
    },
    footer: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      justifyContent: "space-between",
      gap: 10,
      paddingTop: 4,
    },
    secondaryBtn: {
      minHeight: 42,
      paddingHorizontal: 18,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryBtnText: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    primaryBtn: {
      minHeight: 42,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 20,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primary,
    },
    primaryBtnText: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.onPrimary,
    },
  });

export default SymptomIntakeFlow;
