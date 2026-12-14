// Deudas: privacidad, pagos atómicos (gasto + capital/intereses) y saldo.
import { beforeAll, describe, expect, it } from "vitest";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = `d${Date.now().toString(36)}`;
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let hogar: string;
let cuentaSamuel: string;
let fondoComun: string;
let tarjeta: string;
let creditoComun: string;

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  laura = await crearUsuario(`laura.${sufijo}@prueba.local`, "Laura");
  hogar = ok(await samuel.c.rpc("crear_hogar", { p_nombre: "Hogar" })) as string;
  const token = ok(await samuel.c.rpc("crear_invitacion", { p_email: `laura.${sufijo}@prueba.local` })) as string;
  ok(await laura.c.rpc("aceptar_invitacion", { p_token: token }));
  cuentaSamuel = ok(await samuel.c.from("accounts").select("id").eq("owner_user_id", samuel.id).single()).id;
  fondoComun = ok(await samuel.c.from("accounts").select("id").eq("household_id", hogar).single()).id;
  // Saldo para poder pagar (no es obligatorio, pero refleja la realidad)
  ok(await samuel.c.from("accounts").update({ saldo_inicial: 500_000_00 }).eq("id", cuentaSamuel));
}, 60_000);

describe("deudas personales", () => {
  it("Samuel registra su tarjeta de crédito", async () => {
    tarjeta = ok(await samuel.c.from("debts").insert({
      owner_user_id: samuel.id, nombre: "Tarjeta Visa", acreedor: "Banco", saldo_inicial: 2_000_000_00,
      tasa_ea: 28.5, cuota_mensual: 250_000_00, dia_pago: 15,
    }).select("id").single()).id;
    expect(tarjeta).toBeTruthy();
  });

  it("Laura no la ve ni puede crearle deudas a Samuel", async () => {
    expect(ok(await laura.c.from("debts").select("id").eq("id", tarjeta))).toHaveLength(0);
    expect(ok(await laura.c.from("v_deudas").select("id").eq("id", tarjeta))).toHaveLength(0);
    const r = await laura.c.from("debts").insert({ owner_user_id: samuel.id, nombre: "X", saldo_inicial: 100 });
    expect(r.error).toBeTruthy();
  });

  it("Laura no puede registrarle pagos", async () => {
    const r = await laura.c.rpc("registrar_pago_deuda", {
      p_deuda: tarjeta, p_monto: 100_00, p_interes: 0, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel,
    });
    expect(r.error?.message).toMatch(/no encontrada/);
  });

  it("un pago crea el gasto y baja el saldo solo por el capital", async () => {
    ok(await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: tarjeta, p_monto: 250_000_00, p_interes: 42_000_00, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel,
    }));
    const d = ok(await samuel.c.from("v_deudas").select("*").eq("id", tarjeta).single());
    expect(d.capital_pagado).toBe(208_000_00);
    expect(d.intereses_pagados).toBe(42_000_00);
    expect(d.saldo_pendiente).toBe(2_000_000_00 - 208_000_00);
    expect(d.numero_pagos).toBe(1);

    const gasto = ok(await samuel.c.from("transactions").select("tipo, monto, descripcion, category_id, owner_user_id")
      .eq("descripcion", "Pago Tarjeta Visa").single());
    expect(gasto.tipo).toBe("gasto");
    expect(gasto.monto).toBe(250_000_00);
    expect(gasto.owner_user_id).toBe(samuel.id);
    const cat = ok(await samuel.c.from("categories").select("nombre").eq("id", gasto.category_id!).single());
    expect(cat.nombre).toBe("Deudas");

    const saldo = ok(await samuel.c.from("v_saldos_cuenta").select("saldo").eq("account_id", cuentaSamuel).single());
    expect(saldo.saldo).toBe(500_000_00 - 250_000_00);
  });

  it("rechaza abonar más capital del que se debe o intereses mayores al pago", async () => {
    const r1 = await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: tarjeta, p_monto: 3_000_000_00, p_interes: 0, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel,
    });
    expect(r1.error?.message).toMatch(/supera el saldo/);
    const r2 = await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: tarjeta, p_monto: 10_00, p_interes: 20_00, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel,
    });
    expect(r2.error?.message).toMatch(/intereses/);
    // Nada a medias: sigue habiendo un solo gasto
    expect(ok(await samuel.c.from("transactions").select("id").eq("descripcion", "Pago Tarjeta Visa"))).toHaveLength(1);
  });

  it("borrar el movimiento borra el pago y el saldo vuelve", async () => {
    const t = ok(await samuel.c.from("transactions").select("id").eq("descripcion", "Pago Tarjeta Visa").single());
    ok(await samuel.c.from("transactions").delete().eq("id", t.id));
    const d = ok(await samuel.c.from("v_deudas").select("saldo_pendiente, numero_pagos").eq("id", tarjeta).single());
    expect(d.saldo_pendiente).toBe(2_000_000_00);
    expect(d.numero_pagos).toBe(0);
  });
});

describe("deudas compartidas", () => {
  it("ambos ven la deuda compartida; el responsable debe ser miembro", async () => {
    creditoComun = ok(await laura.c.from("debts").insert({
      household_id: hogar, nombre: "Crédito nevera", acreedor: "Almacén", saldo_inicial: 1_200_000_00,
      tasa_ea: 0, cuota_mensual: 100_000_00, responsable: laura.id,
    }).select("id").single()).id;
    expect(ok(await samuel.c.from("v_deudas").select("id").eq("id", creditoComun))).toHaveLength(1);
    const otro = await laura.c.from("debts").update({ responsable: "00000000-0000-0000-0000-000000000000" }).eq("id", creditoComun);
    expect(otro.error).toBeTruthy();
  });

  it("el pago sale del fondo común y se reparte entre los dos", async () => {
    ok(await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: creditoComun, p_monto: 100_000_00, p_interes: 0, p_fecha: "2026-12-14", p_cuenta: fondoComun,
    }));
    const t = ok(await laura.c.from("transactions").select("id, household_id").eq("descripcion", "Pago Crédito nevera").single());
    expect(t.household_id).toBe(hogar);
    const reps = ok(await laura.c.from("transaction_splits").select("monto").eq("transaction_id", t.id));
    expect(reps.map((r) => r.monto).sort()).toEqual([50_000_00, 50_000_00]);
    const d = ok(await laura.c.from("v_deudas").select("saldo_pendiente").eq("id", creditoComun).single());
    expect(d.saldo_pendiente).toBe(1_100_000_00);
  });

  it("una deuda compartida no se paga desde una cuenta personal", async () => {
    const r = await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: creditoComun, p_monto: 100_000_00, p_interes: 0, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel,
    });
    expect(r.error).toBeTruthy();
  });

  it("no se puede pasar una deuda compartida a personal", async () => {
    const r = await laura.c.from("debts").update({ household_id: null, owner_user_id: laura.id }).eq("id", creditoComun);
    expect(r.error).toBeTruthy();
  });
});
