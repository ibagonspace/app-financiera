// Lecturas de la app: las mismas consultas que la web (src/lib/nucleo),
// guardadas en el teléfono para verlas sin internet, más los cambios que
// todavía están en la cola (marcados como pendientes).
import { useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import {
  categorias, cuentas, datosFlujo, deudas, detalleMetas, hoyISO, metas, misAportes, movimientos, pagosDeudas,
  ponerAlDiaRecurrentes, rangoInicio, rangoMes, reglasRecurrentes, repartosDelHogar, resumenDinero, resumenInicio,
  cuentasDiarias, resumenHogar, serieHogar, type Contexto, type Espacio, type FilaCuenta, type FilaMeta, type FilaMovimiento, type FiltrosMovimientos,
} from "../compartido";
import { leerCola, suscribirCola, type EnCola } from "./cola";
import { useCtx } from "./sesion";
import { supabase } from "./supabase";

export type MovimientoVista = FilaMovimiento & { pendiente?: boolean; errorCola?: string };

const usarCola = () => useSyncExternalStore(suscribirCola, leerCola);

const enAmbito = (fila: { owner_user_id: string | null; household_id: string | null }, ctx: Contexto, espacio: Espacio) =>
  espacio === "compartido" ? !!fila.household_id && fila.household_id === ctx.hogar?.id : fila.owner_user_id === ctx.userId;

/** Convierte un cambio de la cola en la fila que verá la persona mientras se sube. */
function filaDe(item: EnCola, ctx: Contexto): MovimientoVista | null {
  const op = item.op;
  if (op.tipo === "movimiento") {
    const d = op.datos;
    const compartido = d.espacio === "compartido";
    return {
      id: op.id, tipo: d.tipo, monto: d.monto, fecha: d.fecha, descripcion: d.descripcion,
      account_id: d.account_id, to_account_id: d.tipo === "traspaso" ? d.to_account_id ?? null : null,
      category_id: d.tipo === "traspaso" ? null : d.category_id ?? null, naturaleza: d.naturaleza,
      metodo_pago: d.metodo_pago ?? null, pagado_por: compartido ? d.pagado_por ?? ctx.userId : ctx.userId,
      notas: d.notas ?? null, owner_user_id: compartido ? null : ctx.userId, household_id: compartido ? ctx.hogar?.id ?? null : null,
      recurring_rule_id: null, pendiente: true, errorCola: item.error,
    };
  }
  if (op.tipo === "aporte") {
    const d = op.datos;
    return {
      id: op.id, tipo: "traspaso", monto: d.monto, fecha: d.fecha,
      descripcion: `${d.retiro ? "Retiro de" : "Aporte a"} ${op.vista.nombre}`,
      account_id: d.retiro ? op.vista.cuentaMeta : d.desde, to_account_id: d.retiro ? d.desde : op.vista.cuentaMeta,
      category_id: null, naturaleza: "variable", metodo_pago: null, pagado_por: ctx.userId, notas: null,
      owner_user_id: op.vista.household_id ? null : ctx.userId, household_id: op.vista.household_id,
      recurring_rule_id: null, pendiente: true, errorCola: item.error,
    };
  }
  return null;
}

/** Movimientos del servidor + cambios pendientes (altas, ediciones y borrados). */
export function conCola(movs: FilaMovimiento[], cola: EnCola[], ctx: Contexto, espacio: Espacio, f: FiltrosMovimientos = {}): MovimientoVista[] {
  const borrados = new Set(cola.filter((c) => c.op.tipo === "borrar" && !c.error).map((c) => c.op.id));
  const pendientes = cola.map((c) => filaDe(c, ctx)).filter((x): x is MovimientoVista => !!x);
  const editados = new Map(pendientes.filter((p) => movs.some((m) => m.id === p.id)).map((p) => [p.id, p]));
  const base = movs.filter((m) => !borrados.has(m.id)).map((m) => {
    const e = editados.get(m.id);
    return e ? { ...m, ...e, owner_user_id: m.owner_user_id, household_id: m.household_id } : m;
  });
  const nuevos = pendientes.filter((p) => !editados.has(p.id) && enAmbito(p, ctx, espacio)
    && (!f.desde || p.fecha >= f.desde) && (!f.hasta || p.fecha <= f.hasta)
    && (!f.tipo || p.tipo === f.tipo) && (!f.categoria || p.category_id === f.categoria)
    && (!f.pagadoPor || p.pagado_por === f.pagadoPor)
    && (!f.texto || p.descripcion.toLowerCase().includes(f.texto.toLowerCase())));
  return [...nuevos, ...base].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Saldos con los altas pendientes ya aplicadas (lo demás lo recalcula la nube). */
export function cuentasConCola(ctas: FilaCuenta[], cola: EnCola[], ctx: Contexto): FilaCuenta[] {
  const delta = new Map<string, number>();
  const sumarA = (id: string | null, x: number) => { if (id) delta.set(id, (delta.get(id) ?? 0) + x); };
  for (const c of cola) {
    if (c.error || (c.op.tipo === "movimiento" && c.op.edicion)) continue;
    const f = filaDe(c, ctx);
    if (!f) continue;
    if (f.tipo === "ingreso") sumarA(f.account_id, f.monto);
    else if (f.tipo === "gasto") sumarA(f.account_id, -f.monto);
    else { sumarA(f.account_id, -f.monto); sumarA(f.to_account_id, f.monto); }
  }
  return ctas.map((c) => (delta.has(c.account_id) ? { ...c, saldo: c.saldo + delta.get(c.account_id)! } : c));
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------
export function useInicio() {
  const ctx = useCtx();
  const cola = usarCola();
  const hoy = hoyISO();
  const compartido = ctx.espacio === "compartido";
  const q = useQuery({
    queryKey: ["inicio", ctx.userId, ctx.espacio, hoy],
    queryFn: async () => {
      await ponerAlDiaRecurrentes(supabase, hoy);
      const { desde, hasta, inicioSerie } = rangoInicio(hoy);
      const [ctas, movs, cats, ms, reglas, dds, repsMes, aportesMes] = await Promise.all([
        cuentas(supabase, ctx),
        movimientos(supabase, ctx, { desde: inicioSerie, hasta }),
        categorias(supabase, ctx),
        // En la vista personal se ven también las metas compartidas (igual que la web).
        compartido ? metas(supabase, ctx, "compartido") : metas(supabase, ctx),
        reglasRecurrentes(supabase, ctx),
        deudas(supabase, ctx, ctx.espacio),
        compartido && ctx.hogar ? repartosDelHogar(supabase, ctx.hogar.id, desde, hasta) : Promise.resolve([]),
        compartido ? Promise.resolve([]) : misAportes(supabase, ctx, desde, hasta),
      ]);
      return { ctas, movs, cats, ms, reglas, dds, repsMes, aportesMes };
    },
  });
  const vista = useMemo(() => {
    if (!q.data) return null;
    const d = q.data;
    const movs = conCola(d.movs, cola, ctx, ctx.espacio);
    const ctas = cuentasConCola(d.ctas, cola, ctx);
    const resumen = resumenInicio({
      hoy, ctx, cuentas: ctas, movimientos: movs, categorias: d.cats, reglas: d.reglas, deudas: d.dds,
      repartosMes: d.repsMes, misAportesMes: d.aportesMes,
    });
    return { ...d, ctas, movs, resumen };
  }, [q.data, cola, ctx, hoy]);
  return { ...q, vista, hoy };
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------
export function useMovimientos(f: FiltrosMovimientos) {
  const ctx = useCtx();
  const cola = usarCola();
  const q = useQuery({
    queryKey: ["movimientos", ctx.userId, ctx.espacio, f],
    queryFn: async () => {
      const [movs, cats, ctas] = await Promise.all([
        movimientos(supabase, ctx, f), categorias(supabase, ctx), cuentas(supabase, ctx),
      ]);
      return { movs, cats, ctas };
    },
  });
  const movs = useMemo(() => (q.data ? conCola(q.data.movs, cola, ctx, ctx.espacio, f) : []), [q.data, cola, ctx, f]);
  return { ...q, movs };
}

/** Cuentas y categorías para registrar (las del espacio + mis cuentas personales en compartido). */
export function useFormulario(espacio: Espacio) {
  const ctx = useCtx();
  return useQuery({
    queryKey: ["formulario", ctx.userId, espacio, ctx.hogar?.id],
    queryFn: async () => {
      const compartido = espacio === "compartido";
      const [ctas, cats, propias] = await Promise.all([
        cuentas(supabase, ctx, espacio), categorias(supabase, ctx, espacio),
        compartido ? cuentas(supabase, ctx, "personal") : Promise.resolve([]),
      ]);
      return { ctas: ctas.filter((c) => !c.archivada), cats, propias: propias.filter((c) => !c.archivada) };
    },
  });
}

export function useMovimiento(id: string | undefined) {
  return useQuery({
    queryKey: ["movimiento", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("transactions").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      const { data: reps } = data ? await supabase.from("transaction_splits").select("user_id, monto").eq("transaction_id", id!) : { data: [] };
      return { mov: data as (FilaMovimiento & { actualizado_en: string }) | null, reps: (reps ?? []) as { user_id: string; monto: number }[] };
    },
  });
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------
export function useMetas() {
  const ctx = useCtx();
  const cola = usarCola();
  const q = useQuery({
    queryKey: ["metas", ctx.userId, ctx.hogar?.id],
    queryFn: async () => {
      const [todas, mias, comunes] = await Promise.all([
        metas(supabase, ctx),
        cuentas(supabase, ctx, "personal"),
        ctx.hogar ? cuentas(supabase, ctx, "compartido") : Promise.resolve([]),
      ]);
      const detalle = await detalleMetas(supabase, todas);
      return { todas, mias, comunes, ...detalle };
    },
  });
  const vista = useMemo(() => {
    if (!q.data) return null;
    // Metas creadas sin conexión y aportes pendientes.
    const nuevas: (FilaMeta & { nueva?: boolean })[] = cola.filter((c) => c.op.tipo === "meta" && !c.error).map((c) => {
      const op = c.op as Extract<EnCola["op"], { tipo: "meta" }>;
      const compartida = op.datos.espacio === "compartido";
      return {
        id: op.id, nombre: op.datos.nombre, descripcion: op.datos.descripcion ?? null, monto_objetivo: op.datos.objetivo ?? 0,
        fecha_inicio: hoyISO(), fecha_limite: op.datos.fecha_limite ?? null, account_id: op.cuenta,
        es_independencia: !!op.datos.es_independencia, acumulado: 0, pendiente: op.datos.objetivo ?? 0, nueva: true, owner_user_id: compartida ? null : ctx.userId,
        household_id: compartida ? ctx.hogar?.id ?? null : null,
      };
    });
    const todas = [...q.data.todas, ...nuevas.filter((n) => !q.data.todas.some((m) => m.id === n.id))].map((m) => {
      const extra = cola.filter((c) => c.op.tipo === "aporte" && !c.error && c.op.datos.goal_id === m.id)
        .reduce((s, c) => s + (c.op.tipo === "aporte" ? (c.op.datos.retiro ? -c.op.datos.monto : c.op.datos.monto) : 0), 0);
      const acumulado = m.acumulado + extra;
      return { ...m, acumulado, pendiente: Math.max(m.monto_objetivo - acumulado, 0), enCola: extra !== 0 || "nueva" in m };
    });
    return { ...q.data, todas, mias: cuentasConCola(q.data.mias, cola, ctx), comunes: cuentasConCola(q.data.comunes, cola, ctx) };
  }, [q.data, cola, ctx]);
  return { ...q, vista };
}

// ---------------------------------------------------------------------------
// Mi dinero / Dinero compartido
// ---------------------------------------------------------------------------
export function useDinero(espacio: Espacio) {
  const ctx = useCtx();
  const hoy = hoyISO();
  return useQuery({
    queryKey: ["dinero", ctx.userId, espacio, hoy],
    enabled: espacio === "personal" || !!ctx.hogar,
    queryFn: async () => {
      await ponerAlDiaRecurrentes(supabase, hoy);
      const mes = rangoMes(hoy);
      const [ctas, reglas, movsMes] = await Promise.all([
        cuentas(supabase, ctx, espacio), reglasRecurrentes(supabase, ctx, espacio),
        movimientos(supabase, ctx, { espacio, desde: mes.desde, hasta: mes.hasta }),
      ]);
      const { iniciales, tocan } = await datosFlujo(supabase, cuentasDiarias(ctas).map((c) => c.account_id), mes.hasta);
      return { ctas, reglas, resumen: resumenDinero({ hoy, cuentas: ctas, reglas, movimientosMes: movsMes, iniciales, tocan }) };
    },
  });
}

// ---------------------------------------------------------------------------
// Deudas
// ---------------------------------------------------------------------------
export function useDeudas() {
  const ctx = useCtx();
  return useQuery({
    queryKey: ["deudas", ctx.userId, ctx.hogar?.id],
    queryFn: async () => {
      const [todas, mias, comunes, catsMias, catsComunes, pagos] = await Promise.all([
        deudas(supabase, ctx), cuentas(supabase, ctx, "personal"),
        ctx.hogar ? cuentas(supabase, ctx, "compartido") : Promise.resolve([]),
        categorias(supabase, ctx, "personal"),
        ctx.hogar ? categorias(supabase, ctx, "compartido") : Promise.resolve([]),
        pagosDeudas(supabase),
      ]);
      return { todas, mias, comunes, catsMias, catsComunes, pagos };
    },
  });
}

// ---------------------------------------------------------------------------
// Presupuesto total del hogar (vista Compartido del inicio)
// ---------------------------------------------------------------------------
export function useResumenHogar(activo: boolean) {
  const ctx = useCtx();
  const hoy = hoyISO();
  return useQuery({
    queryKey: ["resumenHogar", ctx.userId, ctx.hogar?.id, hoy],
    enabled: activo && !!ctx.hogar,
    queryFn: () => {
      const { desde, hasta } = rangoMes(hoy);
      return resumenHogar(supabase, desde, hasta);
    },
  });
}

/** Ingresos y salidas de los dos, últimos 6 meses (para la gráfica de Compartido). */
export function useSerieHogar(activo: boolean) {
  const ctx = useCtx();
  const hoy = hoyISO();
  return useQuery({
    queryKey: ["serieHogar", ctx.userId, ctx.hogar?.id, hoy],
    enabled: activo && !!ctx.hogar,
    queryFn: () => serieHogar(supabase, hoy),
  });
}
