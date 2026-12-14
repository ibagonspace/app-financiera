import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const ANON = process.env.SUPABASE_ANON_KEY!;
export const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export const admin = () =>
  createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

export async function crearUsuario(email: string, nombre: string) {
  const a = admin();
  const password = "Clave-Segura-123!";
  const { data, error } = await a.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { nombre },
  });
  if (error) throw error;
  const c = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user!.id, c };
}

export function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

export type Cliente = SupabaseClient;
