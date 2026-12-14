import { notFound } from "next/navigation";
import { FormMovimiento } from "@/components/FormMovimiento";
import { Titulo } from "@/components/ui";
import { datosFormulario } from "@/lib/formulario";
import { supabaseServidor } from "@/lib/supabase/server";
import { repartos } from "@/lib/consultas";
import { borrarMovimiento } from "../acciones";

const aTexto = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2).replace(".", ","));

export default async function Editar({ params }: PageProps<"/movimientos/[id]">) {
  const { id } = await params;
  const sb = await supabaseServidor();
  const { data: m } = await sb.from("transactions").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();
  const d = await datosFormulario();
  const espacioMov = m.household_id ? "compartido" : "personal";
  if (espacioMov !== d.espacio) {
    return <p className="tarjeta text-sm">Este movimiento pertenece al espacio {espacioMov}. Cambia de espacio arriba para editarlo.</p>;
  }
  let reparto_pct: string | null = null;
  if (m.household_id && m.tipo === "gasto" && d.miembros.length === 2) {
    const reps = await repartos([m.id]);
    const primero = reps.find((r) => r.user_id === d.miembros[0].user_id);
    const pct = primero ? Math.round((primero.monto / m.monto) * 10000) / 100 : null;
    if (pct !== null && pct !== d.miembros[0].porcentaje_aporte) reparto_pct = String(pct);
  }
  return (
    <div className="mx-auto max-w-xl">
      <Titulo accion={
        <form action={borrarMovimiento}>
          <input type="hidden" name="id" value={m.id} />
          <button className="boton-peligro">Borrar</button>
        </form>
      }>Editar movimiento</Titulo>
      <FormMovimiento {...d} inicial={{ ...m, monto: aTexto(m.monto), reparto_pct }} />
      {m.recurring_rule_id && <p className="mt-3 text-xs text-suave">Este movimiento viene de una regla recurrente. Editarlo solo cambia esta fecha.</p>}
    </div>
  );
}
