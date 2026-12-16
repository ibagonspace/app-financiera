// Presupuesto total del hogar: cada uno ve solo totales de su pareja, y solo
// si ella decidió compartirlos.
import { beforeAll, describe, expect, it } from "vitest";
import { compartirMisTotales, type Contexto } from "../../src/lib/nucleo";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36) + "rh";
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let intruso: { id: string; c: Cliente };
let hogar: string;
const hoy = new Date().toISOString().slice(0, 10);
const desde = hoy.slice(0, 8) + "01";
const hasta = hoy.slice(0, 8) + "28";

const ctxDe = (u: { id: string }) => ({ userId: u.id, hogar: { id: hogar, nombre: "Hogar" } }) as unknown as Contexto;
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
  it("sin compartir: cada uno ve sus totales y de la pareja solo el nombre", async () => {
    const r = await resumen(samuel.c);
    expect(r).toHaveLength(2);
    const yo = r.find((p) => p.user_id === samuel.id)!;
    const ella = r.find((p) => p.user_id === laura.id)!;
    expect(Number(yo.disponible)).toBe(200000);
    expect(Number(yo.ingresos)).toBe(800000);
    expect(Number(yo.gastos)).toBe(100000);
    expect(yo.comparte_saldo).toBe(false);
    expect(ella.nombre).toBe("Laura");
    expect(ella.disponible).toBeNull();
    expect(ella.ingresos).toBeNull();
  });

  it("al compartir, la pareja ve solo los totales; al quitarlo deja de verlos", async () => {
    await compartirMisTotales(laura.c, ctxDe(laura), true);
    await compartirMisTotales(laura.c, ctxDe(laura), true); // dos veces no falla
    let ella = (await resumen(samuel.c)).find((p) => p.user_id === laura.id)!;
    expect(Number(ella.disponible)).toBe(200000);
    expect(Number(ella.ingresos)).toBe(200000);
    expect(Number(ella.gastos)).toBe(0);
    // Sus cuentas siguen privadas.
    const ctas = ok(await samuel.c.from("accounts").select("id").eq("owner_user_id", laura.id));
    expect(ctas).toHaveLength(0);
    await compartirMisTotales(laura.c, ctxDe(laura), false);
    ella = (await resumen(samuel.c)).find((p) => p.user_id === laura.id)!;
    expect(ella.disponible).toBeNull();
  });

  it("alguien de fuera del hogar no recibe nada", async () => {
    expect(await resumen(intruso.c)).toHaveLength(0);
  });

  it("nadie puede compartir en nombre de otro", async () => {
    const r = await samuel.c.from("sharing_grants").insert({ owner_user_id: laura.id, household_id: hogar, tipo: "saldo_total" });
    expect(r.error).toBeTruthy();
  });
});
