// Datos del plan de independencia (los mismos para la web y la app iOS).
import type { ItemPlan, PersonaPlan } from "../finanzas";
import { deudas, movimientos } from "./consultas";
import { rangoMes } from "./fechas";
import type { Cliente, Contexto } from "./tipos";

type Item = ItemPlan & { tipo: "inicial" | "mensual" };
type DatosPersona = Omit<PersonaPlan, "ahorroActual" | "nombre"> & { ahorroExtra: number };

export interface DatosSimulador {
  hoy: string;
  fechaObjetivo: string | null;
  mesesFondo: number;
  items: Item[];
  personas: (DatosPersona & { nombre: string; ahorroEnMeta: number; ingresoReal: number | null })[];
  yo: string;
}

// Plantilla tomada de la hoja de cálculo de Samuel y Laura (gastos vitales, dic 2026).
export const PLANTILLA_MENSUAL = [
  { concepto: "Arriendo", monto: 1_300_000, esencial: true },
  { concepto: "Mercado", monto: 800_000, esencial: true },
  { concepto: "Comida Connor", monto: 425_000, esencial: true },
  { concepto: "Agua", monto: 150_000, esencial: true },
  { concepto: "Luz", monto: 120_000, esencial: true },
  { concepto: "Gas", monto: 80_000, esencial: true },
  { concepto: "Weed", monto: 150_000, esencial: false },
  { concepto: "Internet", monto: 125_000, esencial: true },
  { concepto: "Transporte", monto: 0, esencial: true },
  { concepto: "Telefonía", monto: 0, esencial: true },
  { concepto: "Salud", monto: 0, esencial: true },
  { concepto: "Limpieza", monto: 0, esencial: true },
  { concepto: "Entretenimiento", monto: 0, esencial: false },
  { concepto: "Imprevistos", monto: 0, esencial: false },
];
export const PLANTILLA_INICIAL = [
  "Depósito de vivienda", "Primer mes de arriendo", "Mudanza", "Muebles", "Electrodomésticos",
  "Utensilios", "Instalación de servicios", "Compras iniciales",
];

function mesAtras(iso: string, n: number) {
  const [a, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 10);
}

/** Carga el plan guardado (o la plantilla) con lo que cada uno puede ver. null si no hay hogar. */
export async function datosPlan(sb: Cliente, ctx: Contexto, hoy: string): Promise<{ datos: DatosSimulador; tienePlan: boolean; tieneMeta: boolean } | null> {
  if (!ctx.hogar) return null;
  // Mi ingreso promedio real de los 3 meses anteriores (solo veo el mío).
  const desde = mesAtras(hoy, 3);
  const hasta = rangoMes(mesAtras(hoy, 1)).hasta;
  const [{ data: plan }, { data: metaIndep }, misIngresos, misDeudas] = await Promise.all([
    sb.from("independence_plans").select("*").eq("household_id", ctx.hogar.id).single(),
    sb.from("goals").select("id").eq("household_id", ctx.hogar.id).eq("es_independencia", true).eq("archivada", false).limit(1).maybeSingle(),
    movimientos(sb, ctx, { espacio: "personal", tipo: "ingreso", desde, hasta }),
    deudas(sb, ctx, "personal"),
  ]);
  const goalId: string | null = plan?.goal_id ?? metaIndep?.id ?? null;
  const [{ data: items }, { data: aportes }] = await Promise.all([
    plan ? sb.from("plan_items").select("*").eq("plan_id", plan.id).order("orden") : Promise.resolve({ data: [] as never[] }),
    goalId ? sb.from("v_aportes_meta").select("user_id, aportado").eq("goal_id", goalId) : Promise.resolve({ data: [] as never[] }),
  ]);
  const promedio = misIngresos.length ? Math.round(misIngresos.reduce((a, m) => a + m.monto, 0) / 3) : null;
  // Cuotas de mis deudas personales (las del otro son privadas).
  const misCuotas = misDeudas.filter((d) => d.saldo_pendiente > 0).reduce((a, d) => a + d.cuota_mensual, 0);

  const guardadas = (plan?.supuestos?.personas ?? {}) as Record<string, Partial<DatosSimulador["personas"][number]>>;
  const pesosDefecto = ctx.miembros.map((m) => m.porcentaje_aporte);
  const filas = (items ?? []) as { tipo: "inicial" | "mensual"; concepto: string; monto: number; esencial: boolean }[];
  const datos: DatosSimulador = {
    hoy,
    yo: ctx.userId,
    fechaObjetivo: plan?.fecha_objetivo ?? null,
    mesesFondo: Number(plan?.meses_fondo_emergencia ?? 4),
    items: filas.length
      ? filas.map((i) => ({ tipo: i.tipo, concepto: i.concepto, monto: i.monto, esencial: i.esencial }))
      : [
          ...PLANTILLA_INICIAL.map((c) => ({ tipo: "inicial" as const, concepto: c, monto: 0, esencial: true })),
          ...PLANTILLA_MENSUAL.map((x) => ({ tipo: "mensual" as const, concepto: x.concepto, monto: x.monto * 100, esencial: x.esencial })),
        ],
    personas: ctx.miembros.map((m, i) => {
      const g = guardadas[m.user_id] ?? {};
      return {
        user_id: m.user_id,
        nombre: m.nombre,
        ingresoMensual: g.ingresoMensual ?? 0,
        gastosHoy: g.gastosHoy ?? 0,
        gastosPersonalesDespues: g.gastosPersonalesDespues ?? 0,
        cuotasDeuda: g.cuotasDeuda ?? (m.user_id === ctx.userId ? misCuotas : 0),
        ahorroExtra: g.ahorroExtra ?? 0,
        ingresoFijoPct: g.ingresoFijoPct ?? 100,
        aportePct: g.aportePct ?? pesosDefecto[i] ?? 50,
        ahorroEnMeta: ((aportes ?? []) as { user_id: string; aportado: number }[]).find((a) => a.user_id === m.user_id)?.aportado ?? 0,
        ingresoReal: m.user_id === ctx.userId ? promedio : null,
      };
    }),
  };
  return { datos, tienePlan: filas.length > 0, tieneMeta: !!goalId };
}
