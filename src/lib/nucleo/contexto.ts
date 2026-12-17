import type { Cliente, Contexto, Espacio, Miembro } from "./tipos";

/**
 * Datos de la sesión: usuario, hogar, miembros y espacio activo.
 * Perfiles visibles: el mío y el de mi pareja (RLS). Todo en una sola ronda.
 */
export async function cargarContexto(
  sb: Cliente,
  sesion: { userId: string; email: string },
  espacioPedido: Espacio,
): Promise<Contexto> {
  const [{ data: perfiles, error: e1 }, { data: miembrosRaw, error: e2 }] = await Promise.all([
    sb.from("profiles").select("id, nombre"),
    sb.from("household_members").select("household_id, user_id, rol, porcentaje_aporte, households(nombre)"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const nombrePor = new Map((perfiles ?? []).map((p) => [p.id as string, p.nombre as string]));
  const miembros: Miembro[] = (miembrosRaw ?? []).map((m) => ({
    user_id: m.user_id,
    nombre: nombrePor.get(m.user_id) ?? "",
    rol: m.rol,
    porcentaje_aporte: Number(m.porcentaje_aporte),
  }));
  const primero = miembrosRaw?.[0] as unknown as { household_id: string; households: { nombre: string } } | undefined;
  const hogar = primero ? { id: primero.household_id, nombre: primero.households?.nombre ?? "Hogar" } : null;
  const espacio: Espacio = hogar ? espacioPedido : "personal";
  return { userId: sesion.userId, email: sesion.email, nombre: nombrePor.get(sesion.userId) ?? "", hogar, miembros, espacio };
}

/** Filtro de ámbito para las consultas del espacio activo. */
export function ambito(ctx: Contexto, espacio: Espacio = ctx.espacio) {
  return espacio === "compartido" && ctx.hogar
    ? { columna: "household_id" as const, valor: ctx.hogar.id }
    : { columna: "owner_user_id" as const, valor: ctx.userId };
}
