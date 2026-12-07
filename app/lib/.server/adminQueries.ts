import type { SupabaseClient } from "@supabase/supabase-js";
import type { Service } from "~/pages/admin/Services";
import type { Testimonial } from "~/pages/admin/Testimonials";

// SITE SETTINGS

export type SettingRow = {
  key: string;
  section: string;
  kind: "text" | "textarea" | "markdown" | "url" | "email";
  label: string;
  value: string;
  display_order: number;
};

/** Was getSettings. */
export async function getSettings(db: SupabaseClient) {
  const { data, error } = await db
    .from("site_settings")
    .select("key, section, kind, label, value, display_order")
    .order("section")
    .order("display_order");
  if (error) throw error;
  return data as SettingRow[];
}

/** Was updateSettings. Only existing keys are updated; nothing is created. */
export async function updateSettings(db: SupabaseClient, values: Record<string, string>) {
  const entries = Object.entries(values);
  const results = await Promise.all(
    entries.map(([key, value]) => db.from("site_settings").update({ value }).eq("key", key).select("key")),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
  const missing = entries.filter((_, i) => !results[i].data?.length).map(([k]) => k);
  return { updated: entries.length - missing.length, missing };
}

// SERVICES

/** Was getServices. */
export async function getServices(db: SupabaseClient) {
  const { data, error } = await db
    .from("services")
    .select("*")
    .order("display_order");
  if (error) throw error;
  return data as Service[];
}

/** Was updateService with only { is_active }. */
export async function setServiceActive(db: SupabaseClient, id: string, isActive: boolean) {
  const { error } = await db.from("services").update({ is_active: isActive }).eq("id", id);
  if (error) throw error;
}

/** Was reorderServices: ids in the new order become display_order 1, 2, 3… */
export async function reorderServices(db: SupabaseClient, ids: string[]) {
  const results = await Promise.all(
    ids.map((id, i) => db.from("services").update({ display_order: i + 1 }).eq("id", id)),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Was deleteService. Returns false when there was nothing to delete (the old 404). */
export async function deleteService(db: SupabaseClient, id: string) {
  const { data, error } = await db.from("services").delete().eq("id", id).select("id");
  if (error) throw error;
  return data.length > 0;
}

// TESTIMONIALS

// The columns the admin form can write (no id, no display_order)
export type TestimonialInput = Omit<Testimonial, "id" | "display_order">;

export async function getTestimonials(db: SupabaseClient) {
  const { data, error } = await db
    .from("testimonials")
    .select("*")
    .order("display_order")
    .order("created_at");
  if (error) throw error;
  return data as Testimonial[];
}

export async function createTestimonial(db: SupabaseClient, row: TestimonialInput) {
  const { data: last, error: lastError } = await db
    .from("testimonials")
    .select("display_order")
    .order("display_order", { ascending: false })
    .limit(1);
  if (lastError) throw lastError;
  const display_order = (last[0]?.display_order ?? 0) + 1;

  const { error } = await db.from("testimonials").insert({ ...row, display_order });
  if (error) throw error;
}

export async function updateTestimonial(db: SupabaseClient, id: string, row: TestimonialInput) {
  const { data, error } = await db.from("testimonials")
    .update(row)
    .eq("id", id)
    .select("id");
  if (error)
    throw error;

  return data.length > 0;
}

export async function reorderTestimonials(db: SupabaseClient, ids: string[]) {
  const results = await Promise.all(
    ids.map((id, i) => db.from("testimonials").update({ display_order: i + 1 }).eq("id", id)),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

export async function deleteTestimonial(db: SupabaseClient, id: string) {
  const { data, error } = await db.from("testimonials").delete().eq("id", id).select("id");
  if (error) throw error;
  return data.length > 0;
}
