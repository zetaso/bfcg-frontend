import { createCookie } from "react-router";
import { anonClient, authClient, userClient } from "./supabase";
import { cookieSecure } from "./env";

// path "/" (not "/admin"): React Router fetches loader data from URLs like /admin.data,
// which a cookie with path "/admin" doesn't cover. HttpOnly + SameSite=Lax still protect them.
const base = { httpOnly: true, sameSite: "lax" as const, path: "/" };
const accessCookie = createCookie("bfcg_admin_at", base);
const refreshCookie = createCookie("bfcg_admin_rt", base);

export type Tokens = { access_token: string; refresh_token: string };

/** Was: req.cookies[ACCESS_COOKIE] / req.cookies[REFRESH_COOKIE] */
export async function readTokens(request: Request) {
  const header = request.headers.get("Cookie");
  return {
    accessToken: ((await accessCookie.parse(header)) as string | null) || null,
    refreshToken: ((await refreshCookie.parse(header)) as string | null) || null,
  };
}

/** Was: setSessionCookies(res, ...). Now it adds Set-Cookie headers to `headers`. */
export async function setSessionCookies(headers: Headers, tokens: Tokens, expiresAt?: string) {
  const opts = { secure: cookieSecure(), expires: expiresAt ? new Date(expiresAt) : undefined };
  headers.append("Set-Cookie", await accessCookie.serialize(tokens.access_token, opts));
  headers.append("Set-Cookie", await refreshCookie.serialize(tokens.refresh_token, opts));
}

/** Was: clearSessionCookies(res) */
export async function clearSessionCookies(headers: Headers) {
  const opts = { secure: cookieSecure(), maxAge: 0 };
  headers.append("Set-Cookie", await accessCookie.serialize("", opts));
  headers.append("Set-Cookie", await refreshCookie.serialize("", opts));
}

/** Payload of a JWT Supabase already verified. Was Buffer; Workers has atob. */
export function jwtClaims(token: string): { sub?: string; email?: string } {
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return {};
  }
}

// Shape of what admin_session_touch() returns. Adjust if your SQL function returns more.
export type SessionResult = {
  status: "ok" | "not_admin" | string;
  reason?: "idle" | "absolute";
  expires_at: string;
  idle_timeout_seconds: number;
};

const isJwtError = (error: { code?: string; message?: string } | null) =>
  !!error && (!!error.code?.startsWith("PGRST30") || /jwt/i.test(error.message ?? ""));

export async function touchSession(accessToken: string) {
  const db = userClient(accessToken);
  const { data, error } = await db.rpc("admin_session_touch");
  if (isJwtError(error)) return { jwtError: true as const };
  if (error) throw error;
  return { jwtError: false as const, db, result: data as SessionResult };
}

export async function refreshTokens(refreshToken: string) {
  const { data, error } = await authClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data?.session) return null;
  return data.session;
}

export async function signOutAtSupabase(accessToken: string, scope: "local" | "others" = "local") {
  try {
    await anonClient().auth.admin.signOut(accessToken, scope);
  } catch {
    /* only cleanup; admin_session_touch already refuses the session */
  }
}