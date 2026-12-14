// Deudas: intereses, proyección de pago y estrategias para salir de deudas.
// Todo en centavos enteros; los intereses de cada mes se redondean al peso.
import { sumar, type Centavos } from "./dinero";

const MAX_MESES = 600; // 50 años: más allá se considera que no se termina de pagar

/** Tasa mensual equivalente a una tasa efectiva anual (E.A.) en porcentaje. */
export function tasaMensual(tasaEA: number): number {
  if (!(tasaEA >= 0)) throw new Error("La tasa debe ser cero o positiva");
  return Math.pow(1 + tasaEA / 100, 1 / 12) - 1;
}

/** Intereses de un mes sobre un saldo, redondeados al peso (en COP no se usan centavos). */
export function interesDelMes(saldo: Centavos, tasaEA: number): Centavos {
  return Math.round((saldo * tasaMensual(tasaEA)) / 100) * 100;
}

/** Suma n meses a una fecha ISO conservando el día (o el último del mes). */
export function sumarMeses(iso: string, n: number, dia?: number | null): string {
  const [a, m, d] = iso.split("-").map(Number);
  const objetivo = dia ?? d;
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(objetivo, ultimo))).toISOString().slice(0, 10);
}

/** Próxima fecha de pago (hoy incluido) según el día de pago del mes. */
export function proximoPago(hoy: string, dia: number): string {
  const este = sumarMeses(hoy.slice(0, 8) + "01", 0, dia);
  return este >= hoy ? este : sumarMeses(hoy.slice(0, 8) + "01", 1, dia);
}

export interface FilaCronograma { mes: number; cuota: Centavos; interes: Centavos; capital: Centavos; saldo: Centavos }

export interface Proyeccion {
  /** Meses que faltan para pagarla; null si la cuota no alcanza a cubrir intereses. */
  meses: number | null;
  interesesFuturos: Centavos | null;
  fechaFin: string | null;
  cronograma: FilaCronograma[];
}

/** Proyecta cómo baja una deuda pagando la misma cuota cada mes. */
export function proyectarDeuda(saldo: Centavos, tasaEA: number, cuota: Centavos, desde?: string): Proyeccion {
  if (saldo <= 0) return { meses: 0, interesesFuturos: 0, fechaFin: desde ?? null, cronograma: [] };
  if (cuota <= interesDelMes(saldo, tasaEA)) return { meses: null, interesesFuturos: null, fechaFin: null, cronograma: [] };
  const cronograma: FilaCronograma[] = [];
  let s = saldo;
  let intereses = 0;
  while (s > 0 && cronograma.length < MAX_MESES) {
    const interes = interesDelMes(s, tasaEA);
    const pago = Math.min(cuota, s + interes);
    s = s + interes - pago;
    intereses += interes;
    cronograma.push({ mes: cronograma.length + 1, cuota: pago, interes, capital: pago - interes, saldo: s });
  }
  if (s > 0) return { meses: null, interesesFuturos: null, fechaFin: null, cronograma: [] };
  const meses = cronograma.length;
  return { meses, interesesFuturos: intereses, fechaFin: desde ? sumarMeses(desde, meses) : null, cronograma };
}

export interface DeudaPlan { id: string; nombre: string; saldo: Centavos; tasaEA: number; cuota: Centavos }

export type Estrategia = "minimo" | "avalancha" | "bola_de_nieve";

export interface PlanDeudas {
  estrategia: Estrategia;
  /** null si con ese dinero no se terminan de pagar. */
  meses: number | null;
  intereses: Centavos | null;
  /** Mes en que queda pagada cada deuda, en el orden en que se terminan. */
  orden: { id: string; nombre: string; mes: number }[];
}

/**
 * Simula pagar varias deudas a la vez. Cada mes se paga la cuota de todas;
 * con "avalancha" el dinero extra (y las cuotas que se liberan al terminar
 * una deuda) va a la de mayor tasa; con "bola de nieve", a la de menor saldo.
 * "minimo" paga solo las cuotas, sin extra ni reasignar.
 */
export function planDePago(deudas: DeudaPlan[], extraMensual: Centavos, estrategia: Estrategia): PlanDeudas {
  const vivas = deudas.filter((d) => d.saldo > 0).map((d) => ({ ...d }));
  const presupuesto = sumar(vivas.map((d) => d.cuota)) + (estrategia === "minimo" ? 0 : Math.max(0, extraMensual));
  const orden: PlanDeudas["orden"] = [];
  let intereses = 0;
  let mes = 0;
  while (vivas.some((d) => d.saldo > 0)) {
    mes++;
    if (mes > MAX_MESES) return { estrategia, meses: null, intereses: null, orden };
    for (const d of vivas) if (d.saldo > 0) { const i = interesDelMes(d.saldo, d.tasaEA); d.saldo += i; intereses += i; }
    let disponible = presupuesto;
    // Primero las cuotas de cada una
    for (const d of vivas) {
      if (d.saldo <= 0) continue;
      const pago = Math.min(d.cuota, d.saldo, disponible);
      d.saldo -= pago; disponible -= pago;
    }
    // Luego el sobrante a la deuda objetivo, en orden de prioridad
    if (estrategia !== "minimo") {
      const prioridad = vivas.filter((d) => d.saldo > 0).sort((a, b) =>
        estrategia === "avalancha" ? b.tasaEA - a.tasaEA || a.saldo - b.saldo : a.saldo - b.saldo || b.tasaEA - a.tasaEA);
      for (const d of prioridad) {
        if (disponible <= 0) break;
        const pago = Math.min(d.saldo, disponible);
        d.saldo -= pago; disponible -= pago;
      }
    }
    for (const d of vivas) if (d.saldo <= 0 && !orden.some((o) => o.id === d.id)) orden.push({ id: d.id, nombre: d.nombre, mes });
    // Si en un año no baja la deuda total, no se termina nunca
    if (mes === 12 && sumar(vivas.map((d) => d.saldo)) >= sumar(deudas.map((d) => d.saldo))) {
      return { estrategia, meses: null, intereses: null, orden };
    }
  }
  return { estrategia, meses: mes, intereses, orden };
}

/** Qué parte de los ingresos se va en cuotas (porcentaje con un decimal). */
export function cargaDeDeuda(cuotas: Centavos, ingresos: Centavos): number | null {
  if (ingresos <= 0) return null;
  return Math.round((cuotas / ingresos) * 1000) / 10;
}
