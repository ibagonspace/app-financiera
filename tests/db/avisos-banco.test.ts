// Registro automático desde avisos del banco (atajo del iPhone).
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, URL, crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36) + "av";
let samuel: { id: string; c: Cliente };
let otro: { id: string; c: Cliente };
let cuenta: string;
let nequi: string;
let rappi: string;
let clave: string;
// El atajo llama sin sesión, solo con la clave publicable.
const atajo = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const aviso = (texto: string, k = clave) => atajo.rpc("registrar_desde_aviso", { p_clave: k, p_texto: texto });
const SMS = "DAVIbank : Compra recurrente en APPLE.COM/BILL por 12,900 con tu tarjeta Clasica 2026/12/15 22:57:56";

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  otro = await crearUsuario(`otro.${sufijo}@prueba.local`, "Otro");
  cuenta = ok(await samuel.c.from("accounts").insert({ owner_user_id: samuel.id, nombre: "davibank", tipo: "banco", saldo_inicial: 0 }).select("id").single()).id;
  nequi = ok(await samuel.c.from("accounts").insert({ owner_user_id: samuel.id, nombre: "nequi", tipo: "ahorro", saldo_inicial: 0 }).select("id").single()).id;
  rappi = ok(await samuel.c.from("accounts").insert({ owner_user_id: samuel.id, nombre: "Tarjeta rappi card", tipo: "tarjeta", saldo_inicial: 0 }).select("id").single()).id;
  clave = ok(await samuel.c.rpc("crear_clave_aviso", { p_cuenta: cuenta })) as string;
}, 60_000);

describe("avisos del banco", () => {
  it("guarda una compra de Davibank como gasto de la cuenta elegida", async () => {
    const r = ok(await aviso(SMS)) as { estado: string; monto: number };
    expect(r.estado).toBe("guardado");
    const t = ok(await samuel.c.from("transactions").select("tipo, monto, fecha, descripcion, account_id").eq("account_id", cuenta).eq("fecha", "2026-12-15").single());
    expect(t).toMatchObject({ tipo: "gasto", monto: 1290000, fecha: "2026-12-15", descripcion: "APPLE.COM/BILL", account_id: cuenta });
  });

  it("el mismo aviso dos veces se guarda una sola vez", async () => {
    expect((ok(await aviso(SMS)) as { estado: string }).estado).toBe("repetido");
    expect(ok(await samuel.c.from("transactions").select("id").eq("account_id", cuenta))).toHaveLength(1);
  });

  it("entiende el formato con $ y decimales (Nu)", async () => {
    const r = ok(await aviso("Tu compra en PARAMOUNT+ por $23.500,00 con tu tarjeta terminada en 5124 ha sido APROBADA.")) as { estado: string; monto: number };
    expect(r).toMatchObject({ estado: "guardado", monto: 2350000 });
  });

  it("dinero recibido, nómina y devoluciones se guardan como ingreso", async () => {
    const r1 = ok(await aviso("DAVIbank: Recibiste 384,000 a la llave @MILLAVE3185605146 de manera exitosa el 15-12-2026 a las 16:14:17.")) as Record<string, unknown>;
    expect(r1).toMatchObject({ estado: "guardado", tipo: "ingreso", monto: 38400000, fecha: "2026-12-15", descripcion: "Transferencia recibida" });
    const r2 = ok(await aviso("DAVIbank: Notificamos el abono de nomina 2026/12/14 12:25:45 por valor de $7.373.436,00")) as Record<string, unknown>;
    expect(r2).toMatchObject({ estado: "guardado", tipo: "ingreso", monto: 737343600, fecha: "2026-12-14", descripcion: "Nómina" });
    const r3 = ok(await aviso("Recibiste una devolución de DLO UBER*RIDES por $9.952,00")) as Record<string, unknown>;
    expect(r3).toMatchObject({ estado: "guardado", tipo: "ingreso", monto: 995200, descripcion: "DLO UBER*RIDES" });
  });

  it("transferencia a una llave desconocida = gasto; a una cuenta propia = traspaso", async () => {
    const r1 = ok(await aviso("DAVIbank: Enviaste 200,000 a la llave @SMI987 de manera exitosa el 15-12-2026 a las 21:46:31.")) as Record<string, unknown>;
    expect(r1).toMatchObject({ estado: "guardado", tipo: "gasto", monto: 20000000, descripcion: "Transferencia a @SMI987" });
    ok(await samuel.c.from("destinos_aviso").insert({ texto: "@3185605146", account_id: nequi }));
    const r2 = ok(await aviso("DAVIbank: Enviaste 5,000 a la llave @3185605146 de manera exitosa el 17-12-2026 a las 09:29:07.")) as Record<string, unknown>;
    expect(r2).toMatchObject({ estado: "guardado", tipo: "traspaso", monto: 500000, fecha: "2026-12-17", destino: "nequi" });
    const t = ok(await samuel.c.from("transactions").select("account_id, to_account_id").eq("tipo", "traspaso").eq("to_account_id", nequi).single());
    expect(t).toEqual({ account_id: cuenta, to_account_id: nequi });
  });

  it("pago a la tarjeta Rappi (RAPPIPAY) = traspaso a la tarjeta", async () => {
    ok(await samuel.c.from("destinos_aviso").insert({ texto: "RAPPIPAY", account_id: rappi }));
    const r = ok(await aviso("DAVIbank: Realizaste  transaccion en RAPPIPAY por 1,000,000 con tu tarjeta Clasica 2026/12/14 12:34:41")) as Record<string, unknown>;
    expect(r).toMatchObject({ estado: "guardado", tipo: "traspaso", monto: 100000000, fecha: "2026-12-14", destino: "Tarjeta rappi card" });
  });

  it("pago PSE = gasto", async () => {
    const r = ok(await aviso("DAVIbank: Te notificamos el pago PSE mediante tu Banca Online por 2,000,000 desde tu cuenta de ahorros el 2026/12/13 a las 12:33:36")) as Record<string, unknown>;
    expect(r).toMatchObject({ estado: "guardado", tipo: "gasto", monto: 200000000, fecha: "2026-12-13", descripcion: "Pago PSE" });
  });

  it("si ya lo escribí a mano no lo duplica", async () => {
    ok(await samuel.c.from("transactions").insert({ owner_user_id: samuel.id, tipo: "gasto", monto: 4500000, fecha: "2026-12-10", descripcion: "Mercado", account_id: cuenta }));
    const r = ok(await aviso("DAVIbank : Compra en EXITO por 45,000 con tu tarjeta Clasica 2026/12/10 10:00:00")) as Record<string, unknown>;
    expect(r).toMatchObject({ estado: "repetido" });
  });

  it("ignora códigos y rechazos", async () => {
    expect((ok(await aviso("DAVIbank: Tu codigo de seguridad es 123456. No lo compartas")) as { estado: string }).estado).toBe("ignorado");
    expect((ok(await aviso("DAVIbank: Compra rechazada en NETFLIX por 44,900")) as { estado: string }).estado).toBe("ignorado");
  });

  it("no se puede apuntar un destino a la cuenta de otra persona", async () => {
    const r = await otro.c.from("destinos_aviso").insert({ texto: "@robo", account_id: cuenta });
    expect(r.error).toBeTruthy();
    expect(ok(await otro.c.from("destinos_aviso").select("id"))).toHaveLength(0);
  });

  it("sin clave válida no guarda nada", async () => {
    const r = await aviso(SMS.replace("12,900", "99,000"), "bk_falsa");
    expect(r.error?.message).toMatch(/Clave no válida/);
  });

  it("no se puede crear una clave para la cuenta de otra persona", async () => {
    const r = await otro.c.rpc("crear_clave_aviso", { p_cuenta: cuenta });
    expect(r.error?.message).toMatch(/tus cuentas/);
  });

  it("las claves no se pueden leer ni crear desde fuera", async () => {
    expect(ok(await otro.c.from("claves_aviso").select("id"))).toHaveLength(0);
    expect((await atajo.rpc("crear_clave_aviso", { p_cuenta: cuenta })).error).toBeTruthy();
  });
});
