// Registro automático desde avisos del banco (atajo del iPhone).
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { ANON, URL, crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36) + "av";
let samuel: { id: string; c: Cliente };
let otro: { id: string; c: Cliente };
let cuenta: string;
let clave: string;
// El atajo llama sin sesión, solo con la clave publicable.
const atajo = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const aviso = (texto: string, k = clave) => atajo.rpc("registrar_desde_aviso", { p_clave: k, p_texto: texto });
const SMS = "DAVIbank : Compra recurrente en APPLE.COM/BILL por 12,900 con tu tarjeta Clasica 2026/12/15 22:57:56";

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  otro = await crearUsuario(`otro.${sufijo}@prueba.local`, "Otro");
  cuenta = ok(await samuel.c.from("accounts").insert({ owner_user_id: samuel.id, nombre: "davibank", tipo: "banco", saldo_inicial: 0 }).select("id").single()).id;
  clave = ok(await samuel.c.rpc("crear_clave_aviso", { p_cuenta: cuenta })) as string;
}, 60_000);

describe("avisos del banco", () => {
  it("guarda una compra de Davibank como gasto de la cuenta elegida", async () => {
    const r = ok(await aviso(SMS)) as { estado: string; monto: number };
    expect(r.estado).toBe("guardado");
    const t = ok(await samuel.c.from("transactions").select("tipo, monto, fecha, descripcion, account_id").eq("account_id", cuenta).single());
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

  it("ignora devoluciones y dinero recibido", async () => {
    expect((ok(await aviso("Recibiste una devolución de DLO UBER*RIDES por $9.952,00")) as { estado: string }).estado).toBe("ignorado");
    expect((ok(await aviso("Recibiste 200.000,00 en tu cuenta. Te llegó dinero")) as { estado: string }).estado).toBe("ignorado");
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
