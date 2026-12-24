import type { Settings } from "../settings";
import { anonClient, userClient } from "./supabase";

export async function getActiveServices() {
  const { data, error } = await anonClient()
    .from("services")
    .select("id, slug, title, short_description, price_text, image_url")
    .eq("is_active", true)
    .order("display_order");
  if (error) throw error;
  return data;
}

/** One active service with its highlights, or null when the slug doesn't exist. */
export async function getServiceBySlug(slug: string) {
  const { data, error } = await anonClient()
    .from("services")
    .select("*, highlights:service_highlights (*)") // one select: the second would replace the first
    .eq("slug", slug)
    .eq("is_active", true)
    .order("display_order", { referencedTable: "service_highlights" })
    .maybeSingle(); // one object (or null), not an array
  if (error) throw error;
  return data;
}

export async function getTestimonials() {
  const { data, error } = await anonClient()
    .from("testimonials")
    .select("*")
    .order("display_order")
    .order("created_at");
  if (error) throw error;
  return data;
}

/** site_settings as key → value. Never throws: on error the defaults are used. */
export async function getSettings(): Promise<Settings> {
  const { data, error } = await anonClient()
  .from("site_settings")
  .select("key, value");
  if (error) {
    console.error("No se pudieron cargar los textos del sitio:", error);
    return {};
  }
  return Object.fromEntries(data.map((r) => [r.key, r.value ?? ""]));
}
