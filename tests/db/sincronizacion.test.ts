// Núcleo compartido web/iOS contra la base real: altas idempotentes (cola sin
// internet), detección de conflictos entre los dos usuarios y que ambos
// clientes ven los mismos indicadores.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { cargarContexto, cuentas, metas, movimientos, servicios, type Contexto } from "@/lib/nucleo";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36);
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let ctxS: Contexto;
let ctxL: Contexto;
let fondo: string;
let cuentaSamuel: string;

beforeAll(async () => {
  samuel = await crearUsuario(`s.sync.${sufijo}@prueba.local`, "Samuel");
  laura = await crearUsuario(`l.sync.${sufijo}@prueba.local`, "Laura");
  ok(await samuel.c.rpc("crear_hogar", { p_nombre: "Hogar sync" }));
  const token = ok(await samuel.c.rpc("crear_invitacion", { p_email: `l.sync.${sufijo}@prueba.local` })) as string;
  ok(await laura.c.rpc("aceptar_invitacion", { p_token: token }));
  ctxS = await cargarContexto(samuel.c, { userId: samuel.id, email: "" }, "compartido");
  ctxL = await cargarContexto(laura.c, { userId: laura.id, email: "" }, "compartido");
  fondo = (await cuentas(samuel.c, ctxS))[0].account_id;
  cuentaSamuel = (await cuentas(samuel.c, ctxS, "personal"))[0].account_id;
}, 60_000);

const gasto = (monto: number) => ({
  espacio: "compartido" as const, tipo: "gasto" as const, monto, fecha: "2026-12-10",
  descripcion: "Mercado sin señal", account_id: fondo, naturaleza: "variable" as const,
});

describe("cola sin internet: altas idempotentes", () => {
  it("reenviar el mismo movimiento no lo duplica", async () => {
    const id = randomUUID();
    const a = await servicios.guardarMovimiento(samuel.c, ctxS, gasto(5_000_000), { idCliente: id });
    const b = await servicios.guardarMovimiento(samuel.c, ctxS, gasto(5_000_000), { idCliente: id });
    expect(a).toEqual({ id });
    expect(b).toEqual({ id });
    const filas = ok(await samuel.c.from("transactions").select("id").eq("id", id));
    expect(filas).toHaveLength(1);
    // El reparto se hizo una sola vez y suma el monto.
    const reps = ok(await samuel.c.from("transaction_splits").select("monto").eq("transaction_id", id));
    expect(reps.reduce((s, r) => s + Number(r.monto), 0)).toBe(5_000_000);
  });

  it("la pareja ve el movimiento subido desde el otro teléfono", async () => {
    const id = randomUUID();
    ok(await servicios.guardarMovimiento(laura.c, ctxL, { ...gasto(1_000_000), descripcion: "Gas" }, { idCliente: id }) as never);
    const vistos = await movimientos(samuel.c, ctxS, { desde: "2026-12-01", hasta: "2026-12-31" });
    expect(vistos.map((m) => m.id)).toContain(id);
  });

  it("un id ajeno no permite leer ni pisar un movimiento privado", async () => {
    const privado = randomUUID();
    await servicios.guardarMovimiento(samuel.c, { ...ctxS, espacio: "personal" }, {
      ...gasto(100_000), espacio: "personal", account_id: cuentaSamuel,
    }, { idCliente: privado });
    const intento = await servicios.guardarMovimiento(laura.c, ctxL, gasto(100_000), { idCliente: privado });
    expect(intento.error).toBeTruthy();
    const ve = ok(await laura.c.from("transactions").select("id").eq("id", privado));
    expect(ve).toHaveLength(0);
  });

  it("crear una meta dos veces con los mismos ids deja una sola meta", async () => {
    const ids = { cuenta: randomUUID(), meta: randomUUID() };
    const d = { espacio: "compartido" as const, nombre: "Trasteo", objetivo: 200_000_000, pct_primero: 60 };
    expect((await servicios.crearMeta(samuel.c, ctxS, d, ids)).id).toBe(ids.meta);
    expect((await servicios.crearMeta(samuel.c, ctxS, d, ids)).id).toBe(ids.meta);
    const todas = await metas(laura.c, ctxL, "compartido");
    expect(todas.filter((m) => m.nombre === "Trasteo")).toHaveLength(1);
    const reparto = ok(await laura.c.from("goal_members").select("user_id, porcentaje").eq("goal_id", ids.meta));
    expect(reparto.map((r) => Number(r.porcentaje)).sort()).toEqual([40, 60]);
  });

  it("aportar a una meta con id del dispositivo no se duplica", async () => {
    const meta = (await metas(samuel.c, ctxS, "compartido")).find((m) => m.nombre === "Trasteo")!;
    const id = randomUUID();
    const d = { goal_id: meta.id, desde: cuentaSamuel, monto: 30_000_000, fecha: "2026-12-11" };
    await servicios.aportarMeta(samuel.c, ctxS, d, { idCliente: id });
    await servicios.aportarMeta(samuel.c, ctxS, d, { idCliente: id });
    const despues = (await metas(laura.c, ctxL, "compartido")).find((m) => m.id === meta.id)!;
    expect(despues.acumulado).toBe(30_000_000);
  });
});

describe("conflictos entre los dos usuarios", () => {
  it("no pisa un cambio de la pareja hecho después", async () => {
    const id = randomUUID();
    await servicios.guardarMovimiento(samuel.c, ctxS, gasto(2_000_000), { idCliente: id });
    const version = ok(await samuel.c.from("transactions").select("actualizado_en").eq("id", id).single()).actualizado_en as string;

    // Laura lo edita desde la web (sin versión: como hoy).
    const web = await servicios.guardarMovimiento(laura.c, ctxL, { ...gasto(2_500_000), id });
    expect(web.error).toBeUndefined();

    // Samuel, que lo editó sin señal sobre la versión vieja, recibe conflicto.
    const ios = await servicios.guardarMovimiento(samuel.c, ctxS, { ...gasto(3_000_000), id }, { baseActualizadoEn: version });
    expect(ios.conflicto).toBe(true);
    const actual = ok(await samuel.c.from("transactions").select("monto").eq("id", id).single());
    expect(actual.monto).toBe(2_500_000);
  });

  it("una edición sobre la versión vigente se aplica", async () => {
    const id = randomUUID();
    await servicios.guardarMovimiento(samuel.c, ctxS, gasto(700_000), { idCliente: id });
    const version = ok(await samuel.c.from("transactions").select("actualizado_en").eq("id", id).single()).actualizado_en as string;
    const r = await servicios.guardarMovimiento(samuel.c, ctxS, { ...gasto(800_000), id }, { baseActualizadoEn: version });
    expect(r.error).toBeUndefined();
  });

  it("editar algo que la pareja borró es un conflicto; borrarlo de nuevo no es error", async () => {
    const id = randomUUID();
    await servicios.guardarMovimiento(samuel.c, ctxS, gasto(900_000), { idCliente: id });
    const version = ok(await samuel.c.from("transactions").select("actualizado_en").eq("id", id).single()).actualizado_en as string;
    expect((await servicios.borrarMovimiento(laura.c, id)).error).toBeUndefined();
    const r = await servicios.guardarMovimiento(samuel.c, ctxS, { ...gasto(950_000), id }, { baseActualizadoEn: version });
    expect(r.conflicto).toBe(true);
    expect((await servicios.borrarMovimiento(samuel.c, id, { siYaNoExisteEsOk: true })).error).toBeUndefined();
  });
});
