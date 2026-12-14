import { describe, expect, it } from "vitest";
import {
  cargaDeDeuda, interesDelMes, planDePago, proximoPago, proyectarDeuda, sumarMeses, tasaMensual,
} from "@/lib/finanzas";

describe("intereses", () => {
  it("convierte E.A. a mensual", () => {
    // 12,68 % E.A. ≈ 1 % mensual
    expect(tasaMensual(12.682503)).toBeCloseTo(0.01, 6);
    expect(tasaMensual(0)).toBe(0);
  });
  it("intereses del mes redondeados al centavo", () => {
    expect(interesDelMes(1_000_000_00, 12.682503)).toBe(1_000_000);
    expect(interesDelMes(1_000_000_00, 0)).toBe(0);
  });
});

describe("fechas", () => {
  it("suma meses respetando fin de mes", () => {
    expect(sumarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(sumarMeses("2026-12-14", 3)).toBe("2027-03-14");
  });
  it("próximo pago", () => {
    expect(proximoPago("2026-12-14", 15)).toBe("2026-12-15");
    expect(proximoPago("2026-12-14", 14)).toBe("2026-12-14");
    expect(proximoPago("2026-12-14", 5)).toBe("2027-01-05");
    expect(proximoPago("2027-01-20", 31)).toBe("2027-01-31");
  });
});

describe("proyección de una deuda", () => {
  it("sin intereses: saldo / cuota, redondeando hacia arriba", () => {
    const p = proyectarDeuda(1_200_000_00, 0, 100_000_00, "2026-12-14");
    expect(p.meses).toBe(12);
    expect(p.interesesFuturos).toBe(0);
    expect(p.fechaFin).toBe("2027-12-14");
    const q = proyectarDeuda(1_250_000_00, 0, 100_000_00);
    expect(q.meses).toBe(13);
    expect(q.cronograma.at(-1)!.cuota).toBe(50_000_00);
  });
  it("con intereses: el capital pagado iguala al saldo y no se pierden centavos", () => {
    const p = proyectarDeuda(2_000_000_00, 28.5, 250_000_00);
    expect(p.meses).toBeGreaterThan(8);
    const capital = p.cronograma.reduce((a, f) => a + f.capital, 0);
    const pagado = p.cronograma.reduce((a, f) => a + f.cuota, 0);
    expect(capital).toBe(2_000_000_00);
    expect(pagado - capital).toBe(p.interesesFuturos);
    expect(p.cronograma.at(-1)!.saldo).toBe(0);
  });
  it("si la cuota no cubre los intereses, no se termina de pagar", () => {
    const p = proyectarDeuda(10_000_000_00, 30, 100_000_00);
    expect(p.meses).toBeNull();
  });
});

describe("estrategias con varias deudas", () => {
  const deudas = [
    { id: "a", nombre: "Tarjeta", saldo: 3_000_000_00, tasaEA: 30, cuota: 200_000_00 },
    { id: "b", nombre: "Celular", saldo: 600_000_00, tasaEA: 10, cuota: 100_000_00 },
  ];
  it("con dinero extra terminan antes que pagando solo el mínimo", () => {
    const min = planDePago(deudas, 0, "minimo");
    const av = planDePago(deudas, 200_000_00, "avalancha");
    const bn = planDePago(deudas, 200_000_00, "bola_de_nieve");
    expect(av.meses!).toBeLessThan(min.meses!);
    expect(bn.meses!).toBeLessThan(min.meses!);
    // Avalancha paga menos intereses; bola de nieve termina primero la pequeña
    expect(av.intereses!).toBeLessThanOrEqual(bn.intereses!);
    expect(bn.orden[0].id).toBe("b");
  });
  it("detecta cuando las cuotas no alcanzan", () => {
    const r = planDePago([{ id: "x", nombre: "X", saldo: 10_000_000_00, tasaEA: 40, cuota: 50_000_00 }], 0, "avalancha");
    expect(r.meses).toBeNull();
  });
  it("carga de deuda sobre ingresos", () => {
    expect(cargaDeDeuda(300_000_00, 3_000_000_00)).toBe(10);
    expect(cargaDeDeuda(1, 0)).toBeNull();
  });
});
