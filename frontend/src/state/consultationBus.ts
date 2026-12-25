/**
 * Tiny event channel so Settings can clear the AI Pharmacist consultation
 * without the two screens importing each other.
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onClearConsultation(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function clearConsultation(): void {
  listeners.forEach((fn) => fn());
}
