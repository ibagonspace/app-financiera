"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto } from "@/lib/datos";
import { aCentavos } from "@/lib/finanzas";
import { servicios } from "@/lib/nucleo";

export type Estado = { error?: string; valores?: Record<string, string> } | undefined;

const uuid = z.uuid();
const opcional = z.string().optional().transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const Esquema = z.object({
  id: opcional,
  espacio: z.enum(["personal", "compartido"]),
  tipo: z.enum(["ingreso", "gasto", "traspaso"]),
  monto: z.string().transform((v, c) => {
    try {
      const n = aCentavos(v);
      if (n <= 0) throw new Error();
      return n;
    } catch {
      c.addIssue({ code: "custom", message: "Escribe un monto válido mayor que cero (ej. 125.000)" });
      return z.NEVER;
    }
  }),
  fecha: z.iso.date("Fecha inválida"),
  descripcion: z.string().trim().min(1, "Escribe una descripción").max(200),
  account_id: uuid,
  to_account_id: opcional,
  category_id: opcional,
  naturaleza: z.enum(["fijo", "variable", "extraordinario"]),
  metodo_pago: opcional,
  pagado_por: opcional,
  notas: opcional,
  reparto_modo: z.enum(["defecto", "personalizado"]).optional(),
  reparto_pct: opcional,
  recurrente: z.string().optional(),
  frecuencia: z.enum(["semanal", "quincenal", "mensual", "bimestral", "trimestral", "anual"]).optional(),
});

export async function guardarMovimiento(prev: Estado, form: FormData): Promise<Estado> {
  const valores = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const r = await guardar(form);
  return r ? { error: r, valores } : prev;
}

async function guardar(form: FormData): Promise<string | undefined> {
  const r = Esquema.safeParse(Object.fromEntries(form));
  if (!r.success) {
    const campo = String(r.error.issues[0].path[0] ?? "");
    const nombres: Record<string, string> = { account_id: "Elige una cuenta", fecha: "Fecha inválida", tipo: "Tipo inválido" };
    return nombres[campo] ?? r.error.issues[0].message;
  }
  const d = r.data;
  let reparto_pct: number | null = null;
  if (d.espacio === "compartido" && d.tipo === "gasto" && d.reparto_modo === "personalizado") {
    reparto_pct = Number((d.reparto_pct ?? "").replace(",", "."));
  }
  if (!d.id && d.recurrente === "si" && d.tipo !== "traspaso" && !d.frecuencia) return "Elige cada cuánto se repite";

  const ctx = await contexto();
  const sb = await supabaseServidor();
  // Las reglas viven en el núcleo compartido con la app iOS.
  const res = await servicios.guardarMovimiento(sb, ctx, {
    id: d.id, espacio: d.espacio, tipo: d.tipo, monto: d.monto, fecha: d.fecha, descripcion: d.descripcion,
    account_id: d.account_id, to_account_id: d.to_account_id, category_id: d.category_id, naturaleza: d.naturaleza,
    metodo_pago: d.metodo_pago, pagado_por: d.pagado_por, notas: d.notas, reparto_pct,
    frecuencia: !d.id && d.recurrente === "si" && d.tipo !== "traspaso" ? d.frecuencia : null,
  });
  if (res.error) return res.error;
  revalidatePath("/", "layout");
  redirect(`/movimientos?ok=1`);
}

export async function borrarMovimiento(form: FormData) {
  const id = uuid.parse(form.get("id"));
  const sb = await supabaseServidor();
  const { error } = await servicios.borrarMovimiento(sb, id);
  if (error) redirect(`/movimientos?error=${encodeURIComponent(error)}`);
  revalidatePath("/", "layout");
  redirect("/movimientos?borrado=1");
}
