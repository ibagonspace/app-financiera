import { type Centavos, porcentaje, repartir, sumar } from "./dinero";
import { mesesRestantes } from "./metas";

export interface PersonaPlan {
  user_id: string;
  nombre: string;
  ingresoMensual: Centavos;
  /** Gastos personales de hoy (lo que sale de su bolsillo cada mes). */
  gastosHoy: Centavos;
  /** Gastos personales que seguirán después de mudarse (aparte del hogar). */
  gastosPersonalesDespues: Centavos;
  cuotasDeuda: Centavos;
  /** Dinero que ya tiene destinado a la independencia. */
  ahorroActual: Centavos;
  /** Porcentaje del ingreso que es fijo (0-100). */
  ingresoFijoPct: number;
  /** Porcentaje del costo del plan que asume (los de todos deben sumar 100). */
  aportePct: number;
}

export interface ItemPlan {
  concepto: string;
  monto: Centavos;
  esencial: boolean;
}

export interface Supuestos {
  nombre: string;
  /** Multiplicador porcentual de ingresos: -10 = ingresos 10 % menores. */
  ajusteIngresosPct: number;
  /** Multiplicador porcentual de gastos (hoy y futuros). */
  ajusteGastosPct: number;
  mesesFondoEmergencia: number;
}

export const ESCENARIOS: Record<"conservador" | "equilibrado" | "optimista", Supuestos> = {
  conservador: { nombre: "Conservador", ajusteIngresosPct: -10, ajusteGastosPct: 15, mesesFondoEmergencia: 6 },
  equilibrado: { nombre: "Equilibrado", ajusteIngresosPct: 0, ajusteGastosPct: 5, mesesFondoEmergencia: 4 },
  optimista: { nombre: "Optimista", ajusteIngresosPct: 5, ajusteGastosPct: 0, mesesFondoEmergencia: 3 },
};

export interface EntradaPlan {
  hoy: string; // aaaa-mm-dd
  fechaObjetivo?: string | null;
  personas: PersonaPlan[];
  gastosIniciales: ItemPlan[];
  gastosMensuales: ItemPlan[]; // del hogar nuevo
  supuestos: Supuestos;
}

export interface ResultadoPersona {
  user_id: string;
  nombre: string;
  capacidadAhorro: Centavos;
  aporteAsignado: Centavos; // parte del pendiente total
  aporteMensualNecesario: Centavos | null; // para llegar en la fecha objetivo
  parteGastosMensuales: Centavos;
  balanceDespues: Centavos;
}

export interface ComponentePreparacion {
  clave: string;
  nombre: string;
  puntos: number;
  maximo: number;
  explicacion: string;
}

export interface ResultadoPlan {
  supuestos: Supuestos;
  capitalInicial: Centavos;
  gastosEsencialesMensuales: Centavos;
  fondoEmergencia: Centavos;
  capitalNecesario: Centavos;
  ahorroDisponible: Centavos;
  pendiente: Centavos;
  capacidadAhorroMensual: Centavos;
  mesesEstimados: number | null; // null: con la capacidad actual no se llega
  fechaEstimada: string | null;
  mesesHastaObjetivo: number | null;
  ahorroMensualNecesario: Centavos | null;
  objetivoAlcanzable: boolean | null;
  gastosMensualesDespues: Centavos;
  ingresosMensuales: Centavos;
  balanceMensualDespues: Centavos;
  margenPct: number | null;
  personas: ResultadoPersona[];
  preparacion: {
    puntaje: number;
    estado: "listos" | "casi" | "todavia_no";
    componentes: ComponentePreparacion[];
    bloqueos: string[];
  };
}

const ajustar = (c: Centavos, pct: number) => c + porcentaje(c, pct);

function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
  f.setUTCDate(Math.min(d, ultimo));
  return f.toISOString().slice(0, 10);
}

const lineal = (x: number, cero: number, lleno: number) =>
  Math.max(0, Math.min(1, (x - cero) / (lleno - cero)));

export function simularIndependencia(e: EntradaPlan): ResultadoPlan {
  const s = e.supuestos;
  if (e.personas.length === 0) throw new Error("El plan necesita al menos una persona");
  const sumaPct = e.personas.reduce((a, p) => a + p.aportePct, 0);
  if (Math.abs(sumaPct - 100) > 0.001) throw new Error("Los porcentajes de aporte deben sumar 100");

  const capitalInicial = sumar(e.gastosIniciales.map((i) => i.monto));
  const gastosMensualesDespues = ajustar(sumar(e.gastosMensuales.map((i) => i.monto)), s.ajusteGastosPct);
  const gastosEsencialesMensuales = ajustar(
    sumar(e.gastosMensuales.filter((i) => i.esencial).map((i) => i.monto)),
    s.ajusteGastosPct,
  );
  const fondoEmergencia = Math.round(gastosEsencialesMensuales * s.mesesFondoEmergencia);
  const capitalNecesario = capitalInicial + fondoEmergencia;
  const ahorroDisponible = sumar(e.personas.map((p) => p.ahorroActual));
  const pendiente = Math.max(capitalNecesario - ahorroDisponible, 0);

  const pers = e.personas.map((p) => {
    const ingreso = ajustar(p.ingresoMensual, s.ajusteIngresosPct);
    const gastosHoy = ajustar(p.gastosHoy, s.ajusteGastosPct);
    const gastosPersonales = ajustar(p.gastosPersonalesDespues, s.ajusteGastosPct);
    return { p, ingreso, capacidad: ingreso - gastosHoy - p.cuotasDeuda, gastosPersonales };
  });
  const capacidadAhorroMensual = sumar(pers.map((x) => Math.max(x.capacidad, 0)));

  let mesesEstimados: number | null;
  if (pendiente === 0) mesesEstimados = 0;
  else if (capacidadAhorroMensual <= 0) mesesEstimados = null;
  else mesesEstimados = Math.ceil(pendiente / capacidadAhorroMensual);
  const fechaEstimada = mesesEstimados === null ? null : sumarMeses(e.hoy, mesesEstimados);

  const mesesHastaObjetivo = e.fechaObjetivo ? mesesRestantes(e.hoy, e.fechaObjetivo) : null;
  const ahorroMensualNecesario =
    mesesHastaObjetivo === null ? null : mesesHastaObjetivo === 0 ? pendiente : Math.ceil(pendiente / mesesHastaObjetivo / 100) * 100;
  const objetivoAlcanzable = ahorroMensualNecesario === null ? null : ahorroMensualNecesario <= capacidadAhorroMensual;

  const pesos = e.personas.map((p) => p.aportePct);
  const asignado = pendiente > 0 ? repartir(pendiente, pesos) : pesos.map(() => 0);
  const necesarioMes = ahorroMensualNecesario === null ? null : repartir(ahorroMensualNecesario, pesos);
  const parteGastos = repartir(gastosMensualesDespues, pesos);

  const ingresosMensuales = sumar(pers.map((x) => x.ingreso));
  const cuotas = sumar(e.personas.map((p) => p.cuotasDeuda));
  const personalesDespues = sumar(pers.map((x) => x.gastosPersonales));
  const balanceMensualDespues = ingresosMensuales - gastosMensualesDespues - personalesDespues - cuotas;
  const margenPct = ingresosMensuales > 0 ? Math.round((balanceMensualDespues / ingresosMensuales) * 1000) / 10 : null;

  const personas: ResultadoPersona[] = pers.map((x, i) => ({
    user_id: x.p.user_id,
    nombre: x.p.nombre,
    capacidadAhorro: x.capacidad,
    aporteAsignado: asignado[i],
    aporteMensualNecesario: necesarioMes ? necesarioMes[i] : null,
    parteGastosMensuales: parteGastos[i],
    balanceDespues: x.ingreso - parteGastos[i] - x.gastosPersonales - x.p.cuotasDeuda,
  }));

  // ---- Indicador de preparación ----
  const sinGastosIniciales = capitalInicial === 0;
  const capitalCubierto = sinGastosIniciales ? 0 : Math.min(ahorroDisponible / capitalInicial, 1);
  const sobranteParaFondo = Math.max(ahorroDisponible - capitalInicial, 0);
  const fondoCubierto = fondoEmergencia === 0 ? 1 : Math.min(sobranteParaFondo / fondoEmergencia, 1);
  const pctDeuda = ingresosMensuales > 0 ? (cuotas / ingresosMensuales) * 100 : 100;
  const fijo =
    ingresosMensuales > 0
      ? pers.reduce((a, x) => a + x.ingreso * (x.p.ingresoFijoPct / 100), 0) / ingresosMensuales
      : 0;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const componentes: ComponentePreparacion[] = [
    { clave: "capital", nombre: "Capital inicial reunido", maximo: 30, puntos: 30 * capitalCubierto,
      explicacion: sinGastosIniciales ? "Aún no han registrado los gastos iniciales del plan." : `Tienen ${pct(capitalCubierto)} de los gastos iniciales.` },
    { clave: "fondo", nombre: "Fondo de emergencia", maximo: 25, puntos: 25 * fondoCubierto,
      explicacion: `Después de pagar la mudanza, el ahorro cubre ${pct(fondoCubierto)} del fondo de ${s.mesesFondoEmergencia} meses.` },
    { clave: "margen", nombre: "Margen después de mudarse", maximo: 20, puntos: 20 * lineal(margenPct ?? -100, 0, 20),
      explicacion: margenPct === null ? "Sin ingresos registrados." : `Les quedaría ${String(margenPct).replace(".", ",")} % de los ingresos cada mes (ideal: 20 % o más).` },
    { clave: "deuda", nombre: "Deudas", maximo: 10, puntos: 10 * (1 - lineal(pctDeuda, 10, 40)),
      explicacion: `Las cuotas de deudas son ${Math.round(pctDeuda)} % de los ingresos (ideal: 10 % o menos).` },
    { clave: "estabilidad", nombre: "Estabilidad de ingresos", maximo: 15, puntos: 15 * fijo,
      explicacion: `${pct(fijo)} de los ingresos son fijos.` },
  ].map((c) => ({ ...c, puntos: Math.round(c.puntos * 10) / 10 }));
  const puntaje = Math.round(componentes.reduce((a, c) => a + c.puntos, 0));

  const bloqueos: string[] = [];
  if (sinGastosIniciales) bloqueos.push("Falta registrar los gastos iniciales (depósito, mudanza, muebles…).");
  else if (capitalCubierto < 1) bloqueos.push("Todavía no tienen el dinero de los gastos iniciales.");
  if (fondoCubierto < 1) bloqueos.push("El fondo de emergencia no está completo.");
  if (balanceMensualDespues < 0) bloqueos.push("Después de mudarse gastarían más de lo que ganan.");
  const estado = bloqueos.length === 0 && puntaje >= 80 ? "listos" : puntaje >= 60 ? "casi" : "todavia_no";

  return {
    supuestos: s, capitalInicial, gastosEsencialesMensuales, fondoEmergencia, capitalNecesario,
    ahorroDisponible, pendiente, capacidadAhorroMensual, mesesEstimados, fechaEstimada,
    mesesHastaObjetivo, ahorroMensualNecesario, objetivoAlcanzable, gastosMensualesDespues,
    ingresosMensuales, balanceMensualDespues, margenPct, personas,
    preparacion: { puntaje, estado, componentes, bloqueos },
  };
}
