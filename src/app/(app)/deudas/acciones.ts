"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { aCentavos } from "@/lib/finanzas";
import { servicios } from "@/lib/nucleo";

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
  const ctx = await contexto();
  const sb = await supabaseServidor();
  // Validaciones y armado en el núcleo compartido con la app iOS.
  const res = await servicios.crearDeuda(sb, ctx, {
    clase: d.clase, espacio: d.espacio, nombre: d.nombre, acreedor: d.acreedor,
    saldo: dinero(d.saldo, tarjeta), cupo: d.cupo?.trim() ? dinero(d.cupo) : undefined,
    cuota: dinero(d.cuota, true), tasa: d.tasa?.trim() ? Number(d.tasa.replace(",", ".")) : 0,
    dia_pago: entero(d.dia_pago, 1, 31), plazo: entero(d.plazo, 1, 600), vencimiento: d.vencimiento,
    responsable: d.responsable, notas: d.notas,
  });
  if (res.error) return err(res.error);
  revalidatePath("/", "layout");
  redirect(tarjeta ? "/deudas?ok=tarjeta" : "/deudas?ok=deuda");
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
  const { error } = await servicios.pagarDeuda(await supabaseServidor(), {
    deuda: r.data.deuda, cuenta: r.data.cuenta, monto: dinero(r.data.monto), interes: dinero(r.data.interes, true), fecha: r.data.fecha,
  });
  if (error) return err(error);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=pago");
}

export async function archivarDeuda(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const { error } = await servicios.archivarDeuda(await supabaseServidor(), id);
  if (error) return err(error);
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
  const { error } = await servicios.comprarConTarjeta(await supabaseServidor(), {
    deuda: r.data.deuda, monto: dinero(r.data.monto), descripcion: r.data.descripcion, categoria: r.data.categoria, fecha: r.data.fecha,
  });
  if (error) return err(error);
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
  const { error } = await servicios.pagarTarjeta(await supabaseServidor(), {
    deuda: r.data.deuda, cuenta: r.data.cuenta, monto: dinero(r.data.monto), fecha: r.data.fecha,
  });
  if (error) return err(error);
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
  const { error } = await servicios.cargarInteresTarjeta(await supabaseServidor(), {
    deuda: r.data.deuda, monto: dinero(r.data.monto), concepto: r.data.concepto, fecha: r.data.fecha,
  });
  if (error) return err(error);
  revalidatePath("/", "layout");
  redirect("/deudas?ok=cargo");
}
