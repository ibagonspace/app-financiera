"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";
import { contexto, hoyISO } from "@/lib/datos";
import { aCentavos, repartir } from "@/lib/finanzas";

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
  if (d.tipo === "traspaso" && !d.to_account_id) return "Elige la cuenta de destino";
  if (d.tipo === "traspaso" && d.to_account_id === d.account_id) return "Las cuentas de origen y destino deben ser distintas";

  const ctx = await contexto();
  const compartido = d.espacio === "compartido";
  if (compartido && !ctx.hogar) return "Aún no tienes espacio compartido";
  const sb = await supabaseServidor();

  const p: Record<string, unknown> = {
    tipo: d.tipo, monto: d.monto, fecha: d.fecha, descripcion: d.descripcion,
    account_id: d.account_id, to_account_id: d.tipo === "traspaso" ? d.to_account_id : "",
    category_id: d.tipo === "traspaso" ? "" : d.category_id ?? "",
    naturaleza: d.naturaleza, metodo_pago: d.metodo_pago ?? "", notas: d.notas ?? "",
    pagado_por: compartido ? d.pagado_por ?? ctx.userId : ctx.userId,
  };
  if (!d.id) {
    if (compartido) p.household_id = ctx.hogar!.id; else p.owner_user_id = ctx.userId;
  }

  let reparto: { user_id: string; monto: number }[] | null = null;
  if (compartido && d.tipo === "gasto" && d.reparto_modo === "personalizado") {
    const pct = Number((d.reparto_pct ?? "").replace(",", "."));
    if (!(pct >= 0 && pct <= 100)) return "El porcentaje del reparto debe estar entre 0 y 100";
    const [a, b] = ctx.miembros;
    if (!b) return "El reparto personalizado necesita a los dos miembros";
    const partes = repartir(d.monto, [pct, 100 - pct]);
    reparto = [{ user_id: a.user_id, monto: partes[0] }, { user_id: b.user_id, monto: partes[1] }];
  }

  if (!d.id && d.recurrente === "si" && d.tipo !== "traspaso") {
    if (!d.frecuencia) return "Elige cada cuánto se repite";
    const { error } = await sb.from("recurring_rules").insert({
      owner_user_id: compartido ? null : ctx.userId,
      household_id: compartido ? ctx.hogar!.id : null,
      tipo: d.tipo, descripcion: d.descripcion, monto: d.monto, account_id: d.account_id,
      category_id: d.category_id, naturaleza: d.naturaleza, metodo_pago: d.metodo_pago,
      pagado_por: compartido ? d.pagado_por ?? ctx.userId : ctx.userId,
      frecuencia: d.frecuencia, fecha_inicio: d.fecha,
    });
    if (error) return `No se guardó: ${error.message}`;
    const g = await sb.rpc("generar_recurrentes", { p_hasta: hoyISO() });
    if (g.error) return `La regla se guardó, pero no se generaron los movimientos: ${g.error.message}`;
  } else {
    const { error } = await sb.rpc("guardar_movimiento", { p, p_id: d.id, p_reparto: reparto });
    if (error) return `No se guardó: ${error.message}`;
  }
  revalidatePath("/", "layout");
  redirect(`/movimientos?ok=1`);
}

export async function borrarMovimiento(form: FormData) {
  const id = uuid.parse(form.get("id"));
  const sb = await supabaseServidor();
  const { data, error } = await sb.from("transactions").delete().eq("id", id).select("id");
  if (error || !data?.length) redirect(`/movimientos?error=${encodeURIComponent(error?.message ?? "No se pudo borrar")}`);
  revalidatePath("/", "layout");
  redirect("/movimientos?borrado=1");
}
