/** "Capacitación Laboral 2026" → "capacitacion-laboral-2026". Same rules as the old API. */
export function slugify(text: string | null | undefined) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // drop accents (they become separate marks after NFD)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
