import { env } from "cloudflare:workers";
import { getEnv } from "./env";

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

/** Contact form: 3 messages per minute per IP. */
export async function contactAllowed(request: Request) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const { success } = await env.CONTACT_LIMITER.limit({ key: ip });
  return success;
}

/** Asks Cloudflare if the token the Turnstile widget put in the form is real. */
export async function isHuman(request: Request, token: unknown) {
  if (typeof token !== "string" || !token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: getEnv("TURNSTILE_SECRET_KEY"),
        response: token,
        remoteip: request.headers.get("CF-Connecting-IP") ?? undefined,
      }),
    });
    const result = (await res.json()) as { success: boolean };
    return result.success;
  } catch (err) {
    console.error("[turnstile]", err);
    return false;
  }
}