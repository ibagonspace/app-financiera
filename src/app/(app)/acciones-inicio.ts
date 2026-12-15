"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto, hoyISO } from "@/lib/datos";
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
  if (!(monto > 0)) return err("Escribe un valor válido");
  const ctx = await contexto();
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return err("Aún no tienes espacio compartido");
  const unaVez = d.frecuencia === "una_vez";
  const sb = await supabaseServidor();
  const { error } = await sb.from("recurring_rules").insert({
    owner_user_id: compartido ? null : ctx.userId,
    household_id: compartido ? ctx.hogar!.id : null,
    tipo: "gasto", descripcion: d.descripcion, monto, account_id: d.cuenta,
    category_id: d.categoria || null, naturaleza: "fijo", pagado_por: ctx.userId,
    frecuencia: unaVez ? "mensual" : d.frecuencia, fecha_inicio: d.fecha, fecha_fin: unaVez ? d.fecha : null,
  });
  if (error) return err(`No se guardó: ${error.message}`);
  // Si la fecha ya pasó o es hoy, se registra de una vez.
  if (d.fecha <= hoyISO()) {
    const g = await sb.rpc("generar_recurrentes", { p_hasta: hoyISO() });
    if (g.error) return err(`El pago se programó, pero no se registró el de hoy: ${g.error.message}`);
  }
  revalidatePath("/", "layout");
  redirect("/?ok=pago#proximos");
}
