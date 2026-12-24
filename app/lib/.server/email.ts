import { contactEmail, type ContactMessage } from "./contactEmailTemplate";
import { getEnv } from "./env";

/** Emails a contact message through Resend. Throws if it couldn't be sent. */
export async function sendContactEmail(m: ContactMessage) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getEnv("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      "User-Agent": "contact-form/1.0",
    },
    body: JSON.stringify({
      from: getEnv("CONTACT_EMAIL_FROM"),
      to: getEnv("CONTACT_EMAIL_TO"),
      reply_to: m.email, // "Responder" writes to the visitor
      ...contactEmail(m), // subject, html and text
    }),
    signal: AbortSignal.timeout(8000), // don't keep the visitor waiting forever
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
