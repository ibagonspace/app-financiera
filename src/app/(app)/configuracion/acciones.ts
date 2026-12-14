"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";

const volver = (q: string) => redirect(`/configuracion?${q}`);

export async function guardarPerfil(form: FormData) {
  const nombre = z.string().trim().min(1).max(60).safeParse(form.get("nombre"));
  if (!nombre.success) return volver("error=Nombre%20inv%C3%A1lido");
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const { error } = await sb.from("profiles").update({ nombre: nombre.data, actualizado_en: new Date().toISOString() }).eq("id", ctx.userId);
  if (error) return volver(`error=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  volver("ok=perfil");
}

export async function crearHogar(form: FormData) {
  const nombre = z.string().trim().min(1).max(80).safeParse(form.get("nombre"));
  if (!nombre.success) return volver("error=Escribe%20un%20nombre");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("crear_hogar", { p_nombre: nombre.data });
  if (error) return volver(`error=${encodeURIComponent(error.message)}`);
  (await cookies()).set("espacio", "compartido", { path: "/", sameSite: "lax", httpOnly: true });
  revalidatePath("/", "layout");
  volver("ok=hogar");
}

export async function invitar(form: FormData) {
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return volver("error=Correo%20inv%C3%A1lido");
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc("crear_invitacion", { p_email: email.data });
  if (error) return volver(`error=${encodeURIComponent(error.message)}`);
  // El enlace se muestra una sola vez; en la base solo queda su huella (hash).
  volver(`invitacion=${encodeURIComponent(`${process.env.NEXT_PUBLIC_SITIO_URL}/invitacion/${data}`)}`);
}

export async function guardarReparto(form: FormData) {
  const pct = Number(String(form.get("pct") ?? "").replace(",", "."));
  if (!(pct >= 0 && pct <= 100)) return volver("error=Porcentaje%20inv%C3%A1lido");
  const ctx = await contexto();
  if (!ctx.hogar || ctx.miembros.length !== 2) return volver("error=Faltan%20miembros");
  const sb = await supabaseServidor();
  const [a, b] = ctx.miembros;
  const r1 = await sb.from("household_members").update({ porcentaje_aporte: pct }).eq("household_id", ctx.hogar.id).eq("user_id", a.user_id);
  const r2 = await sb.from("household_members").update({ porcentaje_aporte: 100 - pct }).eq("household_id", ctx.hogar.id).eq("user_id", b.user_id);
  if (r1.error || r2.error) return volver(`error=${encodeURIComponent((r1.error ?? r2.error)!.message)}`);
  revalidatePath("/", "layout");
  volver("ok=reparto");
}

export async function crearCategoria(form: FormData) {
  const r = z.object({
    nombre: z.string().trim().min(1).max(60),
    tipo: z.enum(["ingreso", "gasto"]),
    espacio: z.enum(["personal", "compartido"]),
    esencial: z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  if (!r.success) return volver("error=Categor%C3%ADa%20inv%C3%A1lida");
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const compartido = r.data.espacio === "compartido" && ctx.hogar;
  const { error } = await sb.from("categories").insert({
    owner_user_id: compartido ? null : ctx.userId, household_id: compartido ? ctx.hogar!.id : null,
    nombre: r.data.nombre, tipo: r.data.tipo, esencial: r.data.esencial === "si",
  });
  if (error) return volver(`error=${encodeURIComponent(error.code === "23505" ? "Esa categoría ya existe" : error.message)}`);
  revalidatePath("/", "layout");
  volver("ok=categoria");
}
