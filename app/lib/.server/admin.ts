import { redirect } from "react-router";
import {
  clearSessionCookies, jwtClaims, readTokens, refreshTokens,
  setSessionCookies, signOutAtSupabase, touchSession,
} from "./session";

/**
 * Use at the top of every admin loader/action:
 *   const admin = await requireAdmin(request);
 *   ...
 *   return data(payload, { headers: admin.headers });   // carries refreshed cookies
 */
export async function requireAdmin(request: Request) {
  const headers = new Headers();
  let { accessToken, refreshToken } = await readTokens(request);

  // Was deny(status, error). Now: clear cookies and send them to the login page.
  const deny = async (reason?: string): Promise<never> => {
    await clearSessionCookies(headers);
    throw redirect(reason ? `/admin/login?expired=${reason}` : "/admin/login", { headers });
  };

  if (!accessToken && !refreshToken) return deny();

  let checked = accessToken ? await touchSession(accessToken) : ({ jwtError: true } as const);
  let refreshed = null;

  // access token missing or expired (~1h): trade the refresh token for a new pair
  if (checked.jwtError) {
    refreshed = refreshToken ? await refreshTokens(refreshToken) : null;
    if (!refreshed) return deny("1");
    accessToken = refreshed.access_token;
    checked = await touchSession(accessToken);
    if (checked.jwtError) return deny("1");
  }

  const { db, result } = checked;

  if (result.status !== "ok") {
    await signOutAtSupabase(accessToken!);
    return deny(result.status === "not_admin" ? "not_admin" : result.reason ?? "1");
  }

  if (refreshed) await setSessionCookies(headers, refreshed, result.expires_at);

  const claims = jwtClaims(accessToken!);
  return {
    db,
    user: { id: claims.sub, email: claims.email },
    session: result,
    accessToken: accessToken!,
    headers,
  };
}