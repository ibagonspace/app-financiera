import "server-only";
import { cache } from "react";
import { supabaseServidor } from "./supabase/server";
import { ambito, type Contexto, type Espacio } from "./datos";

export interface FilaMovimiento {
  id: string;
  tipo: "ingreso" | "gasto" | "traspaso";
  monto: number;
  fecha: string;
  descripcion: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  naturaleza: string;
  metodo_pago: string | null;
  pagado_por: string;
  notas: string | null;
  owner_user_id: string | null;
  household_id: string | null;
  recurring_rule_id: string | null;
}

export interface FilaCuenta {
  account_id: string;
  nombre: string;
  tipo: string;
  saldo: number;
  archivada: boolean;
  owner_user_id: string | null;
  household_id: string | null;
}

export interface FilaCategoria {
  id: string;
  nombre: string;
  tipo: "ingreso" | "gasto";
  esencial: boolean;
}

/** Genera recurrentes pendientes hasta hoy (idempotente). */
export const ponerAlDiaRecurrentes = cache(async (hoy: string) => {
  const sb = await supabaseServidor();
  await sb.rpc("generar_recurrentes", { p_hasta: hoy });
});

export async function cuentas(ctx: Contexto, espacio: Espacio = ctx.espacio): Promise<FilaCuenta[]> {
  const sb = await supabaseServidor();
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("v_saldos_cuenta").select("*").eq(a.columna, a.valor).order("nombre");
  if (error) throw error;
  return (data ?? []) as FilaCuenta[];
}

export async function categorias(ctx: Contexto, espacio: Espacio = ctx.espacio): Promise<FilaCategoria[]> {
  const sb = await supabaseServidor();
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("categories").select("id, nombre, tipo, esencial")
    .eq(a.columna, a.valor).eq("archivada", false).order("nombre");
  if (error) throw error;
  return (data ?? []) as FilaCategoria[];
}

export async function movimientos(
  ctx: Contexto,
  opciones: { desde?: string; hasta?: string; espacio?: Espacio; categoria?: string; tipo?: string; pagadoPor?: string; texto?: string; limite?: number } = {},
): Promise<FilaMovimiento[]> {
  const sb = await supabaseServidor();
  const a = ambito(ctx, opciones.espacio ?? ctx.espacio);
  let q = sb.from("transactions").select("*").eq(a.columna, a.valor);
  if (opciones.desde) q = q.gte("fecha", opciones.desde);
  if (opciones.hasta) q = q.lte("fecha", opciones.hasta);
  if (opciones.categoria) q = q.eq("category_id", opciones.categoria);
  if (opciones.tipo) q = q.eq("tipo", opciones.tipo);
  if (opciones.pagadoPor) q = q.eq("pagado_por", opciones.pagadoPor);
  if (opciones.texto) q = q.ilike("descripcion", `%${opciones.texto.replace(/[%_]/g, "")}%`);
  q = q.order("fecha", { ascending: false }).order("creado_en", { ascending: false });
  if (opciones.limite) q = q.limit(opciones.limite);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as FilaMovimiento[];
}

/** Traspasos compartidos que tocan mis cuentas personales (aportes que hice). */
export async function misAportes(ctx: Contexto, desde: string, hasta: string): Promise<FilaMovimiento[]> {
  if (!ctx.hogar) return [];
  const sb = await supabaseServidor();
  const { data, error } = await sb.from("transactions").select("*")
    .eq("household_id", ctx.hogar.id).eq("tipo", "traspaso").eq("pagado_por", ctx.userId)
    .gte("fecha", desde).lte("fecha", hasta);
  if (error) throw error;
  return (data ?? []) as FilaMovimiento[];
}

export async function repartos(ids: string[]) {
  if (ids.length === 0) return [] as { transaction_id: string; user_id: string; monto: number }[];
  const sb = await supabaseServidor();
  const { data, error } = await sb.from("transaction_splits").select("transaction_id, user_id, monto").in("transaction_id", ids);
  if (error) throw error;
  return data ?? [];
}

/** Repartos de los gastos compartidos de un rango de fechas, sin esperar a tener los ids. */
export async function repartosDelHogar(hogarId: string, desde: string, hasta: string) {
  const sb = await supabaseServidor();
  const { data, error } = await sb.from("transaction_splits")
    .select("transaction_id, user_id, monto, transactions!inner(household_id, fecha)")
    .eq("transactions.household_id", hogarId).gte("transactions.fecha", desde).lte("transactions.fecha", hasta);
  if (error) throw error;
  return (data ?? []).map(({ transaction_id, user_id, monto }) => ({ transaction_id, user_id, monto: Number(monto) }));
}

export interface FilaMeta {
  id: string;
  nombre: string;
  descripcion: string | null;
  monto_objetivo: number;
  fecha_inicio: string;
  fecha_limite: string | null;
  account_id: string;
  es_independencia: boolean;
  acumulado: number;
  pendiente: number;
  owner_user_id: string | null;
  household_id: string | null;
}

export async function metas(ctx: Contexto, espacio?: Espacio): Promise<FilaMeta[]> {
  const sb = await supabaseServidor();
  let q = sb.from("v_metas").select("*").eq("archivada", false);
  if (espacio) {
    const a = ambito(ctx, espacio);
    q = q.eq(a.columna, a.valor);
  }
  const { data, error } = await q.order("creado_en");
  if (error) throw error;
  return (data ?? []) as FilaMeta[];
}

export async function reglasRecurrentes(ctx: Contexto, espacio: Espacio = ctx.espacio) {
  const sb = await supabaseServidor();
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("recurring_rules").select("*").eq(a.columna, a.valor).eq("activa", true).order("descripcion");
  if (error) throw error;
  return data ?? [];
}

export interface FilaDeuda {
  id: string;
  nombre: string;
  acreedor: string;
  saldo_inicial: number;
  tasa_ea: number;
  cuota_mensual: number;
  dia_pago: number | null;
  fecha_inicio: string;
  plazo_meses: number | null;
  fecha_vencimiento: string | null;
  responsable: string;
  notas: string | null;
  archivada: boolean;
  owner_user_id: string | null;
  household_id: string | null;
  capital_pagado: number;
  intereses_pagados: number;
  saldo_pendiente: number;
  ultimo_pago: string | null;
  numero_pagos: number;
  /** Tarjeta de crédito: su cuenta (tipo tarjeta), el cupo y lo que queda disponible. */
  account_id: string | null;
  cupo: number | null;
  es_tarjeta: boolean;
  cupo_disponible: number | null;
}

/** Deudas activas visibles (personales mías y compartidas), o solo de un espacio. */
export async function deudas(ctx: Contexto, espacio?: Espacio): Promise<FilaDeuda[]> {
  const sb = await supabaseServidor();
  let q = sb.from("v_deudas").select("*").eq("archivada", false);
  if (espacio) {
    const a = ambito(ctx, espacio);
    q = q.eq(a.columna, a.valor);
  }
  const { data, error } = await q.order("creado_en");
  if (error) throw error;
  return ((data ?? []) as FilaDeuda[]).map((d) => ({ ...d, tasa_ea: Number(d.tasa_ea) }));
}
