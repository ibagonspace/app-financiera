// Escrituras con sus reglas de negocio, iguales para la web y la app iOS.
// Cada función devuelve { error } con un mensaje para la persona, o { id }.
// Las reglas críticas (privacidad, saldos, repartos) las vuelve a aplicar la
// base de datos; aquí solo se arma lo que se envía y se dan mensajes claros.
import { aCentavos, repartir } from "../finanzas";
import type { Frecuencia } from "../finanzas";
import { hoyISO } from "./fechas";
import type { Cliente, Contexto, Espacio } from "./tipos";

export type Resultado = { error?: string; id?: string; conflicto?: boolean };

/** Lee un monto escrito ("1.300.000", "45000,50"). null si no es válido o no es mayor que cero. */
export function leerMonto(texto: string | null | undefined, permitirCero = false): number | null {
  if (!texto?.trim()) return permitirCero ? 0 : null;
  try {
    const n = aCentavos(texto);
    return n > 0 || (permitirCero && n === 0) ? n : null;
  } catch {
    return null;
  }
}

const ambitoNuevo = (ctx: Contexto, compartido: boolean) =>
  compartido ? { household_id: ctx.hogar!.id } : { owner_user_id: ctx.userId };

/** Un error de la base que significa "esta operación ya se había hecho" (reintento). */
const esDuplicado = (e: { code?: string } | null) => e?.code === "23505";

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------
export type TipoMov = "ingreso" | "gasto" | "traspaso";

export interface EntradaMovimiento {
  /** Id del movimiento a editar (null para uno nuevo). */
  id?: string | null;
  espacio: Espacio;
  tipo: TipoMov;
  monto: number;
  fecha: string;
  descripcion: string;
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  naturaleza: "fijo" | "variable" | "extraordinario";
  metodo_pago?: string | null;
  pagado_por?: string | null;
  notas?: string | null;
  /** Reparto personalizado de un gasto compartido: % del primer miembro. */
  reparto_pct?: number | null;
  /** Si se repite: crea una regla recurrente en vez de un movimiento suelto. */
  frecuencia?: Frecuencia | null;
}

export interface OpcionesSync {
  /** Id generado en el dispositivo para un alta (reintentos sin duplicar). */
  idCliente?: string;
  /** actualizado_en de la versión que se editó (detecta cambios de la pareja). */
  baseActualizadoEn?: string;
}

export async function guardarMovimiento(sb: Cliente, ctx: Contexto, d: EntradaMovimiento, sync: OpcionesSync = {}): Promise<Resultado> {
  if (!(Number.isSafeInteger(d.monto) && d.monto > 0)) return { error: "Escribe un monto válido mayor que cero (ej. 125.000)" };
  if (!d.descripcion.trim()) return { error: "Escribe una descripción" };
  if (!d.account_id) return { error: "Elige una cuenta" };
  if (d.tipo === "traspaso" && !d.to_account_id) return { error: "Elige la cuenta de destino" };
  if (d.tipo === "traspaso" && d.to_account_id === d.account_id) return { error: "Las cuentas de origen y destino deben ser distintas" };
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return { error: "Aún no tienes espacio compartido" };

  const p: Record<string, unknown> = {
    tipo: d.tipo, monto: d.monto, fecha: d.fecha, descripcion: d.descripcion.trim(),
    account_id: d.account_id, to_account_id: d.tipo === "traspaso" ? d.to_account_id : "",
    category_id: d.tipo === "traspaso" ? "" : d.category_id ?? "",
    naturaleza: d.naturaleza, metodo_pago: d.metodo_pago ?? "", notas: d.notas ?? "",
    pagado_por: compartido ? d.pagado_por ?? ctx.userId : ctx.userId,
  };
  if (!d.id) {
    Object.assign(p, ambitoNuevo(ctx, compartido));
    if (sync.idCliente) p.id = sync.idCliente;
  } else if (sync.baseActualizadoEn) {
    p.base_actualizado_en = sync.baseActualizadoEn;
  }

  let reparto: { user_id: string; monto: number }[] | null = null;
  if (compartido && d.tipo === "gasto" && d.reparto_pct !== null && d.reparto_pct !== undefined) {
    const pct = d.reparto_pct;
    if (!(pct >= 0 && pct <= 100)) return { error: "El porcentaje del reparto debe estar entre 0 y 100" };
    const [a, b] = ctx.miembros;
    if (!b) return { error: "El reparto personalizado necesita a los dos miembros" };
    const partes = repartir(d.monto, [pct, 100 - pct]);
    reparto = [{ user_id: a.user_id, monto: partes[0] }, { user_id: b.user_id, monto: partes[1] }];
  }

  if (!d.id && d.frecuencia && d.tipo !== "traspaso") {
    const { error } = await sb.from("recurring_rules").insert({
      ...(sync.idCliente ? { id: sync.idCliente } : {}),
      owner_user_id: compartido ? null : ctx.userId,
      household_id: compartido ? ctx.hogar!.id : null,
      tipo: d.tipo, descripcion: d.descripcion.trim(), monto: d.monto, account_id: d.account_id,
      category_id: d.category_id || null, naturaleza: d.naturaleza, metodo_pago: d.metodo_pago || null,
      pagado_por: compartido ? d.pagado_por ?? ctx.userId : ctx.userId,
      frecuencia: d.frecuencia, fecha_inicio: d.fecha,
    });
    if (error && !esDuplicado(error)) return { error: `No se guardó: ${error.message}` };
    const g = await sb.rpc("generar_recurrentes", { p_hasta: hoyISO() });
    if (g.error) return { error: `La regla se guardó, pero no se generaron los movimientos: ${g.error.message}` };
    return { id: sync.idCliente };
  }
  const { data, error } = await sb.rpc("guardar_movimiento", { p, p_id: d.id || null, p_reparto: reparto });
  if (error) {
    if (error.message.includes("CONFLICTO")) {
      return { conflicto: true, error: "Tu pareja cambió este movimiento mientras tanto; revisa la versión actual." };
    }
    return { error: `No se guardó: ${error.message}` };
  }
  return { id: data as string };
}

export async function borrarMovimiento(sb: Cliente, id: string, opciones: { siYaNoExisteEsOk?: boolean } = {}): Promise<Resultado> {
  const { data, error } = await sb.from("transactions").delete().eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data?.length && !opciones.siYaNoExisteEsOk) return { error: "No se pudo borrar" };
  return { id };
}

// ---------------------------------------------------------------------------
// Pagos programados (suscripciones, servicios, cuentas por pagar)
// ---------------------------------------------------------------------------
export interface EntradaPagoProgramado {
  espacio: Espacio;
  descripcion: string;
  monto: number;
  frecuencia: Frecuencia | "una_vez";
  fecha: string;
  cuenta: string;
  categoria?: string | null;
}

/**
 * Queda como regla recurrente; la app registra el gasto en cada fecha, sin
 * duplicarlo. "Una sola vez" es una regla que empieza y termina el mismo día.
 */
export async function crearPagoProgramado(sb: Cliente, ctx: Contexto, d: EntradaPagoProgramado): Promise<Resultado> {
  if (!(d.monto > 0)) return { error: "Escribe un valor válido" };
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return { error: "Aún no tienes espacio compartido" };
  const unaVez = d.frecuencia === "una_vez";
  const { error } = await sb.from("recurring_rules").insert({
    owner_user_id: compartido ? null : ctx.userId,
    household_id: compartido ? ctx.hogar!.id : null,
    tipo: "gasto", descripcion: d.descripcion.trim(), monto: d.monto, account_id: d.cuenta,
    category_id: d.categoria || null, naturaleza: "fijo", pagado_por: ctx.userId,
    frecuencia: unaVez ? "mensual" : d.frecuencia, fecha_inicio: d.fecha, fecha_fin: unaVez ? d.fecha : null,
  });
  if (error) return { error: `No se guardó: ${error.message}` };
  // Si la fecha ya pasó o es hoy, se registra de una vez.
  if (d.fecha <= hoyISO()) {
    const g = await sb.rpc("generar_recurrentes", { p_hasta: hoyISO() });
    if (g.error) return { error: `El pago se programó, pero no se registró el de hoy: ${g.error.message}` };
  }
  return {};
}

export async function pausarRecurrente(sb: Cliente, id: string): Promise<Resultado> {
  const { error } = await sb.from("recurring_rules").update({ activa: false }).eq("id", id);
  return error ? { error: error.message } : { id };
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------
export interface EntradaMeta {
  espacio: Espacio;
  nombre: string;
  descripcion?: string | null;
  objetivo: number | null;
  fecha_limite?: string | null;
  /** % del primer miembro en una meta compartida (por defecto 50). */
  pct_primero?: number | null;
  es_independencia?: boolean;
}

/**
 * Crea la cuenta de la meta, la meta y el reparto. Con ids del dispositivo
 * se puede reintentar sin duplicar nada (cada paso reconoce lo ya creado).
 */
export async function crearMeta(sb: Cliente, ctx: Contexto, d: EntradaMeta, ids: { cuenta?: string; meta?: string } = {}): Promise<Resultado> {
  if (!d.nombre.trim()) return { error: "Escribe el nombre de la meta" };
  if (!d.objetivo || !(d.objetivo > 0)) return { error: "Escribe una cantidad objetivo válida" };
  const fecha = d.fecha_limite?.trim() || null;
  if (fecha && fecha < hoyISO()) return { error: "La fecha límite ya pasó" };
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return { error: "Aún no tienes espacio compartido" };
  const pct = d.pct_primero ?? 50;
  if (compartido && ctx.miembros.length === 2 && !(pct >= 0 && pct <= 100)) return { error: "El porcentaje debe estar entre 0 y 100" };
  const ambito = ambitoNuevo(ctx, compartido);

  const { data: cuenta, error: e1 } = await sb.from("accounts")
    .insert({ ...(ids.cuenta ? { id: ids.cuenta } : {}), ...ambito, nombre: `Meta: ${d.nombre.trim()}`, tipo: "meta" }).select("id").single();
  if (e1 && !(ids.cuenta && esDuplicado(e1))) return { error: `No se guardó: ${e1.message}` };
  const cuentaId = (cuenta?.id as string | undefined) ?? ids.cuenta!;
  const { data: meta, error: e2 } = await sb.from("goals").insert({
    ...(ids.meta ? { id: ids.meta } : {}),
    ...ambito, nombre: d.nombre.trim(), descripcion: d.descripcion?.trim() || null, monto_objetivo: d.objetivo,
    fecha_limite: fecha, account_id: cuentaId, es_independencia: compartido && !!d.es_independencia,
  }).select("id").single();
  if (e2 && !(ids.meta && esDuplicado(e2))) {
    await sb.from("accounts").delete().eq("id", cuentaId);
    return { error: `No se guardó: ${e2.message}` };
  }
  const metaId = (meta?.id as string | undefined) ?? ids.meta!;
  if (compartido && ctx.miembros.length === 2) {
    const { error } = await sb.from("goal_members").upsert([
      { goal_id: metaId, user_id: ctx.miembros[0].user_id, porcentaje: pct },
      { goal_id: metaId, user_id: ctx.miembros[1].user_id, porcentaje: 100 - pct },
    ]);
    if (error) return { error: `La meta se creó, pero no el reparto: ${error.message}` };
  }
  if (compartido && d.es_independencia) {
    await sb.from("independence_plans").update({ goal_id: metaId, fecha_objetivo: fecha }).eq("household_id", ctx.hogar!.id);
  }
  return { id: metaId };
}

export interface EntradaAporte {
  goal_id: string;
  /** Cuenta de donde sale (aporte) o a donde vuelve (retiro). */
  desde: string;
  monto: number;
  fecha: string;
  retiro?: boolean;
}

/** Aportar o retirar de una meta es un traspaso: no cuenta como ingreso ni gasto. */
export async function aportarMeta(sb: Cliente, ctx: Contexto, d: EntradaAporte, sync: OpcionesSync = {}): Promise<Resultado> {
  if (!(d.monto > 0)) return { error: "Escribe un monto válido" };
  const { data: meta } = await sb.from("goals").select("id, nombre, account_id, owner_user_id, household_id").eq("id", d.goal_id).single();
  if (!meta) return { error: "Meta no encontrada" };
  const p: Record<string, unknown> = {
    tipo: "traspaso", monto: d.monto, fecha: d.fecha,
    descripcion: `${d.retiro ? "Retiro de" : "Aporte a"} ${meta.nombre}`,
    account_id: d.retiro ? meta.account_id : d.desde,
    to_account_id: d.retiro ? d.desde : meta.account_id,
    pagado_por: ctx.userId,
    ...(meta.household_id ? { household_id: meta.household_id } : { owner_user_id: ctx.userId }),
    ...(sync.idCliente ? { id: sync.idCliente } : {}),
  };
  const { data, error } = await sb.rpc("guardar_movimiento", { p });
  if (error) return { error: `No se guardó: ${error.message}` };
  return { id: data as string };
}

export async function archivarMeta(sb: Cliente, id: string): Promise<Resultado> {
  const { error } = await sb.from("goals").update({ archivada: true }).eq("id", id);
  return error ? { error: error.message } : { id };
}

// ---------------------------------------------------------------------------
// Plan de independencia
// ---------------------------------------------------------------------------
export interface PlanGuardado {
  fecha_objetivo: string | null;
  meses_fondo_emergencia: number;
  items: { tipo: "inicial" | "mensual"; concepto: string; monto: number; esencial: boolean }[];
  personas: Record<string, {
    ingresoMensual: number; gastosHoy: number; gastosPersonalesDespues: number; cuotasDeuda: number;
    ahorroExtra: number; ingresoFijoPct: number; aportePct: number;
  }>;
}

export async function guardarPlan(sb: Cliente, ctx: Contexto, plan: PlanGuardado): Promise<Resultado> {
  if (!ctx.hogar) return { error: "Aún no tienes espacio compartido" };
  const { error } = await sb.rpc("guardar_plan", { p: plan });
  return error ? { error: error.message } : {};
}

// ---------------------------------------------------------------------------
// Deudas y tarjetas de crédito
// ---------------------------------------------------------------------------
export interface EntradaDeuda {
  clase: "deuda" | "tarjeta";
  espacio: Espacio;
  nombre: string;
  acreedor?: string | null;
  /** Lo que se debe hoy (null = no válido). */
  saldo: number | null;
  /** Cupo de la tarjeta: undefined = sin cupo, null = no válido. */
  cupo?: number | null;
  cuota: number | null;
  tasa: number;
  dia_pago: number | null | undefined;
  plazo: number | null | undefined;
  vencimiento?: string | null;
  responsable?: string | null;
  notas?: string | null;
}

export async function crearDeuda(sb: Cliente, ctx: Contexto, d: EntradaDeuda): Promise<Resultado> {
  const tarjeta = d.clase === "tarjeta";
  if (!d.nombre.trim()) return { error: "Escribe el nombre de la deuda" };
  if (d.saldo === null) return { error: tarjeta ? "Escribe cuánto debes hoy en la tarjeta (0 si nada)" : "Escribe cuánto debes hoy" };
  if (d.cupo === null) return { error: "El cupo no es válido" };
  if (d.cupo && d.saldo > d.cupo) return { error: "Lo que debes no puede superar el cupo de la tarjeta" };
  if (d.cuota === null) return { error: "La cuota mensual no es válida" };
  if (!(d.tasa >= 0 && d.tasa <= 500)) return { error: "La tasa debe estar entre 0 y 500 % E.A." };
  if (d.dia_pago === undefined) return { error: "El día de pago debe estar entre 1 y 31" };
  if (d.plazo === undefined) return { error: "El plazo debe ser un número de meses entre 1 y 600" };
  const compartida = d.espacio === "compartido";
  if (compartida && !ctx.hogar) return { error: "Aún no tienes espacio compartido" };
  const responsable = compartida && ctx.miembros.some((m) => m.user_id === d.responsable) ? d.responsable! : ctx.userId;
  if (tarjeta) {
    const { error } = await sb.rpc("crear_tarjeta", {
      p_household: compartida ? ctx.hogar!.id : null, p_nombre: d.nombre.trim(), p_acreedor: d.acreedor ?? "",
      p_deuda_actual: d.saldo, p_cupo: d.cupo ?? null, p_tasa_ea: d.tasa, p_cuota: d.cuota, p_dia_pago: d.dia_pago,
      p_responsable: responsable, p_notas: d.notas || null,
    });
    return error ? { error: `No se guardó la tarjeta: ${error.message}` } : {};
  }
  const { error } = await sb.from("debts").insert({
    ...ambitoNuevo(ctx, compartida),
    nombre: d.nombre.trim(), acreedor: d.acreedor ?? "", saldo_inicial: d.saldo, tasa_ea: d.tasa, cuota_mensual: d.cuota,
    dia_pago: d.dia_pago, plazo_meses: d.plazo, fecha_vencimiento: d.vencimiento?.trim() || null,
    responsable, notas: d.notas || null,
  });
  return error ? { error: `No se guardó: ${error.message}` } : {};
}

/** Pago de una deuda: gasto real + capital e intereses, guardados juntos. */
export async function pagarDeuda(sb: Cliente, d: { deuda: string; cuenta: string; monto: number | null; interes: number | null; fecha: string }): Promise<Resultado> {
  if (!d.monto) return { error: "Escribe un valor de pago válido" };
  if (d.interes === null) return { error: "Los intereses no son válidos" };
  const { error } = await sb.rpc("registrar_pago_deuda", {
    p_deuda: d.deuda, p_monto: d.monto, p_interes: d.interes, p_fecha: d.fecha, p_cuenta: d.cuenta,
  });
  return error ? { error: `No se guardó el pago: ${error.message}` } : {};
}

export async function archivarDeuda(sb: Cliente, id: string): Promise<Resultado> {
  const { error } = await sb.from("debts").update({ archivada: true }).eq("id", id);
  return error ? { error: error.message } : { id };
}

/** Compra con tarjeta: gasto normal desde la cuenta de la tarjeta (sube la deuda). */
export async function comprarConTarjeta(sb: Cliente, d: { deuda: string; monto: number | null; descripcion: string; categoria: string; fecha: string }): Promise<Resultado> {
  if (!d.monto) return { error: "Escribe un valor de compra válido" };
  const { data: t, error: e1 } = await sb.from("debts").select("account_id, owner_user_id, household_id").eq("id", d.deuda).single();
  if (e1 || !t?.account_id) return { error: "Tarjeta no encontrada" };
  const { error } = await sb.rpc("guardar_movimiento", { p: {
    owner_user_id: t.owner_user_id, household_id: t.household_id, tipo: "gasto", monto: d.monto,
    fecha: d.fecha, descripcion: d.descripcion.trim(), account_id: t.account_id,
    category_id: d.categoria, metodo_pago: "credito",
  } });
  return error ? { error: `No se guardó la compra: ${error.message}` } : {};
}

/** Pago de tarjeta: traspaso desde una cuenta hacia la tarjeta (no es un gasto nuevo). */
export async function pagarTarjeta(sb: Cliente, d: { deuda: string; cuenta: string; monto: number | null; fecha: string }): Promise<Resultado> {
  if (!d.monto) return { error: "Escribe un valor de pago válido" };
  const { error } = await sb.rpc("pagar_tarjeta", { p_deuda: d.deuda, p_monto: d.monto, p_fecha: d.fecha, p_cuenta: d.cuenta });
  return error ? { error: `No se guardó el pago: ${error.message}` } : {};
}

/** Intereses o cuota de manejo que cobró el banco: gasto desde la tarjeta. */
export async function cargarInteresTarjeta(sb: Cliente, d: { deuda: string; monto: number | null; concepto: "Intereses" | "Cuota de manejo"; fecha: string }): Promise<Resultado> {
  if (!d.monto) return { error: "Escribe un valor válido" };
  const { error } = await sb.rpc("cargar_interes_tarjeta", { p_deuda: d.deuda, p_monto: d.monto, p_fecha: d.fecha, p_concepto: d.concepto });
  return error ? { error: `No se guardó: ${error.message}` } : {};
}

// ---------------------------------------------------------------------------
// Cuentas
// ---------------------------------------------------------------------------
export async function crearCuenta(sb: Cliente, ctx: Contexto, d: { espacio: Espacio; nombre: string; tipo: "efectivo" | "banco" | "ahorro" | "otra"; saldo_inicial: number }): Promise<Resultado> {
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return { error: "sin-hogar" };
  const { error } = await sb.from("accounts").insert({
    owner_user_id: compartido ? null : ctx.userId,
    household_id: compartido ? ctx.hogar!.id : null,
    nombre: d.nombre.trim(), tipo: d.tipo, saldo_inicial: d.saldo_inicial,
  });
  return error ? { error: error.message } : {};
}

/** Saldo inicial de una cuenta: puede ser negativo ("-50.000"). null si no es válido. */
export function leerSaldo(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return 0;
  try {
    return t.startsWith("-") ? -aCentavos(t.slice(1)) : aCentavos(t);
  } catch {
    return null;
  }
}

export async function archivarCuenta(sb: Cliente, id: string): Promise<Resultado> {
  const { error } = await sb.from("accounts").update({ archivada: true }).eq("id", id);
  return error ? { error: error.message } : { id };
}

// ---------------------------------------------------------------------------
// Configuración: perfil, hogar, invitación, reparto y categorías
// ---------------------------------------------------------------------------
export async function guardarPerfil(sb: Cliente, ctx: Contexto, nombre: string): Promise<Resultado> {
  const n = nombre.trim();
  if (!n || n.length > 60) return { error: "Nombre inválido" };
  const { error } = await sb.from("profiles").update({ nombre: n, actualizado_en: new Date().toISOString() }).eq("id", ctx.userId);
  return error ? { error: error.message } : {};
}

export async function crearHogar(sb: Cliente, nombre: string): Promise<Resultado> {
  const n = nombre.trim();
  if (!n || n.length > 80) return { error: "Escribe un nombre" };
  const { error } = await sb.rpc("crear_hogar", { p_nombre: n });
  return error ? { error: error.message } : {};
}

/** Devuelve el token de la invitación (se muestra una sola vez). */
export async function crearInvitacion(sb: Cliente, email: string): Promise<Resultado & { token?: string }> {
  const { data, error } = await sb.rpc("crear_invitacion", { p_email: email.trim() });
  return error ? { error: error.message } : { token: data as string };
}

export async function aceptarInvitacion(sb: Cliente, token: string): Promise<Resultado> {
  const { error } = await sb.rpc("aceptar_invitacion", { p_token: token.trim() });
  return error ? { error: error.message } : {};
}

export async function guardarReparto(sb: Cliente, ctx: Contexto, pct: number): Promise<Resultado> {
  if (!(pct >= 0 && pct <= 100)) return { error: "Porcentaje inválido" };
  if (!ctx.hogar || ctx.miembros.length !== 2) return { error: "Faltan miembros" };
  const [a, b] = ctx.miembros;
  const r1 = await sb.from("household_members").update({ porcentaje_aporte: pct }).eq("household_id", ctx.hogar.id).eq("user_id", a.user_id);
  const r2 = await sb.from("household_members").update({ porcentaje_aporte: 100 - pct }).eq("household_id", ctx.hogar.id).eq("user_id", b.user_id);
  if (r1.error || r2.error) return { error: (r1.error ?? r2.error)!.message };
  return {};
}

export async function crearCategoria(sb: Cliente, ctx: Contexto, d: { nombre: string; tipo: "ingreso" | "gasto"; espacio: Espacio; esencial: boolean }): Promise<Resultado> {
  const n = d.nombre.trim();
  if (!n || n.length > 60) return { error: "Categoría inválida" };
  const compartido = d.espacio === "compartido" && ctx.hogar;
  const { error } = await sb.from("categories").insert({
    owner_user_id: compartido ? null : ctx.userId, household_id: compartido ? ctx.hogar!.id : null,
    nombre: n, tipo: d.tipo, esencial: d.esencial,
  });
  if (error) return { error: error.code === "23505" ? "Esa categoría ya existe" : error.message };
  return {};
}
