// pages/Contact.ts: receives the contact form. No page of its own.
import { data, redirect } from "react-router";
import type { Route } from "./+types/Contact";
import { assertSameOrigin, contactAllowed, isHuman } from "~/lib/.server/security";
import { anonClient } from "~/lib/.server/supabase";
import { sendContactEmail } from "~/lib/.server/email";

// Same limits as the table's checks
const LIMITS = { nombre: 100, apellido: 100, email: 200, telefono: 30, mensaje: 5000 };
type Field = keyof typeof LIMITS;
const FIELDS = Object.keys(LIMITS) as Field[];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** message: null means "show the general error text from the site settings". */
const fail = (status: number, message: string | null, fields: Field[] = []) =>
  data({ ok: false as const, message, fields }, { status });

// /contacto was a page on the old site: send those visitors to the form
export function loader() {
  return redirect("/#contacto", 301);
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await request.formData();

  // Honeypot: people can't see this field, bots fill it. Pretend it worked.
    if (form.get("sitio_web")) return data({ ok: true as const });

  const row = Object.fromEntries(
    FIELDS.map((f) => [f, String(form.get(f) ?? "").trim()]),
  ) as Record<Field, string>;

  const invalid = FIELDS.filter((f) => !row[f] || row[f].length > LIMITS[f]);
  if (row.email && !EMAIL.test(row.email) && !invalid.includes("email")) invalid.push("email");
  if (invalid.length > 0) return fail(400, "Revisa los campos marcados en rojo.", invalid);

if (!(await contactAllowed(request))) {
    return fail(429, "Enviaste varios mensajes seguidos. Espera un minuto e inténtalo de nuevo.");
}
if (!(await isHuman(request, form.get("cf-turnstile-response")))) {
    return fail(400, "No pudimos verificar que eres una persona. Espera unos segundos e inténtalo de nuevo.");
}

  // No .select() after it: visitors may insert, but not read
  const { error } = await anonClient().from("contact_messages").insert(row);
  if (error) {
    console.error("[contacto]", error);
    return fail(500, null);
  }

  // The message is already saved, so if the email fails the visitor still sees success
  try {
    await sendContactEmail(row);
  } catch (err) {
    console.error("[contacto] email", err);
  }

  return data({ ok: true as const });
}