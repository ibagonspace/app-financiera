"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { servicios } from "@/lib/nucleo";
import { aCentavos } from "@/lib/finanzas";

const err = (m: string) => redirect(`/metas?error=${encodeURIComponent(m)}`);
const monto = (t: string) => { try { const n = aCentavos(t); return n > 0 ? n : null; } catch { return null; } };

const Meta = z.object({
  espacio: z.enum(["personal", "compartido"]),
  nombre: z.string().trim().min(1, "Escribe el nombre de la meta").max(80),
  descripcion: z.string().trim().max(300).optional(),
  objetivo: z.string(),
  fecha_limite: z.string().optional(),
  pct_primero: z.string().optional(),
  es_independencia: z.string().optional(),
  volver: z.string().optional(),
});

export async function crearMeta(form: FormData) {
  // Se puede crear desde el inicio: vuelve ahí con el resultado.
  const desdeInicio = form.get("volver") === "inicio";
  const err = (m: string) => redirect(`${desdeInicio ? "/" : "/metas"}?error=${encodeURIComponent(m)}${desdeInicio ? "#metas" : ""}`);
  const r = Meta.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const d = r.data;
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const res = await servicios.crearMeta(sb, ctx, {
    espacio: d.espacio, nombre: d.nombre, descripcion: d.descripcion, objetivo: monto(d.objetivo),
    fecha_limite: d.fecha_limite, pct_primero: Number((d.pct_primero ?? "50").replace(",", ".")),
    es_independencia: d.es_independencia === "si",
  });
  if (res.error) return err(res.error);
  revalidatePath("/", "layout");
  redirect(desdeInicio ? "/?ok=meta#metas" : "/metas?ok=meta");
}

const Aporte = z.object({
  goal_id: z.uuid(),
  desde: z.uuid("Elige de qué cuenta sale el dinero"),
  monto: z.string(),
  fecha: z.iso.date(),
  retiro: z.string().optional(),
});

export async function aportarMeta(form: FormData) {
  const r = Aporte.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const res = await servicios.aportarMeta(sb, ctx, {
    goal_id: r.data.goal_id, desde: r.data.desde, monto: monto(r.data.monto) ?? 0, fecha: r.data.fecha, retiro: r.data.retiro === "si",
  });
  if (res.error) return err(res.error);
  revalidatePath("/", "layout");
  redirect("/metas?ok=aporte");
}

export async function archivarMeta(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const { error } = await servicios.archivarMeta(await supabaseServidor(), id);
  if (error) return err(error);
  revalidatePath("/", "layout");
  redirect("/metas");
}
