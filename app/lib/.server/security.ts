import { env } from "cloudflare:workers";

/** CSRF check for every action. Was requireTrustedOrigin + ALLOWED_ORIGINS. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin !== new URL(request.url).origin) {
    throw new Response("Origen no permitido.", { status: 403 });
  }
}

/** Was loginRateLimit (express-rate-limit). Returns false when the IP is over the limit. */
export async function loginAllowed(request: Request) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const { success } = await env.LOGIN_LIMITER.limit({ key: ip });
  return success;
}