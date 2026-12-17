// Total del hogar: cada uno ve los totales de su pareja (automático),
// pero nunca sus cuentas ni movimientos.
import { beforeAll, describe, expect, it } from "vitest";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36) + "rh";
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let intruso: { id: string; c: Cliente };
let hogar: string;
const hoy = new Date().toISOString().slice(0, 10);
const desde = hoy.slice(0, 8) + "01";
const hasta = hoy.slice(0, 8) + "28";

const resumen = async (c: Cliente) => ok(await c.rpc("resumen_hogar", { p_desde: desde, p_hasta: hasta })) as {
  user_id: string; nombre: string; comparte_saldo: boolean; disponible: number | null; ingresos: number | null; gastos: number | null;
}[];

async function mov(u: { id: string; c: Cliente }, tipo: "ingreso" | "gasto", monto: number, tipoCuenta = "banco") {
  const cta = ok(await u.c.from("accounts").insert({ owner_user_id: u.id, nombre: `${tipo}-${monto}`, tipo: tipoCuenta, saldo_inicial: 0 }).select("id").single()).id;
  ok(await u.c.rpc("guardar_movimiento", { p: { owner_user_id: u.id, tipo, monto, fecha: desde, descripcion: "prueba", account_id: cta } }));
}

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  laura = await crearUsuario(`laura.${sufijo}@prueba.local`, "Laura");
  intruso = await crearUsuario(`otro.${sufijo}@prueba.local`, "Otro");
  hogar = ok(await samuel.c.rpc("crear_hogar", { p_nombre: "Hogar" })) as string;
  const token = ok(await samuel.c.rpc("crear_invitacion", { p_email: `laura.${sufijo}@prueba.local` })) as string;
  ok(await laura.c.rpc("aceptar_invitacion", { p_token: token }));
  await mov(samuel, "ingreso", 300000);
  await mov(samuel, "gasto", 100000);
  await mov(samuel, "ingreso", 500000, "ahorro"); // ahorro: cuenta en el balance pero no en disponible
  await mov(laura, "ingreso", 200000);
}, 60_000);

describe("resumen_hogar", () => {
  it("los dos ven los totales del otro sin pedir permiso, pero no sus cuentas", async () => {
    const r = await resumen(samuel.c);
    expect(r).toHaveLength(2);
    const yo = r.find((p) => p.user_id === samuel.id)!;
    const ella = r.find((p) => p.user_id === laura.id)!;
    expect(Number(yo.disponible)).toBe(200000);
    expect(Number(yo.ingresos)).toBe(800000);
    expect(Number(yo.gastos)).toBe(100000);
    expect(ella.nombre).toBe("Laura");
    expect(Number(ella.disponible)).toBe(200000);
    expect(Number(ella.ingresos)).toBe(200000);
    expect(Number(ella.gastos)).toBe(0);
    const desdeLaura = (await resumen(laura.c)).find((p) => p.user_id === samuel.id)!;
    expect(Number(desdeLaura.disponible)).toBe(200000);
    // Sus cuentas y movimientos siguen privados.
    expect(ok(await samuel.c.from("accounts").select("id").eq("owner_user_id", laura.id))).toHaveLength(0);
    expect(ok(await samuel.c.from("transactions").select("id").eq("owner_user_id", laura.id))).toHaveLength(0);
  });

  it("alguien de fuera del hogar no recibe nada", async () => {
    expect(await resumen(intruso.c)).toHaveLength(0);
  });

  it("cuenta como salida los pagos a tarjeta y de deudas, sin contar dos veces las compras con tarjeta", async () => {
    const antes = Number((await resumen(laura.c)).find((p) => p.user_id === laura.id)!.gastos);
    const banco = ok(await laura.c.from("accounts").insert({ owner_user_id: laura.id, nombre: "Banco T", tipo: "banco", saldo_inicial: 5000000 }).select("id").single()).id;
    const tarjeta = ok(await laura.c.from("accounts").insert({ owner_user_id: laura.id, nombre: "Tarjeta T", tipo: "tarjeta", saldo_inicial: 0 }).select("id").single()).id;
    // Compra con tarjeta: no sale dinero todavía.
    ok(await laura.c.rpc("guardar_movimiento", { p: { owner_user_id: laura.id, tipo: "gasto", monto: 40000, fecha: desde, descripcion: "compra", account_id: tarjeta } }));
    // Pago de la tarjeta desde el banco: esto sí sale.
    ok(await laura.c.rpc("guardar_movimiento", { p: { owner_user_id: laura.id, tipo: "traspaso", monto: 1000000, fecha: desde, descripcion: "pago tarjeta", account_id: banco, to_account_id: tarjeta } }));
    const despues = Number((await resumen(samuel.c)).find((p) => p.user_id === laura.id)!.gastos);
    expect(despues - antes).toBe(1000000);
  });
});
