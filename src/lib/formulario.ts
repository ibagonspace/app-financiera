import "server-only";
import { contexto, hoyISO } from "./datos";
import { categorias, cuentas } from "./consultas";
import type { DatosForm } from "@/components/FormMovimiento";

const PERSONALES = "Mis cuentas personales";

export async function datosFormulario(): Promise<DatosForm> {
  const ctx = await contexto();
  const compartido = ctx.espacio === "compartido";
  const [ctas, cats, propias] = await Promise.all([
    cuentas(ctx), categorias(ctx), compartido ? cuentas(ctx, "personal") : Promise.resolve([]),
  ]);
  const grupo = compartido ? "Cuentas compartidas" : "Mis cuentas";
  return {
    espacio: ctx.espacio,
    hoy: hoyISO(),
    yo: ctx.userId,
    miembros: ctx.miembros,
    categorias: cats.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo })),
    cuentas: [
      ...ctas.filter((c) => !c.archivada).map((c) => ({ id: c.account_id, nombre: c.nombre, grupo })),
      ...propias.filter((c) => !c.archivada).map((c) => ({ id: c.account_id, nombre: c.nombre, grupo: PERSONALES })),
    ],
  };
}
