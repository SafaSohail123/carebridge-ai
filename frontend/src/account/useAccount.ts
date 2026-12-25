/**
 * Account state.
 *
 * CareBridge has no authentication backend yet: the login and register screens
 * are demo navigation only. This hook is therefore always "signed out". When
 * the secure backend exists, replace the body of `useAccount` with the real
 * session (token in secure storage, profile from the API) and the header,
 * profile menu, profile screen and settings will switch automatically.
 */
export type AccountUser = {
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
};

export type AccountState = {
  status: 'signed_out' | 'signed_in';
  user: AccountUser | null;
  /** Whether a real, secure account backend is connected. */
  backendAvailable: boolean;
};

const SIGNED_OUT: AccountState = {
  status: 'signed_out',
  user: null,
  backendAvailable: false,
};

export function useAccount(): AccountState {
  return SIGNED_OUT;
}

/** Returns up to two uppercase initials from a name, or null if empty. */
export function getInitials(name?: string | null): string | null {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return null;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const initials =
    parts.length === 1
      ? parts[0].slice(0, 2)
      : `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`;
  return initials.toUpperCase() || null;
}
