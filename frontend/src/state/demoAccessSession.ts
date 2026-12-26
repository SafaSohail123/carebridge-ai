import { useCallback, useEffect, useState } from "react";

/**
 * Strictly in-memory (RAM-only) session storage for the optional Demo Access Code
 * used when the hosted backend enables `CAREBRIDGE_API_KEY`.
 *
 * Security invariants:
 * - Never persisted to AsyncStorage, localStorage, sessionStorage, or cookies.
 * - Never logged to console or read from EXPO_PUBLIC_* environment variables.
 * - Automatically cleared on page refresh, tab close, or explicit Clear action.
 */

type Listener = () => void;

let sessionCode = "";
let authRequired = false;
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

export function getDemoAccessCode(): string {
  return sessionCode;
}

export function setDemoAccessCode(code: string): void {
  sessionCode = code.trim();
  authRequired = false;
  notify();
}

export function clearDemoAccessCode(): void {
  sessionCode = "";
  authRequired = false;
  notify();
}

export function isDemoAuthRequired(): boolean {
  return authRequired;
}

export function markDemoAuthRequired(required: boolean): void {
  if (authRequired === required) return;
  authRequired = required;
  notify();
}

export function useDemoAccessSession(): {
  hasCode: boolean;
  authRequired: boolean;
  setCode: (code: string) => void;
  clearCode: () => void;
  dismissPrompt: () => void;
} {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const setCode = useCallback((code: string) => {
    setDemoAccessCode(code);
  }, []);

  const clearCode = useCallback(() => {
    clearDemoAccessCode();
  }, []);

  const dismissPrompt = useCallback(() => {
    markDemoAuthRequired(false);
  }, []);

  return {
    hasCode: sessionCode.length > 0,
    authRequired,
    setCode,
    clearCode,
    dismissPrompt,
  };
}
