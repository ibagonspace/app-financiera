import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServidor } from "./supabase/server";
import { cargarContexto, type Contexto } from "./nucleo";

export type { Contexto, Espacio, Miembro } from "./nucleo";
export { ambito, hoyISO, rangoMes, fechaCorta, nombreMes } from "./nucleo";

/** Datos de la sesión, del hogar y del espacio activo (una vez por petición). */
export const contexto = cache(async (): Promise<Contexto> => {
  const sb = await supabaseServidor();
  // getClaims valida la firma del token (el proxy ya refrescó la sesión) sin
  // otra ida al servidor de autenticación.
  const [{ data: auth }, almacen] = await Promise.all([sb.auth.getClaims(), cookies()]);
  if (!auth?.claims?.sub) redirect("/login");
  const pedido = almacen.get("espacio")?.value === "compartido" ? "compartido" : "personal";
  return cargarContexto(sb, { userId: auth.claims.sub, email: String(auth.claims.email ?? "") }, pedido);
});
