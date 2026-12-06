import type { SupabaseClient } from "@supabase/supabase-js";
import type { Service } from "~/pages/admin/Services";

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

/** Was getServices. */
export async function getServices(db: SupabaseClient) {
  const { data, error } = await db
    .from("services")
    .select("*");
  if (error) throw error;
  return data as Service[];
}