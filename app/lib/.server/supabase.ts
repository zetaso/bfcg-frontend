import { createClient } from "@supabase/supabase-js";
import { getEnv } from "./env";

const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  },
};

const make = (extra: object = {}) =>
  createClient(getEnv("SUPABASE_URL"), getEnv("SUPABASE_PUBLIC_KEY"), { ...options, ...extra });

/** Public reads. Never sign in with it. */
export const anonClient = () => make();

/** Throwaway client for sign-in / token refresh. */
export const authClient = () => make();

/** Acts as the signed-in admin, so RLS decides what they can do. */
export const userClient = (accessToken: string) =>
  make({ global: { headers: { Authorization: `Bearer ${accessToken}` } } });
