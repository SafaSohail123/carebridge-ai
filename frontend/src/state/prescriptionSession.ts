export type ConfirmedPrescriptionSource =
  | "upload"
  | "camera"
  | "manual"
  | "upload_and_manual";

/**
 * In-memory-only confirmed prescription instructions for the current app session.
 * Intentionally NOT persisted to AsyncStorage or any client-side storage.
 */
export type ConfirmedPrescriptionRecord = {
  medicineId?: number;
  medicineName: string;
  strength?: string;
  form?: string;
  quantity?: string;
  dosage?: string;
  frequency?: string;
  timing?: string;
  duration?: string;
  foodInstructions?: string;
  sourceType: ConfirmedPrescriptionSource;
  uploadedFilename?: string;
  confirmedAt: string;
  matchesSelectedMedicine: boolean;
};

type Listener = () => void;

const recordsById = new Map<number, ConfirmedPrescriptionRecord>();
const recordsByName = new Map<string, ConfirmedPrescriptionRecord>();
const listeners = new Set<Listener>();

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function notify() {
  listeners.forEach((listener) => listener());
}

export function saveConfirmedPrescription(
  record: ConfirmedPrescriptionRecord
): void {
  if (typeof record.medicineId === "number" && record.medicineId > 0) {
    recordsById.set(record.medicineId, record);
  }
  const nameKey = normalizeKey(record.medicineName);
  if (nameKey) {
    recordsByName.set(nameKey, record);
  }
  notify();
}

export function getConfirmedPrescriptionForMedicine(
  medicineId?: number | null,
  medicineName?: string | null
): ConfirmedPrescriptionRecord | null {
  if (typeof medicineId === "number" && recordsById.has(medicineId)) {
    return recordsById.get(medicineId) ?? null;
  }
  if (medicineName) {
    const key = normalizeKey(medicineName);
    if (key && recordsByName.has(key)) {
      return recordsByName.get(key) ?? null;
    }
  }
  return null;
}

export function getAllConfirmedPrescriptions(): ConfirmedPrescriptionRecord[] {
  const seen = new Set<string>();
  const out: ConfirmedPrescriptionRecord[] = [];
  for (const rec of [...recordsById.values(), ...recordsByName.values()]) {
    const key = `${rec.medicineId ?? ""}|${normalizeKey(rec.medicineName)}|${rec.confirmedAt}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(rec);
    }
  }
  return out.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
}

export function clearConfirmedPrescriptions(): void {
  recordsById.clear();
  recordsByName.clear();
  notify();
}

export function subscribeConfirmedPrescriptions(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
