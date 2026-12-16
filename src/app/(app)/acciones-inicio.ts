"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { servicios } from "@/lib/nucleo";
import * as n from "@/lib/nucleo";
import { aCentavos } from "@/lib/finanzas";

const err = (m: string) => redirect(`/?error=${encodeURIComponent(m)}#proximos`);

const Pago = z.object({
  espacio: z.enum(["personal", "compartido"]),
  descripcion: z.string().trim().min(1, "Escribe qué vas a pagar").max(120),
  monto: z.string(),
  frecuencia: z.enum(["una_vez", "semanal", "quincenal", "mensual", "bimestral", "trimestral", "anual"]),
  fecha: z.iso.date("Elige la fecha del próximo pago"),
  cuenta: z.uuid("Elige de qué cuenta o tarjeta sale"),
  categoria: z.uuid().optional().or(z.literal("")),
});

/**
 * Pago programado (suscripción, servicio, cuenta por pagar): queda como regla
 * recurrente; la app registra el gasto en cada fecha, sin duplicarlo.
 * "Una sola vez" es una regla que empieza y termina el mismo día.
 */
export async function crearPagoProgramado(form: FormData) {
  const r = Pago.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const d = r.data;
  let monto: number;
  try { monto = aCentavos(d.monto); } catch { return err("Escribe un valor válido"); }
  const ctx = await contexto();
  const sb = await supabaseServidor();
  const res = await servicios.crearPagoProgramado(sb, ctx, {
    espacio: d.espacio, descripcion: d.descripcion, monto, frecuencia: d.frecuencia, fecha: d.fecha, cuenta: d.cuenta, categoria: d.categoria || null,
  });
  if (res.error) return err(res.error);
  revalidatePath("/", "layout");
  redirect("/?ok=pago#proximos");
}

/** Compartir (o dejar de compartir) mi disponible y mi balance del mes con mi pareja. */
export async function compartirTotales(form: FormData) {
  const activar = form.get("activar") === "1";
  const ctx = await contexto();
  try {
    await n.compartirMisTotales(await supabaseServidor(), ctx, activar);
  } catch (e) {
    return redirect(`/?error=${encodeURIComponent(e instanceof Error ? e.message : "No se pudo guardar.")}#presupuesto`);
  }
  revalidatePath("/", "layout");
  redirect(`/?ok=${activar ? "comparto" : "nocomparto"}#presupuesto`);
}
