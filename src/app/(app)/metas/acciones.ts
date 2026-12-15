"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto, hoyISO } from "@/lib/datos";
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
  const objetivo = monto(d.objetivo);
  if (!objetivo) return err("Escribe una cantidad objetivo válida");
  const fecha = d.fecha_limite?.trim() || null;
  if (fecha && fecha < hoyISO()) return err("La fecha límite ya pasó");
  const ctx = await contexto();
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return err("Aún no tienes espacio compartido");
  const sb = await supabaseServidor();
  const ambito = compartido ? { household_id: ctx.hogar!.id } : { owner_user_id: ctx.userId };

  const { data: cuenta, error: e1 } = await sb.from("accounts")
    .insert({ ...ambito, nombre: `Meta: ${d.nombre}`, tipo: "meta" }).select("id").single();
  if (e1 || !cuenta) return err(`No se guardó: ${e1?.message}`);
  const { data: meta, error: e2 } = await sb.from("goals").insert({
    ...ambito, nombre: d.nombre, descripcion: d.descripcion || null, monto_objetivo: objetivo,
    fecha_limite: fecha, account_id: cuenta.id, es_independencia: compartido && d.es_independencia === "si",
  }).select("id").single();
  if (e2 || !meta) {
    await sb.from("accounts").delete().eq("id", cuenta.id);
    return err(`No se guardó: ${e2?.message}`);
  }
  if (compartido && ctx.miembros.length === 2) {
    const pct = Number((d.pct_primero ?? "50").replace(",", "."));
    if (!(pct >= 0 && pct <= 100)) return err("El porcentaje debe estar entre 0 y 100");
    const { error } = await sb.from("goal_members").insert([
      { goal_id: meta.id, user_id: ctx.miembros[0].user_id, porcentaje: pct },
      { goal_id: meta.id, user_id: ctx.miembros[1].user_id, porcentaje: 100 - pct },
    ]);
    if (error) return err(`La meta se creó, pero no el reparto: ${error.message}`);
  }
  if (compartido && d.es_independencia === "si") {
    await sb.from("independence_plans").update({ goal_id: meta.id, fecha_objetivo: fecha }).eq("household_id", ctx.hogar!.id);
  }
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
  const m = monto(r.data.monto);
  if (!m) return err("Escribe un monto válido");
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const { data: meta } = await sb.from("goals").select("id, nombre, account_id, owner_user_id, household_id").eq("id", r.data.goal_id).single();
  if (!meta) return err("Meta no encontrada");
  const retiro = r.data.retiro === "si";
  const p = {
    tipo: "traspaso", monto: m, fecha: r.data.fecha,
    descripcion: `${retiro ? "Retiro de" : "Aporte a"} ${meta.nombre}`,
    account_id: retiro ? meta.account_id : r.data.desde,
    to_account_id: retiro ? r.data.desde : meta.account_id,
    pagado_por: ctx.userId,
    ...(meta.household_id ? { household_id: meta.household_id } : { owner_user_id: ctx.userId }),
  };
  const { error } = await sb.rpc("guardar_movimiento", { p });
  if (error) return err(`No se guardó: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/metas?ok=aporte");
}

export async function archivarMeta(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const sb = await supabaseServidor();
  const { error } = await sb.from("goals").update({ archivada: true }).eq("id", id);
  if (error) return err(error.message);
  revalidatePath("/", "layout");
  redirect("/metas");
}
