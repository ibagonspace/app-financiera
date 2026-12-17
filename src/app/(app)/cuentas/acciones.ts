"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { servicios } from "@/lib/nucleo";

const Cuenta = z.object({
  espacio: z.enum(["personal", "compartido"]),
  nombre: z.string().trim().min(1, "Escribe un nombre").max(80),
  tipo: z.enum(["efectivo", "banco", "ahorro", "otra"]),
  saldo_inicial: z.string(),
});

export async function crearCuenta(form: FormData) {
  const r = Cuenta.safeParse(Object.fromEntries(form));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  if (!r.success) redirect(`${volver}?error=${encodeURIComponent(r.error.issues[0].message)}`);
  const saldo = servicios.leerSaldo(r.data.saldo_inicial);
  if (saldo === null) redirect(`${volver}?error=${encodeURIComponent("Saldo inicial inválido")}`);
  const ctx = await contexto();
  const { error } = await servicios.crearCuenta(await supabaseServidor(), ctx, { ...r.data, saldo_inicial: saldo });
  if (error) redirect(`${volver}?error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  redirect(`${volver}?ok=cuenta`);
}

export async function archivarCuenta(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  const { error } = await servicios.archivarCuenta(await supabaseServidor(), id);
  if (error) redirect(`${volver}?error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  redirect(volver);
}

export async function pausarRecurrente(form: FormData) {
  const id = z.uuid().parse(form.get("id"));
  const volver = form.get("espacio") === "compartido" ? "/compartido" : "/mi-dinero";
  const { error } = await servicios.pausarRecurrente(await supabaseServidor(), id);
  if (error) redirect(`${volver}?error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  redirect(volver);
}
