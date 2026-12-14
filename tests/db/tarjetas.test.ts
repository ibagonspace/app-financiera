// Tarjetas de crédito: compras suben la deuda, pagos (traspasos) la bajan
// sin contarse como gasto, intereses cobrados, privacidad y archivado.
import { beforeAll, describe, expect, it } from "vitest";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = `t${Date.now().toString(36)}`;
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let hogar: string;
let cuentaSamuel: string;
let fondoComun: string;
let nu: string;
let cuentaNu: string;
let tarjetaComun: string;

const deuda = async (id: string) => ok(await samuel.c.from("v_deudas").select("*").eq("id", id).single());
const saldo = async (cuenta: string) =>
  ok(await samuel.c.from("v_saldos_cuenta").select("saldo").eq("account_id", cuenta).single()).saldo;

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  laura = await crearUsuario(`laura.${sufijo}@prueba.local`, "Laura");
  hogar = ok(await samuel.c.rpc("crear_hogar", { p_nombre: "Hogar" })) as string;
  const token = ok(await samuel.c.rpc("crear_invitacion", { p_email: `laura.${sufijo}@prueba.local` })) as string;
  ok(await laura.c.rpc("aceptar_invitacion", { p_token: token }));
  cuentaSamuel = ok(await samuel.c.from("accounts").select("id").eq("owner_user_id", samuel.id).single()).id;
  fondoComun = ok(await samuel.c.from("accounts").select("id").eq("household_id", hogar).single()).id;
  ok(await samuel.c.from("accounts").update({ saldo_inicial: 2_000_000_00 }).eq("id", cuentaSamuel));
}, 60_000);

describe("tarjeta personal", () => {
  it("crear_tarjeta crea la cuenta (saldo negativo) y la deuda", async () => {
    nu = ok(await samuel.c.rpc("crear_tarjeta", {
      p_household: null, p_nombre: "Nu", p_acreedor: "Nu Colombia", p_deuda_actual: 800_000_00,
      p_cupo: 3_000_000_00, p_tasa_ea: 25, p_cuota: 0, p_dia_pago: 5, p_responsable: null, p_notas: null,
    })) as string;
    const d = await deuda(nu);
    expect(d.es_tarjeta).toBe(true);
    expect(d.saldo_pendiente).toBe(800_000_00);
    expect(d.cupo_disponible).toBe(2_200_000_00);
    cuentaNu = d.account_id;
    const c = ok(await samuel.c.from("accounts").select("tipo, nombre, owner_user_id").eq("id", cuentaNu).single());
    expect(c).toMatchObject({ tipo: "tarjeta", nombre: "Tarjeta Nu", owner_user_id: samuel.id });
    expect(await saldo(cuentaNu)).toBe(-800_000_00);
  });

  it("Laura no la ve ni puede pagarla", async () => {
    expect(ok(await laura.c.from("v_deudas").select("id").eq("id", nu))).toHaveLength(0);
    const r = await laura.c.rpc("pagar_tarjeta", { p_deuda: nu, p_monto: 100_00, p_fecha: "2026-12-14", p_cuenta: cuentaSamuel });
    expect(r.error?.message).toMatch(/no encontrada/);
  });

  it("una compra con la tarjeta es un gasto y sube la deuda", async () => {
    const cat = ok(await samuel.c.from("categories").select("id").eq("owner_user_id", samuel.id).eq("nombre", "Alimentación").single()).id;
    ok(await samuel.c.rpc("guardar_movimiento", { p: {
      owner_user_id: samuel.id, tipo: "gasto", monto: 120_000_00, fecha: "2026-12-14",
      descripcion: "Mercado", account_id: cuentaNu, category_id: cat,
    } }));
    const d = await deuda(nu);
    expect(d.saldo_pendiente).toBe(920_000_00);
    expect(d.cupo_disponible).toBe(2_080_000_00);
    expect(await saldo(cuentaSamuel)).toBe(2_000_000_00); // la plata no ha salido aún
  });

  it("pagar la tarjeta es un traspaso: baja la deuda y no es un gasto", async () => {
    ok(await samuel.c.rpc("pagar_tarjeta", { p_deuda: nu, p_monto: 300_000_00, p_fecha: "2026-12-15", p_cuenta: cuentaSamuel }));
    const d = await deuda(nu);
    expect(d.saldo_pendiente).toBe(620_000_00);
    expect(d.capital_pagado).toBe(300_000_00);
    expect(d.numero_pagos).toBe(1);
    expect(await saldo(cuentaSamuel)).toBe(1_700_000_00);
    const mov = ok(await samuel.c.from("transactions").select("tipo, category_id").eq("descripcion", "Pago tarjeta Nu").single());
    expect(mov.tipo).toBe("traspaso");
    expect(mov.category_id).toBeNull();
    // Gastos del mes: solo la compra (el pago no se cuenta dos veces)
    const gastos = ok(await samuel.c.from("transactions").select("monto").eq("owner_user_id", samuel.id).eq("tipo", "gasto"));
    expect(gastos.reduce((s, g) => s + g.monto, 0)).toBe(120_000_00);
  });

  it("los intereses cobrados son un gasto en Deudas y suben la deuda", async () => {
    ok(await samuel.c.rpc("cargar_interes_tarjeta", { p_deuda: nu, p_monto: 15_000_00, p_fecha: "2026-12-16" }));
    const d = await deuda(nu);
    expect(d.saldo_pendiente).toBe(635_000_00);
    expect(d.intereses_pagados).toBe(15_000_00);
    const mov = ok(await samuel.c.from("transactions").select("tipo, category_id, account_id").eq("descripcion", "Intereses Nu").single());
    expect(mov).toMatchObject({ tipo: "gasto", account_id: cuentaNu });
    const cat = ok(await samuel.c.from("categories").select("nombre").eq("id", mov.category_id!).single());
    expect(cat.nombre).toBe("Deudas");
  });

  it("rechaza pagar de más, desde la misma tarjeta o con el pago de deudas normales", async () => {
    const r1 = await samuel.c.rpc("pagar_tarjeta", { p_deuda: nu, p_monto: 1_000_000_00, p_fecha: "2026-12-16", p_cuenta: cuentaSamuel });
    expect(r1.error?.message).toMatch(/supera la deuda/);
    const r2 = await samuel.c.rpc("pagar_tarjeta", { p_deuda: nu, p_monto: 100_00, p_fecha: "2026-12-16", p_cuenta: cuentaNu });
    expect(r2.error?.message).toMatch(/cuenta de donde sale/);
    const r3 = await samuel.c.rpc("registrar_pago_deuda", {
      p_deuda: nu, p_monto: 100_00, p_interes: 0, p_fecha: "2026-12-16", p_cuenta: cuentaSamuel,
    });
    expect(r3.error?.message).toMatch(/Pagar tarjeta/);
  });

  it("borrar el pago devuelve la deuda y la plata", async () => {
    const mov = ok(await samuel.c.from("transactions").select("id").eq("descripcion", "Pago tarjeta Nu").single());
    ok(await samuel.c.from("transactions").delete().eq("id", mov.id));
    const d = await deuda(nu);
    expect(d.saldo_pendiente).toBe(935_000_00);
    expect(d.numero_pagos).toBe(1); // queda el cargo de intereses
    expect(await saldo(cuentaSamuel)).toBe(2_000_000_00);
  });

  it("no se puede asociar una cuenta que no es tarjeta ni cambiar la cuenta", async () => {
    const r1 = await samuel.c.from("debts").insert({
      owner_user_id: samuel.id, nombre: "X", saldo_inicial: 0, account_id: cuentaSamuel,
    });
    expect(r1.error?.message).toMatch(/tipo tarjeta/);
    const r2 = await samuel.c.from("debts").update({ account_id: null }).eq("id", nu);
    expect(r2.error?.message).toMatch(/No se puede cambiar/);
  });

  it("archivar la tarjeta archiva su cuenta", async () => {
    ok(await samuel.c.from("debts").update({ archivada: true }).eq("id", nu));
    const c = ok(await samuel.c.from("accounts").select("archivada").eq("id", cuentaNu).single());
    expect(c.archivada).toBe(true);
  });
});

describe("tarjeta compartida", () => {
  it("se crea en el hogar y Laura la ve", async () => {
    tarjetaComun = ok(await samuel.c.rpc("crear_tarjeta", {
      p_household: hogar, p_nombre: "RappiCard", p_acreedor: "Davivienda", p_deuda_actual: 0,
      p_cupo: null, p_tasa_ea: 0, p_cuota: 0, p_dia_pago: null, p_responsable: laura.id, p_notas: null,
    })) as string;
    const d = ok(await laura.c.from("v_deudas").select("*").eq("id", tarjetaComun).single());
    expect(d).toMatchObject({ es_tarjeta: true, saldo_pendiente: 0, responsable: laura.id, cupo_disponible: null });
  });

  it("una compra compartida se reparte y Samuel la paga desde su cuenta personal", async () => {
    const d = await deuda(tarjetaComun);
    ok(await laura.c.rpc("guardar_movimiento", { p: {
      household_id: hogar, tipo: "gasto", monto: 200_000_00, fecha: "2026-12-14",
      descripcion: "Gas", account_id: d.account_id,
    } }));
    const mov = ok(await laura.c.from("transactions").select("id").eq("descripcion", "Gas").single());
    const partes = ok(await laura.c.from("transaction_splits").select("monto").eq("transaction_id", mov.id));
    expect(partes.map((p) => p.monto).sort()).toEqual([100_000_00, 100_000_00]);
    expect((await deuda(tarjetaComun)).saldo_pendiente).toBe(200_000_00);

    ok(await samuel.c.rpc("pagar_tarjeta", { p_deuda: tarjetaComun, p_monto: 200_000_00, p_fecha: "2026-12-15", p_cuenta: cuentaSamuel }));
    expect((await deuda(tarjetaComun)).saldo_pendiente).toBe(0);
    // Laura no puede pagarla con la cuenta personal de Samuel
    const r = await laura.c.rpc("pagar_tarjeta", { p_deuda: tarjetaComun, p_monto: 1_00, p_fecha: "2026-12-15", p_cuenta: cuentaSamuel });
    expect(r.error).toBeTruthy();
    void fondoComun;
  });

  it("no se puede crear una tarjeta compartida con cuenta personal", async () => {
    const cta = ok(await samuel.c.from("accounts").insert({
      owner_user_id: samuel.id, nombre: "Tarjeta X", tipo: "tarjeta", creado_por: samuel.id,
    }).select("id").single()).id;
    const r = await samuel.c.from("debts").insert({ household_id: hogar, nombre: "X", saldo_inicial: 0, account_id: cta });
    expect(r.error?.message).toMatch(/mismo espacio/);
  });
});
