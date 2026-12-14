"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";

const cent = z.number().int().min(0).max(1e15);
const Plan = z.object({
  fecha_objetivo: z.iso.date().nullable(),
  meses_fondo_emergencia: z.number().min(0).max(24),
  items: z.array(z.object({
    tipo: z.enum(["inicial", "mensual"]),
    concepto: z.string().trim().min(1).max(80),
    monto: cent,
    esencial: z.boolean(),
  })).max(60),
  personas: z.record(z.string(), z.object({
    ingresoMensual: cent, gastosHoy: cent, gastosPersonalesDespues: cent, cuotasDeuda: cent,
    ahorroExtra: cent, ingresoFijoPct: z.number().min(0).max(100), aportePct: z.number().min(0).max(100),
  })),
});

export async function guardarPlan(json: string): Promise<{ ok: boolean; error?: string }> {
  const r = Plan.safeParse(JSON.parse(json));
  if (!r.success) return { ok: false, error: `Datos inválidos: ${r.error.issues[0].message}` };
  const ctx = await contexto();
  if (!ctx.hogar) return { ok: false, error: "Aún no tienes espacio compartido" };
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("guardar_plan", { p: r.data });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/independencia");
  return { ok: true };
}
