import { data } from "react-router";
import type { Route } from "./+types/Upload";
import { requireAdmin } from "~/lib/.server/admin";
import { assertSameOrigin } from "~/lib/.server/security";

const MAX_BYTES = 2 * 1024 * 1024;

/** Looks at the first bytes: the name and type sent by the browser can be faked. */
function detectType(bytes: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const admin = await requireAdmin(request); // outside the try: its redirect must not be caught
  const fail = (error: string, status = 400) => data({ error }, { status, headers: admin.headers });

  try {
    const file = (await request.formData()).get("file"); // was multer's req.file
    if (!(file instanceof File)) return fail("No se recibió ninguna imagen.");
    if (file.size > MAX_BYTES) return fail("La imagen es demasiado pesada.", 413);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectType(bytes);
    if (!type) return fail("El archivo debe ser una imagen WebP o JPG.");

    const path = `${crypto.randomUUID()}.${type.ext}`;
    const bucket = admin.db.storage.from("images"); // the admin's token, so RLS applies
    const { error } = await bucket.upload(path, bytes, {
      contentType: type.mime,
      cacheControl: "31536000", // names are unique, so they can be cached for a year
    });
    if (error) throw error;

    const url = bucket.getPublicUrl(path).data.publicUrl;
    return data({ url }, { status: 201, headers: admin.headers });
  } catch (err) {
    console.error("[admin/upload]", err);
    return fail("No se pudo subir la imagen. Intenta de nuevo.", 500);
  }
}
