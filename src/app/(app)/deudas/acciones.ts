"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { aCentavos } from "@/lib/finanzas";

const err = (m: string) => redirect(`/deudas?error=${encodeURIComponent(m)}`);
const dinero = (t: string | undefined, permitirCero = false) => {
  if (!t?.trim()) return permitirCero ? 0 : null;
  try { const n = aCentavos(t); return n > 0 || (permitirCero && n === 0) ? n : null; } catch { return null; }
};
const entero = (t: string | undefined, min: number, max: number) => {
  if (!t?.trim()) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

const Deuda = z.object({
  clase: z.enum(["deuda", "tarjeta"]).default("deuda"),
  cupo: z.string().optional(),
  espacio: z.enum(["personal", "compartido"]),
  nombre: z.string().trim().min(1, "Escribe el nombre de la deuda").max(80),
  acreedor: z.string().trim().max(80).optional(),
  saldo: z.string(),
  tasa: z.string().optional(),
  cuota: z.string().optional(),
  dia_pago: z.string().optional(),
  plazo: z.string().optional(),
  vencimiento: z.string().optional(),
  responsable: z.string().optional(),
  notas: z.string().trim().max(300).optional(),
});

export async function crearDeuda(form: FormData) {
  const r = Deuda.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const d = r.data;
  const tarjeta = d.clase === "tarjeta";
  const saldo = dinero(d.saldo, tarjeta);
  if (saldo === null) return err(tarjeta ? "Escribe cuánto debes hoy en la tarjeta (0 si nada)" : "Escribe cuánto debes hoy");
  const cupo = d.cupo?.trim() ? dinero(d.cupo) : undefined;
  if (cupo === null) return err("El cupo no es válido");
  if (cupo && saldo > cupo) return err("Lo que debes no puede superar el cupo de la tarjeta");
  const cuota = dinero(d.cuota, true);
  if (cuota === null) return err("La cuota mensual no es válida");
  const tasa = d.tasa?.trim() ? Number(d.tasa.replace(",", ".")) : 0;
  if (!(tasa >= 0 && tasa <= 500)) return err("La tasa debe estar entre 0 y 500 % E.A.");
  const dia = entero(d.dia_pago, 1, 31);
  const plazo = entero(d.plazo, 1, 600);
  if (dia === undefined) return err("El día de pago debe estar entre 1 y 31");
  if (plazo === undefined) return err("El plazo debe ser un número de meses entre 1 y 600");

  const ctx = await contexto();
  const compartida = d.espacio === "compartido";
  if (compartida && !ctx.hogar) return err("Aún no tienes espacio compartido");
  const responsable = compartida && ctx.miembros.some((m) => m.user_id === d.responsable) ? d.responsable! : ctx.userId;
  const sb = await supabaseServidor();
  if (tarjeta) {
    const { error } = await sb.rpc("crear_tarjeta", {
      p_household: compartida ? ctx.hogar!.id : null, p_nombre: d.nombre, p_acreedor: d.acreedor ?? "",
      p_deuda_actual: saldo, p_cupo: cupo ?? null, p_tasa_ea: tasa, p_cuota: cuota, p_dia_pago: dia,
      p_responsable: responsable, p_notas: d.notas || null,
    });
    if (error) return err(`No se guardó la tarjeta: ${error.message}`);
    revalidatePath("/", "layout");
    redirect("/deudas?ok=tarjeta");
  }
  const { error } = await sb.from("debts").insert({
    ...(compartida ? { household_id: ctx.hogar!.id } : { owner_user_id: ctx.userId }),
    nombre: d.nombre, acreedor: d.acreedor ?? "", saldo_inicial: saldo, tasa_ea: tasa, cuota_mensual: cuota,
    dia_pago: dia, plazo_meses: plazo, fecha_vencimiento: d.vencimiento?.trim() || null,
    responsable, notas: d.notas || null,
  });
  if (error) return err(`No se guardó: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=deuda");
}

const Pago = z.object({
  deuda: z.uuid(),
  cuenta: z.uuid("Elige de qué cuenta sale el pago"),
  monto: z.string(),
  interes: z.string().optional(),
  fecha: z.iso.date("Fecha inválida"),
});

export async function pagarDeuda(form: FormData) {
  const r = Pago.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const monto = dinero(r.data.monto);
  if (!monto) return err("Escribe un valor de pago válido");
  const interes = dinero(r.data.interes, true);
  if (interes === null) return err("Los intereses no son válidos");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("registrar_pago_deuda", {
    p_deuda: r.data.deuda, p_monto: monto, p_interes: interes, p_fecha: r.data.fecha, p_cuenta: r.data.cuenta,
  });
  if (error) return err(`No se guardó el pago: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=pago");
}

export async function archivarDeuda(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const sb = await supabaseServidor();
  const { error } = await sb.from("debts").update({ archivada: true }).eq("id", id);
  if (error) return err(error.message);
  revalidatePath("/", "layout");
  redirect("/deudas");
}

const Compra = z.object({
  deuda: z.uuid(),
  monto: z.string(),
  descripcion: z.string().trim().min(1, "Escribe qué compraste").max(120),
  categoria: z.uuid("Elige una categoría"),
  fecha: z.iso.date("Fecha inválida"),
});

/** Compra con tarjeta: gasto normal desde la cuenta de la tarjeta (sube la deuda). */
export async function comprarConTarjeta(form: FormData) {
  const r = Compra.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const monto = dinero(r.data.monto);
  if (!monto) return err("Escribe un valor de compra válido");
  const sb = await supabaseServidor();
  const { data: d, error: e1 } = await sb.from("debts").select("account_id, owner_user_id, household_id")
    .eq("id", r.data.deuda).single();
  if (e1 || !d?.account_id) return err("Tarjeta no encontrada");
  const { error } = await sb.rpc("guardar_movimiento", { p: {
    owner_user_id: d.owner_user_id, household_id: d.household_id, tipo: "gasto", monto,
    fecha: r.data.fecha, descripcion: r.data.descripcion, account_id: d.account_id,
    category_id: r.data.categoria, metodo_pago: "credito",
  } });
  if (error) return err(`No se guardó la compra: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=compra");
}

const PagoTarjeta = z.object({
  deuda: z.uuid(),
  cuenta: z.uuid("Elige de qué cuenta sale el pago"),
  monto: z.string(),
  fecha: z.iso.date("Fecha inválida"),
});

/** Pago de tarjeta: traspaso desde una cuenta hacia la tarjeta (no es un gasto nuevo). */
export async function pagarTarjeta(form: FormData) {
  const r = PagoTarjeta.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const monto = dinero(r.data.monto);
  if (!monto) return err("Escribe un valor de pago válido");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("pagar_tarjeta", {
    p_deuda: r.data.deuda, p_monto: monto, p_fecha: r.data.fecha, p_cuenta: r.data.cuenta,
  });
  if (error) return err(`No se guardó el pago: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=pago_tarjeta");
}

const Cargo = z.object({
  deuda: z.uuid(),
  monto: z.string(),
  concepto: z.enum(["Intereses", "Cuota de manejo"]),
  fecha: z.iso.date("Fecha inválida"),
});

/** Intereses o cuota de manejo que cobró el banco: gasto desde la tarjeta. */
export async function cargarInteresTarjeta(form: FormData) {
  const r = Cargo.safeParse(Object.fromEntries(form));
  if (!r.success) return err(r.error.issues[0].message);
  const monto = dinero(r.data.monto);
  if (!monto) return err("Escribe un valor válido");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("cargar_interes_tarjeta", {
    p_deuda: r.data.deuda, p_monto: monto, p_fecha: r.data.fecha, p_concepto: r.data.concepto,
  });
  if (error) return err(`No se guardó: ${error.message}`);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=cargo");
}
