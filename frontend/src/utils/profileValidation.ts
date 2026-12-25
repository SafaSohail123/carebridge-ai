import i18n from "../i18n";

export type ProfileFormValues = {
  name: string;
  email: string;
  phone: string;
};

export type ProfileFormErrors = {
  name?: string;
  email?: string;
  phone?: string;
};

export function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return String(i18n.t("validation.emailRequired"));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return String(i18n.t("validation.emailInvalid"));
  }
  return undefined;
}

export function validatePhone(phone: string): string | undefined {
  const trimmed = phone.trim();
  if (!trimmed) return undefined;
  if (!/^\+?[\d\s()-]{7,20}$/.test(trimmed)) {
    return String(i18n.t("validation.phoneInvalid"));
  }
  const digits = trimmed.replace(/\D/g, "").length;
  if (digits < 7 || digits > 15) {
    return String(i18n.t("validation.phoneInvalid"));
  }
  return undefined;
}

export function validateProfileForm(values: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {};
  const trimmedName = values.name.trim();

  if (!trimmedName) {
    errors.name = String(i18n.t("validation.nameRequired"));
  } else if (trimmedName.length < 2) {
    errors.name = String(i18n.t("validation.nameMinLength"));
  }

  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;

  const phoneError = validatePhone(values.phone);
  if (phoneError) errors.phone = phoneError;

  return errors;
}
