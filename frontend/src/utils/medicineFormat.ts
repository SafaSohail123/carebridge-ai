import { type Ionicons } from "@expo/vector-icons";

type IconName = keyof typeof Ionicons.glyphMap;

export type CategoryMeta = {
  labelKey: string;
  icon: IconName;
};

/** Maps raw SQLite therapeutic_class keys to readable public-facing i18n keys & icons. */
export const CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  "ANTI INFECTIVES": {
    labelKey: "medicines.categories.antiInfectives",
    icon: "shield-outline",
  },
  "GASTRO INTESTINAL": {
    labelKey: "medicines.categories.gastroIntestinal",
    icon: "nutrition-outline",
  },
  "PAIN ANALGESICS": {
    labelKey: "medicines.categories.painAnalgesics",
    icon: "bandage-outline",
  },
  "NEURO CNS": {
    labelKey: "medicines.categories.neuroCns",
    icon: "pulse-outline",
  },
  RESPIRATORY: {
    labelKey: "medicines.categories.respiratory",
    icon: "leaf-outline",
  },
  CARDIAC: {
    labelKey: "medicines.categories.cardiac",
    icon: "heart-outline",
  },
  "ANTI DIABETIC": {
    labelKey: "medicines.categories.antiDiabetic",
    icon: "water-outline",
  },
  OPHTHAL: {
    labelKey: "medicines.categories.ophthal",
    icon: "eye-outline",
  },
  DERMA: {
    labelKey: "medicines.categories.derma",
    icon: "sunny-outline",
  },
  HORMONES: {
    labelKey: "medicines.categories.hormones",
    icon: "analytics-outline",
  },
  GYNAECOLOGICAL: {
    labelKey: "medicines.categories.gynaecological",
    icon: "female-outline",
  },
  "VITAMINS MINERALS NUTRIENTS": {
    labelKey: "medicines.categories.vitamins",
    icon: "fitness-outline",
  },
  "ANTI NEOPLASTICS": {
    labelKey: "medicines.categories.antiNeoplastics",
    icon: "medkit-outline",
  },
  "BLOOD RELATED": {
    labelKey: "medicines.categories.bloodRelated",
    icon: "water-outline",
  },
  UROLOGY: {
    labelKey: "medicines.categories.urology",
    icon: "medical-outline",
  },
  "OPHTHAL OTOLOGICALS": {
    labelKey: "medicines.categories.ophthalOtologicals",
    icon: "eye-outline",
  },
  "ANTI MALARIALS": {
    labelKey: "medicines.categories.antiMalarials",
    icon: "shield-outline",
  },
  OTOLOGICALS: {
    labelKey: "medicines.categories.otologicals",
    icon: "ear-outline",
  },
  VACCINES: {
    labelKey: "medicines.categories.vaccines",
    icon: "eyedrop-outline",
  },
  STOMATOLOGICALS: {
    labelKey: "medicines.categories.stomatologicals",
    icon: "medical-outline",
  },
  OTHERS: {
    labelKey: "medicines.categories.others",
    icon: "medical-outline",
  },
};

export const PRIMARY_CATEGORY_ORDER: string[] = [
  "ANTI INFECTIVES",
  "GASTRO INTESTINAL",
  "PAIN ANALGESICS",
  "NEURO CNS",
  "RESPIRATORY",
  "CARDIAC",
  "ANTI DIABETIC",
  "OPHTHAL",
  "DERMA",
  "HORMONES",
  "GYNAECOLOGICAL",
  "VITAMINS MINERALS NUTRIENTS",
];

export function getCategoryIcon(category?: string | null): IconName {
  if (!category) return "medical-outline";
  return CATEGORY_META_MAP[category.trim().toUpperCase()]?.icon ?? "medical-outline";
}

export function getCategoryLabel(
  category: string,
  t: (key: string) => string
): string {
  const meta = CATEGORY_META_MAP[category.trim().toUpperCase()];
  if (meta) return t(meta.labelKey);
  return category
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Strips leading "M/s." and registered street/plot/floor/city addresses from
 * manufacturer strings so only the clean company name is displayed.
 */
export function formatManufacturerName(raw?: string | null): string | null {
  if (!raw) return null;
  let s = raw.replace(/\s+/g, " ").trim();
  if (!s) return null;

  s = s.replace(/^m\/s\.?\s+/i, "");

  // Split at the first comma or obvious address marker
  const addressMarkers =
    /,\s*|\s+(?:plot\s*(?:no\.?)?|p\.?\s*o\.?\s*box|\d+(?:st|nd|rd|th)?\s+floor|block[-\s]|b-\d+|sector\s|road\b|street\b|west\s+wharf|s\.?i\.?t\.?e\.?|dockyard|kalalwala|\d+\s*-\s*[a-z]\b)/i;
  const parts = s.split(addressMarkers);
  const company = (parts[0] ?? s).trim().replace(/[.,;:\-]+$/, "");

  if (!company || company.length < 2) return null;
  // Normalize ALL CAPS company names cleanly
  if (company === company.toUpperCase() && company.length > 6) {
    return company
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .replace(/\bPvt\b/g, "Pvt")
      .replace(/\bLtd\b/g, "Ltd")
      .replace(/\bSmc\b/g, "SMC");
  }
  return company;
}

export type DocumentedDosageDetails = {
  frequency: string | null;
  timing: string | null;
  food: string | null;
  duration: string | null;
  storage: string | null;
};

/**
 * Conservatively extracts ONLY clauses explicitly documented in official text.
 * Never infers or calculates personalized dosing, frequency, or duration.
 */
export function extractDosageDetails(
  dosageText?: string | null,
  warnings?: string[] | null
): DocumentedDosageDetails {
  const result: DocumentedDosageDetails = {
    frequency: null,
    timing: null,
    food: null,
    duration: null,
    storage: null,
  };

  const combined = [dosageText ?? "", ...(warnings ?? [])]
    .filter(Boolean)
    .join(" ");
  if (!combined.trim()) return result;

  const sentences = combined
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const freqMatches = sentences.filter((s) =>
    /\b(once daily|twice daily|three times|four times|every \d+\s*hours?|per day|daily dose)\b/i.test(s)
  );
  const timingMatches = sentences.filter((s) =>
    /\b(morning|evening|bedtime|at night|before sleep|interval)\b/i.test(s)
  );
  const foodMatches = sentences.filter((s) =>
    /\b(with food|after food|before food|with meals?|after meals?|before meals?|empty stomach)\b/i.test(s)
  );
  const durationMatches = sentences.filter((s) =>
    /\b(maximum duration|not more than \d+\s*(?:days?|weeks?)|for \d+\s*(?:days?|weeks?)|do not exceed \d+)\b/i.test(s)
  );
  const storageMatches = sentences.filter((s) =>
    /\b(store\s+(?:at|below|in)|keep\s+(?:out of reach|in a cool|below)|protect from (?:light|moisture))\b/i.test(s)
  );

  if (freqMatches.length) result.frequency = freqMatches[0];
  if (timingMatches.length) result.timing = timingMatches[0];
  if (foodMatches.length) result.food = foodMatches[0];
  if (durationMatches.length) result.duration = durationMatches[0];
  if (storageMatches.length) result.storage = storageMatches[0];

  return result;
}

export function isConfirmedOtc(status?: string | null): boolean {
  if (!status) return false;
  const low = status.trim().toLowerCase();
  return low === "no prescription required" || low.includes("no prescription") || low === "otc";
}

export function isConfirmedRx(status?: string | null): boolean {
  if (!status) return false;
  const low = status.trim().toLowerCase();
  return low === "prescription required" || (low.includes("prescription") && !low.includes("no prescription"));
}
