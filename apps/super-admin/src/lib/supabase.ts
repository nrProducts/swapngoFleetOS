// Sign-in only. All data goes through the platform API.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && anonKey);

export const supabase = createClient(url || "http://localhost:54321", anonKey || "missing", {
  auth: { storageKey: "fleetos-platform" },
});
