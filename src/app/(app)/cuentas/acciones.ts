"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { aCentavos } from "@/lib/finanzas";

const Cuenta = z.object({
  espacio: z.enum(["personal", "compartido"]),
  nombre: z.string().trim().min(1, "Escribe un nombre").max(80),
  tipo: z.enum(["efectivo", "banco", "ahorro", "tarjeta", "otra"]),
  saldo_inicial: z.string(),
});

export async function crearCuenta(form: FormData) {
  const r = Cuenta.safeParse(Object.fromEntries(form));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  if (!r.success) redirect(`${volver}?error=${encodeURIComponent(r.error.issues[0].message)}`);
  let saldo = 0;
  try {
    const t = r.data.saldo_inicial.trim();
    saldo = t === "" ? 0 : t.startsWith("-") ? -aCentavos(t.slice(1)) : aCentavos(t);
  } catch {
    redirect(`${volver}?error=${encodeURIComponent("Saldo inicial inválido")}`);
  }
  const ctx = await contexto();
  const compartido = r.data.espacio === "compartido";
  if (compartido && !ctx.hogar) redirect(`${volver}?error=sin-hogar`);
  const sb = await supabaseServidor();
  const { error } = await sb.from("accounts").insert({
    owner_user_id: compartido ? null : ctx.userId,
    household_id: compartido ? ctx.hogar!.id : null,
    nombre: r.data.nombre, tipo: r.data.tipo, saldo_inicial: saldo,
  });
  if (error) redirect(`${volver}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(`${volver}?ok=cuenta`);
}

export async function archivarCuenta(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  const sb = await supabaseServidor();
  const { error } = await sb.from("accounts").update({ archivada: true }).eq("id", id);
  if (error) redirect(`${volver}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(volver);
}

export async function pausarRecurrente(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  const sb = await supabaseServidor();
  const { error } = await sb.from("recurring_rules").update({ activa: false }).eq("id", id);
  if (error) redirect(`${volver}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(volver);
}
