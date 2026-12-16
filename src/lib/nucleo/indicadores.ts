// Indicadores financieros (KPI) calculados igual en la web y en la app iOS.
// Funciones puras: reciben las filas ya leídas y devuelven los números.
import {
  capacidadDeAhorro, flujoDeCaja, montoMensual, ocurrencias, proximoPago, sumar, tasaDeAhorro, type Frecuencia,
} from "../finanzas";
import { mesAnterior, mesSiguiente, nombreMes, rangoMes, sumarDias } from "./fechas";
import type {
  Contexto, FilaCategoria, FilaCuenta, FilaDeuda, FilaMovimiento, FilaRegla, FilaReparto,
} from "./tipos";

/** Cuentas que no son plata propia de uso diario. */
export const NO_DISPONIBLE = ["meta", "ahorro", "tarjeta"];

export interface EntradaInicio {
  hoy: string;
  ctx: Contexto;
  cuentas: FilaCuenta[];
  /** Movimientos del espacio activo desde hace 5 meses hasta fin de este mes. */
  movimientos: FilaMovimiento[];
  categorias: FilaCategoria[];
  reglas: FilaRegla[];
  deudas: FilaDeuda[];
  /** Solo en compartido: repartos de los gastos del mes. */
  repartosMes: FilaReparto[];
  /** Solo en personal: mis traspasos a lo compartido este mes. */
  misAportesMes: FilaMovimiento[];
}

export interface PagoProximo { fecha: string; descripcion: string; monto: number }
export interface AportePersona { user_id: string; nombre: string; pagado: number; corresponde: number; traspasos: number }

export interface ResumenInicio {
  disponible: number;
  ahorros: number;
  ingresos: number;
  gastos: number;
  balance: number;
  tasa: number | null;
  totalDeuda: number;
  cuotasDeuda: number;
  aportadoAlHogar: number;
  serie: { mes: string; ingresos: number; gastos: number }[];
  distribucion: { nombre: string; valor: number }[];
  proximos: PagoProximo[];
  aportes: AportePersona[];
}

/** Rango de fechas que necesita el inicio (6 meses de serie). */
export function rangoInicio(hoy: string) {
  const { desde, hasta } = rangoMes(hoy);
  return { desde, hasta, inicioSerie: mesAnterior(hoy, 5) };
}

export function resumenInicio(e: EntradaInicio): ResumenInicio {
  const { hoy, ctx } = e;
  const compartido = ctx.espacio === "compartido";
  const { desde, hasta } = rangoMes(hoy);

  const deudasVivas = e.deudas.filter((d) => d.saldo_pendiente > 0);
  const totalDeuda = sumar(deudasVivas.map((d) => d.saldo_pendiente));
  const cuotasDeuda = sumar(deudasVivas.map((d) => d.cuota_mensual));

  const activas = e.cuentas.filter((c) => !c.archivada);
  const disponible = sumar(activas.filter((c) => !NO_DISPONIBLE.includes(c.tipo)).map((c) => c.saldo));
  const ahorros = sumar(activas.filter((c) => ["meta", "ahorro"].includes(c.tipo)).map((c) => c.saldo));

  const delMes = e.movimientos.filter((m) => m.fecha >= desde && m.fecha <= hasta);
  const ingresos = sumar(delMes.filter((m) => m.tipo === "ingreso").map((m) => m.monto));
  // Egresos = lo que salió de las cuentas: gastos fuera de tarjeta + pagos a
  // tarjetas y deudas (las compras con tarjeta cuentan cuando se paga la tarjeta).
  const gastos = salidasDelMes(e.movimientos, e.cuentas, desde, hasta);
  const balance = capacidadDeAhorro(ingresos, gastos);
  const tasa = tasaDeAhorro(ingresos, balance);

  const serie = Array.from({ length: 6 }, (_, i) => {
    const r = rangoMes(mesAnterior(hoy, 5 - i));
    const del = e.movimientos.filter((m) => m.fecha >= r.desde && m.fecha <= r.hasta);
    return {
      mes: nombreMes(r.desde),
      ingresos: sumar(del.filter((m) => m.tipo === "ingreso").map((m) => m.monto)),
      gastos: salidasDelMes(del, e.cuentas, r.desde, r.hasta),
    };
  });

  const nombreCat = new Map(e.categorias.map((c) => [c.id, c.nombre]));
  const porCat = new Map<string, number>();
  for (const m of delMes.filter((x) => x.tipo === "gasto")) {
    const n = m.category_id ? nombreCat.get(m.category_id) ?? "Sin categoría" : "Sin categoría";
    porCat.set(n, (porCat.get(n) ?? 0) + m.monto);
  }
  const distribucion = [...porCat.entries()].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);

  const proximos = proximosPagos(hoy, e.reglas, deudasVivas);

  // Aportes de cada persona (solo en compartido) y aportes míos (en personal)
  let aportes: AportePersona[] = [];
  if (compartido) {
    const gastosMes = delMes.filter((m) => m.tipo === "gasto");
    const idsGastos = new Set(gastosMes.map((m) => m.id));
    const reps = e.repartosMes.filter((r) => idsGastos.has(r.transaction_id));
    const idsCompartidas = new Set(activas.map((c) => c.account_id));
    aportes = ctx.miembros.map((p) => ({
      user_id: p.user_id,
      nombre: p.nombre,
      pagado: sumar(gastosMes.filter((m) => m.pagado_por === p.user_id).map((m) => m.monto)),
      corresponde: sumar(reps.filter((r) => r.user_id === p.user_id).map((r) => r.monto)),
      traspasos: sumar(delMes.filter((m) => m.tipo === "traspaso" && m.pagado_por === p.user_id && m.to_account_id
        && idsCompartidas.has(m.to_account_id) && !idsCompartidas.has(m.account_id)).map((m) => m.monto)),
    }));
  }
  const aportadoAlHogar = compartido ? 0 : sumar(e.misAportesMes.map((m) => m.monto));

  return { disponible, ahorros, ingresos, gastos, balance, tasa, totalDeuda, cuotasDeuda, aportadoAlHogar, serie, distribucion, proximos, aportes };
}

/**
 * Pagos recurrentes: el próximo pago de cada recurrente de gasto activa (sin
 * importar si cae dentro de 30 días o más) y la próxima cuota de cada deuda,
 * ordenados por fecha. Lo de hoy ya se registró solo, así que se cuenta desde mañana.
 */
export function proximosPagos(hoy: string, reglas: FilaRegla[], deudasVivas: FilaDeuda[], max = 20): PagoProximo[] {
  const manana = sumarDias(hoy, 1);
  const limite = sumarDias(hoy, 400);
  return reglas
    .filter((r) => r.tipo === "gasto")
    .flatMap((r) => ocurrencias(r.fecha_inicio, r.frecuencia as Frecuencia, manana, limite, r.fecha_fin)
      .slice(0, 1)
      .map((f) => ({ fecha: f, descripcion: r.descripcion, monto: r.monto })))
    .concat(deudasVivas.filter((d) => d.dia_pago && d.cuota_mensual > 0).map((d) => ({
      fecha: proximoPago(manana, d.dia_pago!), descripcion: `Cuota ${d.nombre}`, monto: Math.min(d.cuota_mensual, d.saldo_pendiente),
    })))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .slice(0, max);
}

/** Cuentas de uso diario para el flujo de caja: plata real, sin metas ni tarjetas. */
export function cuentasDiarias(cuentas: FilaCuenta[]) {
  return cuentas.filter((c) => !c.archivada && !["meta", "tarjeta"].includes(c.tipo));
}

export interface ResumenDinero {
  flujo: ReturnType<typeof flujoDeCaja>;
  proyeccion: { mes: string; ingresos: number; gastos: number; saldo: number }[];
  fijosMes: number;
  gastosMes: number;
  pendientesMes: number;
  ahorroMetas: number;
  disponible: number;
}

/** Mi dinero / Dinero compartido: flujo de caja del mes y proyección de 3 meses. */
export function resumenDinero(e: {
  hoy: string;
  cuentas: FilaCuenta[];
  reglas: FilaRegla[];
  movimientosMes: FilaMovimiento[];
  iniciales: { id: string; saldo_inicial: number }[];
  tocan: FilaMovimiento[];
}): ResumenDinero {
  const { hoy, reglas } = e;
  const mes = rangoMes(hoy);
  const activas = e.cuentas.filter((c) => !c.archivada);
  const flujo = flujoDeCaja(e.iniciales, e.tocan, mes.desde, mes.hasta);
  let saldo = flujo.saldoFinal;
  const proyeccion = [1, 2, 3].map((n) => {
    const r = rangoMes(mesSiguiente(hoy, n));
    let ingresos = 0, gastos = 0;
    for (const g of reglas) {
      const veces = ocurrencias(g.fecha_inicio, g.frecuencia as Frecuencia, r.desde, r.hasta, g.fecha_fin).length;
      if (g.tipo === "ingreso") ingresos += veces * g.monto; else gastos += veces * g.monto;
    }
    saldo += ingresos - gastos;
    return { mes: nombreMes(r.desde), ingresos, gastos, saldo };
  });
  const fijosMes = sumar(reglas.filter((g) => g.tipo === "gasto").map((g) => montoMensual(g.monto, g.frecuencia as Frecuencia)));
  const gastosMes = sumar(e.movimientosMes.filter((m) => m.tipo === "gasto").map((m) => m.monto));
  const pendientesMes = sumar(
    reglas.filter((g) => g.tipo === "gasto").flatMap((g) =>
      ocurrencias(g.fecha_inicio, g.frecuencia as Frecuencia, hoy > mes.desde ? hoy : mes.desde, mes.hasta, g.fecha_fin)
        .filter((f) => f > hoy).map(() => g.monto)),
  );
  const ahorroMetas = sumar(activas.filter((c) => c.tipo === "meta").map((c) => c.saldo));
  return { flujo, proyeccion, fijosMes, gastosMes, pendientesMes, ahorroMetas, disponible: flujo.saldoFinal - pendientesMes };
}

export interface PersonaPresupuesto {
  user_id: string;
  nombre: string;
  esYo: boolean;
  comparte: boolean;
  disponible: number | null;
  ingresos: number | null;
  gastos: number | null;
  balance: number | null;
}

export interface PresupuestoHogar {
  /** Disponible de cada uno (que comparte) + fondo común. */
  disponibleTotal: number;
  fondoComun: number;
  ingresosTotal: number;
  gastosTotal: number;
  balanceTotal: number;
  /** % de los ingresos del mes ya gastado (null sin ingresos). */
  usado: number | null;
  personas: PersonaPresupuesto[];
  /** ¿Falta alguien por compartir? */
  incompleto: boolean;
  yoComparto: boolean;
  /** Qué parte del total pone cada uno (y el fondo común), en %. Sin montos. */
  partes: { nombre: string; pct: number | null }[];
}

/**
 * Presupuesto total del hogar: suma lo personal de ambos (solo lo que cada uno
 * comparte) y lo del espacio compartido. Los traspasos no son ingreso ni gasto,
 * así que pasar plata al fondo común no se cuenta dos veces.
 */
export function presupuestoHogar(
  personas: { user_id: string; nombre: string; comparte_saldo: boolean; comparte_resumen: boolean; disponible: number | null; ingresos: number | null; gastos: number | null }[],
  compartido: { disponible: number; ingresos: number; gastos: number },
  yo: string,
): PresupuestoHogar {
  const lista: PersonaPresupuesto[] = personas.map((p) => ({
    user_id: p.user_id, nombre: p.nombre, esYo: p.user_id === yo,
    comparte: p.comparte_saldo && p.comparte_resumen,
    disponible: p.disponible, ingresos: p.ingresos, gastos: p.gastos,
    balance: p.ingresos === null || p.gastos === null ? null : p.ingresos - p.gastos,
  }));
  const disponibleTotal = compartido.disponible + sumar(lista.map((p) => p.disponible ?? 0));
  const ingresosTotal = compartido.ingresos + sumar(lista.map((p) => p.ingresos ?? 0));
  const gastosTotal = compartido.gastos + sumar(lista.map((p) => p.gastos ?? 0));
  const yoP = personas.find((p) => p.user_id === yo);
  // Lo que veo de mí siempre llega; "yoComparto" es si mi pareja también lo ve.
  const yoComparto = !!yoP && yoP.comparte_saldo && yoP.comparte_resumen;
  const positivos = sumar([compartido.disponible, ...lista.map((p) => p.disponible ?? 0)].map((v) => Math.max(v, 0)));
  const pct = (v: number | null) => (v === null ? null : positivos > 0 ? Math.round((Math.max(v, 0) / positivos) * 1000) / 10 : 0);
  const partes = [
    ...lista.map((p) => ({ nombre: p.esYo ? `${p.nombre} (tú)` : p.nombre, pct: pct(p.disponible) })),
    { nombre: "Fondo común", pct: pct(compartido.disponible) },
  ];
  return {
    partes,
    disponibleTotal,
    fondoComun: compartido.disponible,
    ingresosTotal, gastosTotal,
    balanceTotal: ingresosTotal - gastosTotal,
    usado: ingresosTotal > 0 ? Math.round((gastosTotal / ingresosTotal) * 1000) / 10 : null,
    personas: lista,
    incompleto: lista.some((p) => !p.esYo && (p.disponible === null || p.ingresos === null)) || lista.length < 2,
    yoComparto,
  };
}

/**
 * Lo que salió de verdad de las cuentas en un rango: gastos pagados desde
 * cuentas que no son tarjeta + pagos a tarjetas de crédito. Igual que la
 * columna "gastos" de resumen_hogar (migración 9).
 */
export function salidasDelMes(movs: FilaMovimiento[], ctas: FilaCuenta[], desde: string, hasta: string): number {
  const tipo = new Map(ctas.map((c) => [c.account_id, c.tipo]));
  return sumar(movs.filter((m) => m.fecha >= desde && m.fecha <= hasta && tipo.get(m.account_id) !== "tarjeta"
    && (m.tipo === "gasto" || (m.tipo === "traspaso" && !!m.to_account_id && tipo.get(m.to_account_id) === "tarjeta")))
    .map((m) => m.monto));
}

/** Suma mes a mes dos series de ingresos y gastos (mismos meses, mismo orden). */
export function sumarSeries(
  a: { mes: string; ingresos: number; gastos: number }[],
  b: { mes: string; ingresos: number; gastos: number }[] | null | undefined,
) {
  if (!b) return a;
  return a.map((x, i) => ({ mes: x.mes, ingresos: x.ingresos + (b[i]?.ingresos ?? 0), gastos: x.gastos + (b[i]?.gastos ?? 0) }));
}
