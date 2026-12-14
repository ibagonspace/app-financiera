// Pruebas contra la base de datos real (Supabase local) de los criterios de
// aceptación sobre privacidad, movimientos compartidos, metas y traspasos.
import { beforeAll, describe, expect, it } from "vitest";
import { crearUsuario, ok, type Cliente } from "./helpers";

const sufijo = Date.now().toString(36);
let samuel: { id: string; c: Cliente };
let laura: { id: string; c: Cliente };
let intruso: { id: string; c: Cliente };
let hogar: string;
let cuentaSamuel: string;
let cuentaLaura: string;
let fondoComun: string;

async function categoria(c: Cliente, nombre: string, ambito: { owner_user_id?: string; household_id?: string }) {
  let q = c.from("categories").select("id").eq("nombre", nombre);
  q = ambito.owner_user_id ? q.eq("owner_user_id", ambito.owner_user_id) : q.eq("household_id", ambito.household_id!);
  return ok(await q.single()).id as string;
}

beforeAll(async () => {
  samuel = await crearUsuario(`samuel.${sufijo}@prueba.local`, "Samuel");
  laura = await crearUsuario(`laura.${sufijo}@prueba.local`, "Laura");
  intruso = await crearUsuario(`otro.${sufijo}@prueba.local`, "Otro");

  hogar = ok(await samuel.c.rpc("crear_hogar", { p_nombre: "Nuestro hogar" })) as string;
  const token = ok(await samuel.c.rpc("crear_invitacion", { p_email: `laura.${sufijo}@prueba.local` })) as string;

  // Un tercero no puede usar la invitación de Laura.
  const robo = await intruso.c.rpc("aceptar_invitacion", { p_token: token });
  expect(robo.error?.message).toMatch(/otro correo/);

  ok(await laura.c.rpc("aceptar_invitacion", { p_token: token }));

  // La invitación es de un solo uso.
  const reuso = await laura.c.rpc("aceptar_invitacion", { p_token: token });
  expect(reuso.error).toBeTruthy();

  cuentaSamuel = ok(await samuel.c.from("accounts").select("id").eq("owner_user_id", samuel.id).single()).id;
  cuentaLaura = ok(await laura.c.from("accounts").select("id").eq("owner_user_id", laura.id).single()).id;
  fondoComun = ok(await samuel.c.from("accounts").select("id").eq("household_id", hogar).single()).id;
}, 60_000);

describe("espacio compartido", () => {
  it("no admite un tercer miembro", async () => {
    const tok = await samuel.c.rpc("crear_invitacion", { p_email: `otro.${sufijo}@prueba.local` });
    expect(tok.error?.message).toMatch(/dos miembros/);
  });

  it("un extraño no ve nada del hogar", async () => {
    const h = ok(await intruso.c.from("households").select("*"));
    expect(h).toHaveLength(0);
    const cuentas = ok(await intruso.c.from("accounts").select("*").eq("household_id", hogar));
    expect(cuentas).toHaveLength(0);
  });
});

describe("criterio 1, 2 y 11: movimientos personales privados", () => {
  let gastoSamuel: string;

  beforeAll(async () => {
    const cat = await categoria(samuel.c, "Transporte", { owner_user_id: samuel.id });
    gastoSamuel = ok(
      await samuel.c.from("transactions").insert({
        owner_user_id: samuel.id, tipo: "gasto", monto: 1_200_000, fecha: "2026-12-01",
        descripcion: "Taxi", account_id: cuentaSamuel, category_id: cat,
      }).select("id").single(),
    ).id;
  });

  it("Samuel ve su gasto", async () => {
    const r = ok(await samuel.c.from("transactions").select("id").eq("id", gastoSamuel));
    expect(r).toHaveLength(1);
  });

  it("Laura no lo ve, ni pidiéndolo por id directo a la API", async () => {
    const r = ok(await laura.c.from("transactions").select("*").eq("id", gastoSamuel));
    expect(r).toHaveLength(0);
    const cuentas = ok(await laura.c.from("accounts").select("*").eq("id", cuentaSamuel));
    expect(cuentas).toHaveLength(0);
    const saldo = ok(await laura.c.from("v_saldos_cuenta").select("*").eq("account_id", cuentaSamuel));
    expect(saldo).toHaveLength(0);
  });

  it("Laura no puede modificarlo ni borrarlo", async () => {
    const u = ok(await laura.c.from("transactions").update({ monto: 1 }).eq("id", gastoSamuel).select());
    expect(u).toHaveLength(0);
    const d = ok(await laura.c.from("transactions").delete().eq("id", gastoSamuel).select());
    expect(d).toHaveLength(0);
    const sigue = ok(await samuel.c.from("transactions").select("monto").eq("id", gastoSamuel).single());
    expect(sigue.monto).toBe(1_200_000);
  });

  it("Laura no puede crear movimientos a nombre de Samuel", async () => {
    const r = await laura.c.from("transactions").insert({
      owner_user_id: samuel.id, tipo: "gasto", monto: 100, fecha: "2026-12-01",
      descripcion: "Falso", account_id: cuentaSamuel,
    });
    expect(r.error).toBeTruthy();
  });

  it("Laura no puede usar la cuenta de Samuel en sus movimientos", async () => {
    const r = await laura.c.from("transactions").insert({
      owner_user_id: laura.id, tipo: "gasto", monto: 100, fecha: "2026-12-01",
      descripcion: "Con cuenta ajena", account_id: cuentaSamuel,
    });
    expect(r.error).toBeTruthy();
  });

  it("Laura gestiona su propio flujo", async () => {
    const r = await laura.c.from("transactions").insert({
      owner_user_id: laura.id, tipo: "ingreso", monto: 250_000_000, fecha: "2026-12-01",
      descripcion: "Salario", account_id: cuentaLaura, naturaleza: "fijo",
    });
    expect(r.error).toBeNull();
    const s = ok(await laura.c.from("v_saldos_cuenta").select("saldo").eq("account_id", cuentaLaura).single());
    expect(s.saldo).toBe(250_000_000);
  });

  it("el historial de cambios personal tampoco es visible para el otro", async () => {
    const h = ok(await laura.c.from("audit_log").select("*").eq("registro_id", gastoSamuel));
    expect(h).toHaveLength(0);
    const propio = ok(await samuel.c.from("audit_log").select("*").eq("registro_id", gastoSamuel));
    expect(propio.length).toBeGreaterThan(0);
  });
});

describe("criterio 3: movimientos compartidos", () => {
  let gastoComun: string;

  it("crear un gasto compartido con reparto", async () => {
    const cat = await categoria(samuel.c, "Vivienda", { household_id: hogar });
    // Sin reparto explícito usa el porcentaje de cada miembro (50/50).
    gastoComun = ok(
      await samuel.c.rpc("guardar_movimiento", {
        p: {
          household_id: hogar, tipo: "gasto", monto: 130_000_000, fecha: "2026-12-05",
          descripcion: "Arriendo", account_id: fondoComun, category_id: cat, pagado_por: samuel.id,
        },
      }),
    ) as string;
    const splits = ok(await laura.c.from("transaction_splits").select("user_id, monto").eq("transaction_id", gastoComun));
    expect(splits.map((s) => s.monto)).toEqual([65_000_000, 65_000_000]);
  });

  it("un gasto compartido sin reparto se rechaza si se inserta suelto", async () => {
    const r = await samuel.c.from("transactions").insert({
      household_id: hogar, tipo: "gasto", monto: 5_000, fecha: "2026-12-05",
      descripcion: "Sin reparto", account_id: fondoComun,
    });
    expect(r.error?.message).toMatch(/reparto/);
  });

  it("reparto personalizado 70/30", async () => {
    const id = ok(await laura.c.rpc("guardar_movimiento", {
      p: { household_id: hogar, tipo: "gasto", monto: 1_000_000, fecha: "2026-12-06", descripcion: "Mercado", account_id: fondoComun },
      p_reparto: [{ user_id: samuel.id, monto: 700_000 }, { user_id: laura.id, monto: 300_000 }],
    })) as string;
    const mal = await laura.c.rpc("guardar_movimiento", {
      p: { monto: 2_000_000 }, p_id: id,
      p_reparto: [{ user_id: samuel.id, monto: 700_000 }, { user_id: laura.id, monto: 300_000 }],
    });
    expect(mal.error?.message).toMatch(/reparto/);
    const sigue = ok(await laura.c.from("transactions").select("monto").eq("id", id).single());
    expect(sigue.monto).toBe(1_000_000);
    // Limpieza para no afectar los totales de las demás pruebas.
    ok(await laura.c.from("transactions").delete().eq("id", id));
  });

  it("ambos lo ven y Laura puede editarlo", async () => {
    const v = ok(await laura.c.from("transactions").select("id, pagado_por").eq("id", gastoComun));
    expect(v).toHaveLength(1);
    expect(v[0].pagado_por).toBe(samuel.id);
    const u = ok(await laura.c.from("transactions").update({ notas: "Pagado el 5" }).eq("id", gastoComun).select());
    expect(u).toHaveLength(1);
  });

  it("rechaza un reparto que no suma el monto", async () => {
    const r = await laura.c.from("transaction_splits").update({ monto: 1 }).eq("transaction_id", gastoComun).eq("user_id", laura.id);
    expect(r.error?.message).toMatch(/reparto/);
  });

  it("no se puede pasar un gasto compartido a personal", async () => {
    const r = await laura.c.from("transactions").update({ household_id: null, owner_user_id: laura.id }).eq("id", gastoComun);
    expect(r.error).toBeTruthy();
  });
});

describe("criterios 4, 5, 6 y 7: metas, aportes y traspasos", () => {
  let meta: string;
  let cuentaMeta: string;

  it("ambos pueden crear metas compartidas", async () => {
    cuentaMeta = ok(
      await laura.c.from("accounts").insert({ household_id: hogar, nombre: "Ahorro independencia", tipo: "meta" }).select("id").single(),
    ).id;
    meta = ok(
      await laura.c.from("goals").insert({
        household_id: hogar, nombre: "Independizarnos", monto_objetivo: 1_000_000_000,
        account_id: cuentaMeta, es_independencia: true, fecha_limite: "2027-12-31",
      }).select("id").single(),
    ).id;
    ok(await laura.c.from("goal_members").insert([
      { goal_id: meta, user_id: samuel.id, porcentaje: 60 },
      { goal_id: meta, user_id: laura.id, porcentaje: 40 },
    ]));
  });

  it("un aporte es un traspaso: no duplica ingresos ni gastos", async () => {
    // Samuel tiene 0 en su cuenta personal; primero recibe su sueldo.
    ok(await samuel.c.from("transactions").insert({
      owner_user_id: samuel.id, tipo: "ingreso", monto: 300_000_000, fecha: "2026-12-01",
      descripcion: "Salario", account_id: cuentaSamuel,
    }));
    const r = await samuel.c.from("transactions").insert({
      household_id: hogar, tipo: "traspaso", monto: 60_000_000, fecha: "2026-12-02",
      descripcion: "Aporte meta", account_id: cuentaSamuel, to_account_id: cuentaMeta, pagado_por: samuel.id,
    });
    expect(r.error).toBeNull();
    ok(await laura.c.from("transactions").insert({
      household_id: hogar, tipo: "traspaso", monto: 40_000_000, fecha: "2026-12-02",
      descripcion: "Aporte meta", account_id: cuentaLaura, to_account_id: cuentaMeta, pagado_por: laura.id,
    }));

    // Saldo de Samuel: 300M ingreso - 1.2M taxi - 60M aporte
    const s = ok(await samuel.c.from("v_saldos_cuenta").select("saldo").eq("account_id", cuentaSamuel).single());
    expect(s.saldo).toBe(300_000_000 - 1_200_000 - 60_000_000);

    // Los traspasos no aparecen como ingresos ni gastos del hogar.
    const movs = ok(await samuel.c.from("transactions").select("tipo, monto").eq("household_id", hogar));
    const ingresos = movs.filter((m) => m.tipo === "ingreso").reduce((a, m) => a + m.monto, 0);
    const gastos = movs.filter((m) => m.tipo === "gasto").reduce((a, m) => a + m.monto, 0);
    expect(ingresos).toBe(0);
    expect(gastos).toBe(130_000_000);
  });

  it("el progreso conjunto refleja los aportes individuales", async () => {
    const m = ok(await laura.c.from("v_metas").select("acumulado, pendiente").eq("id", meta).single());
    expect(m.acumulado).toBe(100_000_000);
    expect(m.pendiente).toBe(900_000_000);
    const aportes = ok(await laura.c.from("v_aportes_meta").select("user_id, aportado").eq("goal_id", meta));
    const porPersona = Object.fromEntries(aportes.map((a) => [a.user_id, a.aportado]));
    expect(porPersona[samuel.id]).toBe(60_000_000);
    expect(porPersona[laura.id]).toBe(40_000_000);
  });

  it("Laura ve el aporte de Samuel pero no su cuenta de origen", async () => {
    const c = ok(await laura.c.from("accounts").select("*").eq("id", cuentaSamuel));
    expect(c).toHaveLength(0);
  });

  it("Laura no puede sacar dinero de la cuenta de Samuel hacia lo compartido", async () => {
    const r = await laura.c.from("transactions").insert({
      household_id: hogar, tipo: "traspaso", monto: 1_000, fecha: "2026-12-02",
      descripcion: "Robo", account_id: cuentaSamuel, to_account_id: cuentaMeta, pagado_por: laura.id,
    });
    expect(r.error).toBeTruthy();
    const r2 = await laura.c.from("transactions").insert({
      household_id: hogar, tipo: "traspaso", monto: 1_000, fecha: "2026-12-02",
      descripcion: "Robo 2", account_id: cuentaSamuel, to_account_id: cuentaMeta, pagado_por: samuel.id,
    });
    // Laura puede declarar a Samuel como aportante solo si la cuenta es de él;
    // pero RLS de lectura de la cuenta no aplica al trigger, así que el
    // control real es que solo el dueño crea traspasos desde su cuenta.
    expect(r2.error).toBeTruthy();
  });
});

describe("recurrentes sin duplicados", () => {
  it("generar dos veces no duplica y reparte 50/50", async () => {
    const cat = await categoria(samuel.c, "Servicios", { household_id: hogar });
    const regla = ok(
      await samuel.c.from("recurring_rules").insert({
        household_id: hogar, tipo: "gasto", descripcion: "Internet", monto: 12_500_000,
        account_id: fondoComun, category_id: cat, frecuencia: "mensual", fecha_inicio: "2026-10-31",
      }).select("id").single(),
    ).id;
    const n1 = ok(await samuel.c.rpc("generar_recurrentes", { p_hasta: "2026-12-31" }));
    const n2 = ok(await laura.c.rpc("generar_recurrentes", { p_hasta: "2026-12-31" }));
    expect(n1).toBe(3); // 31-oct, 30-nov, 31-dic
    expect(n2).toBe(0);
    const movs = ok(await samuel.c.from("transactions").select("id, fecha").eq("recurring_rule_id", regla).order("fecha"));
    expect(movs.map((m) => m.fecha)).toEqual(["2026-10-31", "2026-11-30", "2026-12-31"]);
    const splits = ok(await samuel.c.from("transaction_splits").select("monto").eq("transaction_id", movs[0].id));
    expect(splits.map((s) => s.monto).sort()).toEqual([6_250_000, 6_250_000]);
  });
});
