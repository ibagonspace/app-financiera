import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServidor } from "./supabase/server";

export type Espacio = "personal" | "compartido";

export interface Miembro {
  user_id: string;
  nombre: string;
  rol: string;
  porcentaje_aporte: number;
}

export interface Contexto {
  userId: string;
  email: string;
  nombre: string;
  hogar: { id: string; nombre: string } | null;
  miembros: Miembro[];
  espacio: Espacio;
}

/** Datos de la sesión, del hogar y del espacio activo (una vez por petición). */
export const contexto = cache(async (): Promise<Contexto> => {
  const sb = await supabaseServidor();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect("/login");
  const userId = auth.user.id;

  const [{ data: perfil }, { data: miembrosRaw }] = await Promise.all([
    sb.from("profiles").select("nombre").eq("id", userId).single(),
    sb.from("household_members").select("household_id, user_id, rol, porcentaje_aporte, households(nombre)"),
  ]);
  const ids = (miembrosRaw ?? []).map((m) => m.user_id);
  const { data: perfiles } = ids.length
    ? await sb.from("profiles").select("id, nombre").in("id", ids)
    : { data: [] as { id: string; nombre: string }[] };
  const nombrePor = new Map((perfiles ?? []).map((p) => [p.id, p.nombre]));
  const miembros: Miembro[] = (miembrosRaw ?? []).map((m) => ({
    user_id: m.user_id,
    nombre: nombrePor.get(m.user_id) ?? "",
    rol: m.rol,
    porcentaje_aporte: Number(m.porcentaje_aporte),
  }));
  const primero = miembrosRaw?.[0] as unknown as { household_id: string; households: { nombre: string } } | undefined;
  const hogar = primero ? { id: primero.household_id, nombre: primero.households?.nombre ?? "Hogar" } : null;

  const almacen = await cookies();
  const pedido = almacen.get("espacio")?.value === "compartido" ? "compartido" : "personal";
  const espacio: Espacio = hogar ? pedido : "personal";

  return { userId, email: auth.user.email ?? "", nombre: perfil?.nombre ?? "", hogar, miembros, espacio };
});

/** Filtro de ámbito para las consultas del espacio activo. */
export function ambito(ctx: Contexto, espacio: Espacio = ctx.espacio) {
  return espacio === "compartido" && ctx.hogar
    ? { columna: "household_id" as const, valor: ctx.hogar.id }
    : { columna: "owner_user_id" as const, valor: ctx.userId };
}

export function hoyISO(zona = "America/Bogota"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function rangoMes(fecha: string): { desde: string; hasta: string } {
  const [a, m] = fecha.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { desde: `${a}-${mm}-01`, hasta: `${a}-${mm}-${String(ultimo).padStart(2, "0")}` };
}

export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function nombreMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES[m - 1]} ${a}`;
}
