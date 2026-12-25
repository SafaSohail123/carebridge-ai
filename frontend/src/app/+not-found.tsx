import { Redirect, usePathname, type Href } from "expo-router";

const KNOWN_ROUTES = new Set<string>([
  "dashboard",
  "pharmacist",
  "medicines",
  "hospitals",
  "doctors",
  "pharmacies",
  "profile",
  "family",
  "records",
  "reminders",
  "appointments",
  "budget",
  "notifications",
  "subscription",
  "settings",
  "help",
  "about",
  "privacy",
  "terms",
  "login",
  "register",
  "coming-soon",
]);

/**
 * Safe web/native fallback for unmatched paths (for example, Hugging Face
 * Static Space entry URLs ending in `/index.html` or signed private prefixes).
 * Never logs the pathname or query parameters.
 */
export default function NotFoundFallback() {
  const pathname = usePathname() || "/";
  const cleaned = pathname.replace(/\/index\.html$/i, "").replace(/\/+$/, "");
  const segments = cleaned.split("/").filter(Boolean);
  const lastSegment = segments[segments.length - 1];

  if (lastSegment && KNOWN_ROUTES.has(lastSegment)) {
    return <Redirect href={`/${lastSegment}` as Href} />;
  }

  return <Redirect href="/" />;
}
