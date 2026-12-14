import { describe, expect, it } from "vitest";
import {
  aCentavos, formatear, repartir, flujoDeCaja, capacidadDeAhorro, tasaDeAhorro,
  mesesRestantes, progresoMeta, simularIndependencia, ESCENARIOS, type EntradaPlan,
} from "@/lib/finanzas";

const M = (pesos: number) => pesos * 100; // pesos -> centavos

describe("dinero", () => {
  it("lee montos escritos en formato colombiano", () => {
    expect(aCentavos("1.300.000")).toBe(M(1_300_000));
    expect(aCentavos("$ 786.250")).toBe(M(786_250));
    expect(aCentavos("1300000,5")).toBe(130_000_050);
    expect(() => aCentavos("1,2,3")).toThrow();
    expect(() => aCentavos("abc")).toThrow();
  });
  it("formatea en COP", () => {
    expect(formatear(M(3_150_000)).replace(/\s/g, " ")).toMatch(/3\.150\.000/);
  });
  it("reparte sin perder centavos", () => {
    expect(repartir(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(repartir(M(3_150_000), [50, 50])).toEqual([M(1_575_000), M(1_575_000)]);
    const r = repartir(1_000_001, [60, 40]);
    expect(r[0] + r[1]).toBe(1_000_001);
  });
  it("la suma de la hoja de cálculo cuadra", () => {
    const vitales = [1_300_000, 800_000, 425_000, 150_000, 120_000, 80_000, 150_000, 125_000].map(M);
    const total = vitales.reduce((a, b) => a + b, 0);
    expect(total).toBe(M(3_150_000));
    const quincena = repartir(total, [50, 50]);   // Q1 y Q2
    const persona = repartir(quincena[0], [50, 50]); // Samuel y Laura
    expect(persona).toEqual([M(787_500), M(787_500)]);
  });
});

describe("flujo de caja", () => {
  const cuentas = [{ id: "a", saldo_inicial: M(100_000) }, { id: "b", saldo_inicial: 0 }];
  const movs = [
    { tipo: "ingreso" as const, monto: M(2_000_000), fecha: "2026-11-30", account_id: "a" },
    { tipo: "ingreso" as const, monto: M(3_000_000), fecha: "2026-12-01", account_id: "a" },
    { tipo: "gasto" as const, monto: M(500_000), fecha: "2026-12-05", account_id: "a" },
    { tipo: "traspaso" as const, monto: M(1_000_000), fecha: "2026-12-06", account_id: "a", to_account_id: "b" },
    { tipo: "traspaso" as const, monto: M(200_000), fecha: "2026-12-07", account_id: "a", to_account_id: "meta" },
  ];
  it("saldo final = inicial + ingresos - gastos, sin contar traspasos internos", () => {
    const r = flujoDeCaja(cuentas, movs, "2026-12-01", "2026-12-31");
    expect(r.saldoInicial).toBe(M(2_100_000));
    expect(r.ingresos).toBe(M(3_000_000));
    expect(r.gastos).toBe(M(500_000));
    expect(r.traspasosEntrada).toBe(0);
    expect(r.traspasosSalida).toBe(M(200_000));
    expect(r.flujoNeto).toBe(M(2_500_000));
    expect(r.saldoFinal).toBe(M(2_100_000 + 2_500_000 - 200_000));
  });
  it("capacidad y tasa de ahorro", () => {
    expect(capacidadDeAhorro(M(3_000_000), M(2_000_000), M(300_000))).toBe(M(700_000));
    expect(tasaDeAhorro(M(3_000_000), M(700_000))).toBe(23.3);
    expect(tasaDeAhorro(0, 0)).toBeNull();
  });
});

describe("metas", () => {
  it("meses restantes", () => {
    expect(mesesRestantes("2026-12-14", "2027-12-14")).toBe(12);
    expect(mesesRestantes("2026-12-14", "2027-12-13")).toBe(11);
    expect(mesesRestantes("2026-12-14", "2026-12-20")).toBe(1);
    expect(mesesRestantes("2026-12-14", "2026-12-01")).toBe(0);
  });
  it("aporte mensual repartido 60/40", () => {
    const p = progresoMeta(M(10_000_000), M(1_000_000), "2026-12-14", "2027-12-14", [
      { user_id: "s", porcentaje: 60 }, { user_id: "l", porcentaje: 40 },
    ]);
    expect(p.pendiente).toBe(M(9_000_000));
    expect(p.porcentaje).toBe(10);
    expect(p.aporteMensual).toBe(M(750_000));
    expect(p.aportePorPersona).toEqual([{ user_id: "s", mensual: M(450_000) }, { user_id: "l", mensual: M(300_000) }]);
  });
});

describe("simulador de independencia", () => {
  const base = (): EntradaPlan => ({
    hoy: "2026-12-14",
    fechaObjetivo: "2027-12-14",
    supuestos: { nombre: "Prueba", ajusteIngresosPct: 0, ajusteGastosPct: 0, mesesFondoEmergencia: 4 },
    personas: [
      { user_id: "s", nombre: "Samuel", ingresoMensual: M(3_000_000), gastosHoy: M(2_000_000), gastosPersonalesDespues: M(300_000),
        cuotasDeuda: 0, ahorroActual: M(2_000_000), ingresoFijoPct: 100, aportePct: 50 },
      { user_id: "l", nombre: "Laura", ingresoMensual: M(3_000_000), gastosHoy: M(2_000_000), gastosPersonalesDespues: M(300_000),
        cuotasDeuda: 0, ahorroActual: M(1_000_000), ingresoFijoPct: 100, aportePct: 50 },
    ],
    gastosIniciales: [
      { concepto: "Depósito", monto: M(1_300_000), esencial: true },
      { concepto: "Muebles", monto: M(3_700_000), esencial: false },
    ],
    gastosMensuales: [
      { concepto: "Arriendo", monto: M(1_300_000), esencial: true },
      { concepto: "Mercado", monto: M(800_000), esencial: true },
      { concepto: "Servicios", monto: M(475_000), esencial: true },
      { concepto: "Weed", monto: M(150_000), esencial: false },
      { concepto: "Comida Connor", monto: M(425_000), esencial: true },
    ],
  });

  it("calcula capital, pendiente y tiempo", () => {
    const r = simularIndependencia(base());
    expect(r.capitalInicial).toBe(M(5_000_000));
    expect(r.gastosEsencialesMensuales).toBe(M(3_000_000));
    expect(r.fondoEmergencia).toBe(M(12_000_000));
    expect(r.capitalNecesario).toBe(M(17_000_000));
    expect(r.ahorroDisponible).toBe(M(3_000_000));
    expect(r.pendiente).toBe(M(14_000_000));
    expect(r.capacidadAhorroMensual).toBe(M(2_000_000));
    expect(r.mesesEstimados).toBe(7);
    expect(r.fechaEstimada).toBe("2027-07-14");
    expect(r.ahorroMensualNecesario).toBe(M(1_166_667)); // redondeado al peso hacia arriba
    expect(r.objetivoAlcanzable).toBe(true);
    expect(r.gastosMensualesDespues).toBe(M(3_150_000));
    expect(r.balanceMensualDespues).toBe(M(6_000_000 - 3_150_000 - 600_000));
    expect(r.personas[0].parteGastosMensuales).toBe(M(1_575_000));
    expect(r.personas[0].aporteAsignado + r.personas[1].aporteAsignado).toBe(r.pendiente);
  });

  it("no dice 'listos' solo porque tengan la plata de la mudanza", () => {
    const e = base();
    e.personas[0].ahorroActual = M(5_000_000);
    e.personas[1].ahorroActual = 0;
    const r = simularIndependencia(e);
    expect(r.preparacion.estado).not.toBe("listos");
    expect(r.preparacion.bloqueos).toContain("El fondo de emergencia no está completo.");
  });

  it("dice 'listos' con capital, fondo completo y margen sano", () => {
    const e = base();
    e.personas[0].ahorroActual = M(10_000_000);
    e.personas[1].ahorroActual = M(7_000_000);
    const r = simularIndependencia(e);
    expect(r.pendiente).toBe(0);
    expect(r.mesesEstimados).toBe(0);
    expect(r.preparacion.bloqueos).toEqual([]);
    expect(r.preparacion.estado).toBe("listos");
  });

  it("bloquea si después de mudarse gastarían más de lo que ganan", () => {
    const e = base();
    e.personas.forEach((p) => { p.ahorroActual = M(10_000_000); p.ingresoMensual = M(1_500_000); });
    const r = simularIndependencia(e);
    expect(r.balanceMensualDespues).toBeLessThan(0);
    expect(r.preparacion.estado).not.toBe("listos");
  });

  it("sin capacidad de ahorro no hay fecha estimada", () => {
    const e = base();
    e.personas.forEach((p) => { p.gastosHoy = p.ingresoMensual; });
    const r = simularIndependencia(e);
    expect(r.mesesEstimados).toBeNull();
    expect(r.objetivoAlcanzable).toBe(false);
  });

  it("los escenarios aplican sus supuestos", () => {
    const e = base();
    const cons = simularIndependencia({ ...e, supuestos: ESCENARIOS.conservador });
    const opt = simularIndependencia({ ...e, supuestos: ESCENARIOS.optimista });
    expect(cons.fondoEmergencia).toBe(Math.round(M(3_000_000) * 1.15) * 6);
    expect(cons.mesesEstimados!).toBeGreaterThan(opt.mesesEstimados!);
  });

  it("rechaza aportes que no suman 100 %", () => {
    const e = base();
    e.personas[0].aportePct = 70;
    expect(() => simularIndependencia(e)).toThrow(/100/);
  });
});

import { fechaOcurrencia, ocurrencias, montoMensual } from "@/lib/finanzas";
describe("recurrentes", () => {
  it("fin de mes no deriva", () => {
    expect([0, 1, 2, 3, 4].map((k) => fechaOcurrencia("2026-10-31", "mensual", k)))
      .toEqual(["2026-10-31", "2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]);
  });
  it("quincenal y rango", () => {
    expect(ocurrencias("2026-12-01", "quincenal", "2026-12-10", "2027-01-10")).toEqual(["2026-12-15", "2026-12-29"]);
  });
  it("equivalente mensual", () => {
    expect(montoMensual(1200, "anual")).toBe(100);
    expect(montoMensual(100, "quincenal")).toBe(217);
  });
});
