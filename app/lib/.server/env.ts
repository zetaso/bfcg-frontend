import { env } from "cloudflare:workers";

type RequiredKey =
  | "SUPABASE_URL" | "SUPABASE_PUBLIC_KEY"
  | "TURNSTILE_SITE_KEY" | "TURNSTILE_SECRET_KEY"
  | "RESEND_API_KEY" | "CONTACT_EMAIL_FROM" | "CONTACT_EMAIL_TO";

/** Read a required variable; fail loudly instead of calling Supabase with `undefined`. */
export function getEnv(key: RequiredKey): string {
  const value = env[key];
  if (!value) throw new Error(`Missing environment variable ${key} (check .dev.vars)`);
  return value;
}

/** Cookies are Secure unless COOKIE_SECURE=false (local http). */
export const cookieSecure = () => env.COOKIE_SECURE !== "false";