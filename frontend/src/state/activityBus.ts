import { useEffect, useState } from "react";
import { type Ionicons } from "@expo/vector-icons";

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * In-memory-only session activity tracker.
 *
 * Never persists to AsyncStorage and never records sensitive medical text,
 * symptoms, prescriptions, or personal health data.
 */
export type SessionActivity = {
  id: string;
  labelKey: string;
  detail?: string;
  path: string;
  icon: IconName;
  timestamp: string;
};

const MAX_ITEMS = 6;
let items: SessionActivity[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function recordSessionActivity(
  entry: Omit<SessionActivity, "id" | "timestamp">
): void {
  const head = items[0];
  if (
    head &&
    head.labelKey === entry.labelKey &&
    head.detail === entry.detail &&
    head.path === entry.path
  ) {
    return;
  }

  const now = new Date();
  const timestamp = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const next: SessionActivity = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
  };

  items = [next, ...items].slice(0, MAX_ITEMS);
  emit();
}

export function useSessionActivity(): SessionActivity[] {
  const [snapshot, setSnapshot] = useState<SessionActivity[]>(items);

  useEffect(() => {
    const update = () => setSnapshot([...items]);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  return snapshot;
}
