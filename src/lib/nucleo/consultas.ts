// Lecturas a Supabase, iguales para la web y la app iOS. RLS aplica siempre.
import { ambito } from "./contexto";
import type {
  Cliente, Contexto, Espacio, FilaCategoria, FilaCuenta, FilaDeuda, FilaMeta, FilaMovimiento, FilaRegla, FilaReparto,
} from "./tipos";

/** Genera recurrentes pendientes hasta hoy (idempotente). */
export async function ponerAlDiaRecurrentes(sb: Cliente, hoy: string) {
  await sb.rpc("generar_recurrentes", { p_hasta: hoy });
}

export async function cuentas(sb: Cliente, ctx: Contexto, espacio: Espacio = ctx.espacio): Promise<FilaCuenta[]> {
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("v_saldos_cuenta").select("*").eq(a.columna, a.valor).order("nombre");
  if (error) throw error;
  return (data ?? []) as FilaCuenta[];
}

export async function categorias(sb: Cliente, ctx: Contexto, espacio: Espacio = ctx.espacio): Promise<FilaCategoria[]> {
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("categories").select("id, nombre, tipo, esencial")
    .eq(a.columna, a.valor).eq("archivada", false).order("nombre");
  if (error) throw error;
  return (data ?? []) as FilaCategoria[];
}

export interface FiltrosMovimientos {
  desde?: string;
  hasta?: string;
  espacio?: Espacio;
  categoria?: string;
  tipo?: string;
  pagadoPor?: string;
  texto?: string;
  limite?: number;
}

export async function movimientos(sb: Cliente, ctx: Contexto, opciones: FiltrosMovimientos = {}): Promise<FilaMovimiento[]> {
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

export async function movimiento(sb: Cliente, id: string): Promise<FilaMovimiento | null> {
  const { data, error } = await sb.from("transactions").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as FilaMovimiento | null;
}

/** Traspasos compartidos que hice desde mis cuentas (aportes al hogar o a metas). */
export async function misAportes(sb: Cliente, ctx: Contexto, desde: string, hasta: string): Promise<FilaMovimiento[]> {
  if (!ctx.hogar) return [];
  const { data, error } = await sb.from("transactions").select("*")
    .eq("household_id", ctx.hogar.id).eq("tipo", "traspaso").eq("pagado_por", ctx.userId)
    .gte("fecha", desde).lte("fecha", hasta);
  if (error) throw error;
  return (data ?? []) as FilaMovimiento[];
}

export async function repartos(sb: Cliente, ids: string[]): Promise<FilaReparto[]> {
  if (ids.length === 0) return [];
  const { data, error } = await sb.from("transaction_splits").select("transaction_id, user_id, monto").in("transaction_id", ids);
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, monto: Number(r.monto) }));
}

/** Repartos de los gastos compartidos de un rango de fechas, sin esperar a tener los ids. */
export async function repartosDelHogar(sb: Cliente, hogarId: string, desde: string, hasta: string): Promise<FilaReparto[]> {
  const { data, error } = await sb.from("transaction_splits")
    .select("transaction_id, user_id, monto, transactions!inner(household_id, fecha)")
    .eq("transactions.household_id", hogarId).gte("transactions.fecha", desde).lte("transactions.fecha", hasta);
  if (error) throw error;
  return (data ?? []).map(({ transaction_id, user_id, monto }) => ({ transaction_id, user_id, monto: Number(monto) }));
}

/** Metas activas visibles (personales mías y compartidas), o solo de un espacio. */
export async function metas(sb: Cliente, ctx: Contexto, espacio?: Espacio): Promise<FilaMeta[]> {
  let q = sb.from("v_metas").select("*").eq("archivada", false);
  if (espacio) {
    const a = ambito(ctx, espacio);
    q = q.eq(a.columna, a.valor);
  }
  const { data, error } = await q.order("creado_en");
  if (error) throw error;
  return (data ?? []) as FilaMeta[];
}

export interface ParticipanteMeta { goal_id: string; user_id: string; porcentaje: number }
export interface AporteMeta { goal_id: string; user_id: string; aportado: number }
export interface MovimientoMeta { id: string; fecha: string; monto: number; pagado_por: string; account_id: string; to_account_id: string | null }

/** Participantes, aportes por persona e historial reciente de un grupo de metas. */
export async function detalleMetas(sb: Cliente, ms: FilaMeta[]) {
  if (ms.length === 0) return { participantes: [] as ParticipanteMeta[], aportes: [] as AporteMeta[], historial: [] as MovimientoMeta[] };
  const ids = ms.map((m) => m.id);
  const [{ data: participantes }, { data: aportes }, { data: historial }] = await Promise.all([
    sb.from("goal_members").select("goal_id, user_id, porcentaje").in("goal_id", ids),
    sb.from("v_aportes_meta").select("goal_id, user_id, aportado").in("goal_id", ids),
    sb.from("transactions").select("id, fecha, monto, pagado_por, account_id, to_account_id")
      .eq("tipo", "traspaso").in("to_account_id", ms.map((m) => m.account_id)).order("fecha", { ascending: false }).limit(50),
  ]);
  return {
    participantes: (participantes ?? []).map((p) => ({ ...p, porcentaje: Number(p.porcentaje) })) as ParticipanteMeta[],
    aportes: (aportes ?? []).map((a) => ({ ...a, aportado: Number(a.aportado) })) as AporteMeta[],
    historial: (historial ?? []) as MovimientoMeta[],
  };
}

export async function reglasRecurrentes(sb: Cliente, ctx: Contexto, espacio: Espacio = ctx.espacio): Promise<FilaRegla[]> {
  const a = ambito(ctx, espacio);
  const { data, error } = await sb.from("recurring_rules").select("*").eq(a.columna, a.valor).eq("activa", true).order("descripcion");
  if (error) throw error;
  return (data ?? []) as FilaRegla[];
}

/** Deudas activas visibles (personales mías y compartidas), o solo de un espacio. */
export async function deudas(sb: Cliente, ctx: Contexto, espacio?: Espacio): Promise<FilaDeuda[]> {
  let q = sb.from("v_deudas").select("*").eq("archivada", false);
  if (espacio) {
    const a = ambito(ctx, espacio);
    q = q.eq(a.columna, a.valor);
  }
  const { data, error } = await q.order("creado_en");
  if (error) throw error;
  return ((data ?? []) as FilaDeuda[]).map((d) => ({ ...d, tasa_ea: Number(d.tasa_ea) }));
}

export interface PagoDeuda { id: string; debt_id: string; fecha: string; capital: number; interes: number; pagado_por: string }

/** Pagos de las deudas activas (RLS ya limita a las que veo). */
export async function pagosDeudas(sb: Cliente): Promise<PagoDeuda[]> {
  const { data, error } = await sb.from("debt_payments").select("id, debt_id, fecha, capital, interes, pagado_por, debts!inner(archivada)")
    .eq("debts.archivada", false).order("fecha", { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []).map(({ id, debt_id, fecha, capital, interes, pagado_por }) => ({ id, debt_id, fecha, capital, interes, pagado_por }) as PagoDeuda);
}

/** Saldo inicial y movimientos de un grupo de cuentas (para el flujo de caja). */
export async function datosFlujo(sb: Cliente, ids: string[], hasta: string) {
  if (ids.length === 0) return { iniciales: [] as { id: string; saldo_inicial: number }[], tocan: [] as FilaMovimiento[] };
  const [{ data: tocan, error: e1 }, { data: iniciales, error: e2 }] = await Promise.all([
    sb.from("transactions").select("tipo, monto, fecha, account_id, to_account_id")
      .or(`account_id.in.(${ids.join(",")}),to_account_id.in.(${ids.join(",")})`).lte("fecha", hasta),
    sb.from("accounts").select("id, saldo_inicial").in("id", ids),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return { iniciales: (iniciales ?? []) as { id: string; saldo_inicial: number }[], tocan: (tocan ?? []) as FilaMovimiento[] };
}

export interface TotalesPersona {
  user_id: string;
  nombre: string;
  comparte_saldo: boolean;
  comparte_resumen: boolean;
  /** null si esa persona no comparte su saldo. */
  disponible: number | null;
  ingresos: number | null;
  gastos: number | null;
}

/** Totales personales de cada miembro del hogar (solo de quien los comparte). */
export async function resumenHogar(sb: Cliente, desde: string, hasta: string): Promise<TotalesPersona[]> {
  const { data, error } = await sb.rpc("resumen_hogar", { p_desde: desde, p_hasta: hasta });
  if (error) throw error;
  return ((data ?? []) as TotalesPersona[]).map((p) => ({
    ...p,
    disponible: p.disponible === null ? null : Number(p.disponible),
    ingresos: p.ingresos === null ? null : Number(p.ingresos),
    gastos: p.gastos === null ? null : Number(p.gastos),
  }));
}

/** Activa o quita "compartir mis totales" (saldo disponible y balance del mes) con mi pareja. */
export async function compartirMisTotales(sb: Cliente, ctx: Contexto, activar: boolean) {
  if (!ctx.hogar) throw new Error("Primero crea el espacio compartido.");
  const tipos = ["saldo_total", "resumen_mensual"];
  if (activar) {
    const { error } = await sb.from("sharing_grants").upsert(
      tipos.map((tipo) => ({ owner_user_id: ctx.userId, household_id: ctx.hogar!.id, tipo })),
      { onConflict: "owner_user_id,household_id,tipo", ignoreDuplicates: true });
    if (error) throw error;
  } else {
    const { error } = await sb.from("sharing_grants").delete()
      .eq("owner_user_id", ctx.userId).eq("household_id", ctx.hogar.id).in("tipo", tipos);
    if (error) throw error;
  }
}
