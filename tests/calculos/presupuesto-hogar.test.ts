import { describe, expect, it } from "vitest";
import { presupuestoHogar } from "../../src/lib/nucleo";

const yo = { user_id: "s", nombre: "Samuel", comparte_saldo: false, comparte_resumen: false, disponible: 1_000_000, ingresos: 3_000_000, gastos: 1_000_000 };
const ella = { user_id: "l", nombre: "Laura", comparte_saldo: true, comparte_resumen: true, disponible: 500_000, ingresos: 2_000_000, gastos: 1_500_000 };
const comun = { disponible: 200_000, ingresos: 0, gastos: 500_000 };

describe("presupuestoHogar", () => {
  it("suma lo de ambos y el fondo común", () => {
    const p = presupuestoHogar([yo, ella], comun, "s");
    expect(p.disponibleTotal).toBe(1_700_000);
    expect(p.ingresosTotal).toBe(5_000_000);
    expect(p.gastosTotal).toBe(3_000_000);
    expect(p.balanceTotal).toBe(2_000_000);
    expect(p.usado).toBe(60);
    expect(p.yoComparto).toBe(false);
    expect(p.incompleto).toBe(false);
    expect(p.personas.find((x) => x.user_id === "l")!.balance).toBe(500_000);
  });

  it("si la pareja no comparte, cuenta solo lo visible y lo marca incompleto", () => {
    const p = presupuestoHogar([yo, { ...ella, comparte_saldo: false, comparte_resumen: false, disponible: null, ingresos: null, gastos: null }], comun, "s");
    expect(p.disponibleTotal).toBe(1_200_000);
    expect(p.incompleto).toBe(true);
    expect(p.personas[1].balance).toBeNull();
  });

  it("sin ingresos no hay % usado", () => {
    expect(presupuestoHogar([{ ...yo, ingresos: 0 }], { disponible: 0, ingresos: 0, gastos: 0 }, "s").usado).toBeNull();
  });
});

describe("partes del total", () => {
  it("da el % de cada uno sin montos, y null si no comparte", () => {
    const p = presupuestoHogar([yo, ella], comun, "s");
    expect(p.partes.map((x) => x.pct)).toEqual([58.8, 29.4, 11.8]);
    const q = presupuestoHogar([yo, { ...ella, disponible: null, ingresos: null, gastos: null }], { ...comun, disponible: -100 }, "s");
    expect(q.partes.map((x) => x.pct)).toEqual([100, null, 0]);
  });
});
