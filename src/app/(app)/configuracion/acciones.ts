"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { servicios } from "@/lib/nucleo";

const volver = (q: string) => redirect(`/configuracion?${q}`);

export async function guardarPerfil(form: FormData) {
  const nombre = z.string().trim().min(1).max(60).safeParse(form.get("nombre"));
  if (!nombre.success) return volver("error=Nombre%20inv%C3%A1lido");
  const ctx = await contexto();
  const { error } = await servicios.guardarPerfil(await supabaseServidor(), ctx, nombre.data);
  if (error) return volver(`error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  volver("ok=perfil");
}

export async function crearHogar(form: FormData) {
  const nombre = z.string().trim().min(1).max(80).safeParse(form.get("nombre"));
  if (!nombre.success) return volver("error=Escribe%20un%20nombre");
  const { error } = await servicios.crearHogar(await supabaseServidor(), nombre.data);
  if (error) return volver(`error=${encodeURIComponent(error)}`);
  (await cookies()).set("espacio", "compartido", { path: "/", sameSite: "lax", httpOnly: true });
  revalidatePath("/", "layout");
  volver("ok=hogar");
}

export async function invitar(form: FormData) {
  const email = z.email().safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return volver("error=Correo%20inv%C3%A1lido");
  const { token, error } = await servicios.crearInvitacion(await supabaseServidor(), email.data);
  if (error) return volver(`error=${encodeURIComponent(error)}`);
  // El enlace se muestra una sola vez; en la base solo queda su huella (hash).
  volver(`invitacion=${encodeURIComponent(`${process.env.NEXT_PUBLIC_SITIO_URL}/invitacion/${token}`)}`);
}

export async function guardarReparto(form: FormData) {
  const pct = Number(String(form.get("pct") ?? "").replace(",", "."));
  if (!(pct >= 0 && pct <= 100)) return volver("error=Porcentaje%20inv%C3%A1lido");
  const ctx = await contexto();
  const { error } = await servicios.guardarReparto(await supabaseServidor(), ctx, pct);
  if (error) return volver(`error=${encodeURIComponent(error)}`);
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
  const { error } = await servicios.crearCategoria(await supabaseServidor(), ctx, { ...r.data, esencial: r.data.esencial === "si" });
  if (error) return volver(`error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  volver("ok=categoria");
}
