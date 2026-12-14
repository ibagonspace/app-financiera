import { type Centavos, sumar } from "./dinero";

export type TipoMovimiento = "ingreso" | "gasto" | "traspaso";

export interface Movimiento {
  tipo: TipoMovimiento;
  monto: Centavos;
  fecha: string; // aaaa-mm-dd
  account_id: string;
  to_account_id?: string | null;
}

export interface ResumenPeriodo {
  saldoInicial: Centavos;
  ingresos: Centavos;
  gastos: Centavos;
  traspasosEntrada: Centavos;
  traspasosSalida: Centavos;
  flujoNeto: Centavos; // ingresos - gastos (los traspasos no cuentan)
  saldoFinal: Centavos;
}

/**
 * Flujo de caja de un conjunto de cuentas en un periodo [desde, hasta].
 * Los traspasos entre dos cuentas del conjunto se anulan; los que entran o
 * salen del conjunto mueven saldo pero no son ingreso ni gasto.
 */
export function flujoDeCaja(
  cuentas: { id: string; saldo_inicial: Centavos }[],
  movimientos: Movimiento[],
  desde: string,
  hasta: string,
): ResumenPeriodo {
  const ids = new Set(cuentas.map((c) => c.id));
  const efecto = (m: Movimiento): Centavos => {
    let e = 0;
    if (m.tipo === "ingreso" && ids.has(m.account_id)) e += m.monto;
    if (m.tipo === "gasto" && ids.has(m.account_id)) e -= m.monto;
    if (m.tipo === "traspaso") {
      if (ids.has(m.account_id)) e -= m.monto;
      if (m.to_account_id && ids.has(m.to_account_id)) e += m.monto;
    }
    return e;
  };
  const antes = movimientos.filter((m) => m.fecha < desde);
  const dentro = movimientos.filter((m) => m.fecha >= desde && m.fecha <= hasta);
  const saldoInicial = sumar(cuentas.map((c) => c.saldo_inicial)) + sumar(antes.map(efecto));

  const ingresos = sumar(dentro.filter((m) => m.tipo === "ingreso" && ids.has(m.account_id)).map((m) => m.monto));
  const gastos = sumar(dentro.filter((m) => m.tipo === "gasto" && ids.has(m.account_id)).map((m) => m.monto));
  const tr = dentro.filter((m) => m.tipo === "traspaso");
  const traspasosEntrada = sumar(tr.filter((m) => m.to_account_id && ids.has(m.to_account_id) && !ids.has(m.account_id)).map((m) => m.monto));
  const traspasosSalida = sumar(tr.filter((m) => ids.has(m.account_id) && !(m.to_account_id && ids.has(m.to_account_id))).map((m) => m.monto));
  const flujoNeto = ingresos - gastos;
  const saldoFinal = saldoInicial + flujoNeto + traspasosEntrada - traspasosSalida;
  return { saldoInicial, ingresos, gastos, traspasosEntrada, traspasosSalida, flujoNeto, saldoFinal };
}

/** Capacidad de ahorro mensual: ingresos - gastos - cuotas de deudas. */
export function capacidadDeAhorro(ingresos: Centavos, gastos: Centavos, cuotasDeuda: Centavos = 0): Centavos {
  return ingresos - gastos - cuotasDeuda;
}

/** Tasa de ahorro en % (con 1 decimal); null si no hay ingresos. */
export function tasaDeAhorro(ingresos: Centavos, ahorro: Centavos): number | null {
  if (ingresos <= 0) return null;
  return Math.round((ahorro / ingresos) * 1000) / 10;
}
