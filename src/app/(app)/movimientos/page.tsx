import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { contexto, fechaCorta, hoyISO, rangoMes } from "@/lib/datos";
import { categorias, cuentas, movimientos, ponerAlDiaRecurrentes } from "@/lib/consultas";
import { sumar } from "@/lib/finanzas";
import { Aviso, Cifra, Titulo, Vacio } from "@/components/ui";

const s = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function Movimientos({ searchParams }: PageProps<"/movimientos">) {
  const sp = await searchParams;
  const hoy = hoyISO();
  const [ctx] = await Promise.all([contexto(), ponerAlDiaRecurrentes(hoy)]);
  const mes = rangoMes(hoy);
  const desde = s(sp.desde) || mes.desde;
  const hasta = s(sp.hasta) || mes.hasta;
  const filtros = {
    desde, hasta,
    categoria: s(sp.categoria) || undefined,
    tipo: s(sp.tipo) || undefined,
    pagadoPor: s(sp.persona) || undefined,
    texto: s(sp.q) || undefined,
  };
  const [movs, cats, ctas] = await Promise.all([movimientos(ctx, filtros), categorias(ctx), cuentas(ctx)]);
  const nombreCat = new Map(cats.map((c) => [c.id, c.nombre]));
  const nombreCta = new Map(ctas.map((c) => [c.account_id, c.nombre]));
  const nombrePersona = new Map(ctx.miembros.map((m) => [m.user_id, m.nombre]));
  const compartido = ctx.espacio === "compartido";
  const ingresos = sumar(movs.filter((m) => m.tipo === "ingreso").map((m) => m.monto));
  const gastos = sumar(movs.filter((m) => m.tipo === "gasto").map((m) => m.monto));

  return (
    <div>
      <Titulo accion={<Link href="/movimientos/nuevo" className="boton"><Plus size={16} /> Registrar</Link>}>
        Movimientos {compartido ? "compartidos" : "personales"}
      </Titulo>
      {sp.ok && <Aviso tipo="ok">Movimiento guardado.</Aviso>}
      {sp.borrado && <Aviso tipo="ok">Movimiento borrado.</Aviso>}
      {sp.error && <Aviso>{s(sp.error)}</Aviso>}

      <form className="tarjeta mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <input name="q" defaultValue={s(sp.q)} placeholder="Buscar…" className="campo col-span-2 sm:col-span-3 lg:col-span-2" />
        <input name="desde" type="date" defaultValue={desde} className="campo" aria-label="Desde" />
        <input name="hasta" type="date" defaultValue={hasta} className="campo" aria-label="Hasta" />
        <select name="tipo" defaultValue={s(sp.tipo)} className="campo" aria-label="Tipo">
          <option value="">Todos los tipos</option>
          <option value="ingreso">Ingresos</option>
          <option value="gasto">Gastos</option>
          <option value="traspaso">Traspasos</option>
        </select>
        <select name="categoria" defaultValue={s(sp.categoria)} className="campo" aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        {compartido && (
          <select name="persona" defaultValue={s(sp.persona)} className="campo" aria-label="Quién pagó">
            <option value="">Ambos</option>
            {ctx.miembros.map((m) => <option key={m.user_id} value={m.user_id}>{m.nombre}</option>)}
          </select>
        )}
        <button className="boton-sec">Filtrar</button>
      </form>

      <div className="mb-3 flex flex-wrap gap-4 text-sm">
        <span>Ingresos: <Cifra c={ingresos} className="font-semibold text-ingreso" /></span>
        <span>Gastos: <Cifra c={gastos} className="font-semibold text-gasto" /></span>
        <span>Balance: <Cifra c={ingresos - gastos} className="font-semibold" /></span>
        <span className="text-suave">{movs.length} movimientos · {fechaCorta(desde)} a {fechaCorta(hasta)}</span>
      </div>

      {movs.length === 0 ? (
        <Vacio>No hay movimientos con estos filtros.</Vacio>
      ) : (
        <ul className="tarjeta divide-y divide-borde !p-0">
          {movs.map((m) => {
            const color = m.tipo === "ingreso" ? "text-ingreso" : m.tipo === "gasto" ? "text-gasto" : "text-marino";
            const detalle = m.tipo === "traspaso"
              ? `${nombreCta.get(m.account_id) ?? "Cuenta personal"} → ${m.to_account_id ? nombreCta.get(m.to_account_id) ?? "Cuenta personal" : ""}`
              : [m.category_id ? nombreCat.get(m.category_id) : "Sin categoría", nombreCta.get(m.account_id)].filter(Boolean).join(" · ");
            return (
              <li key={m.id}>
                <Link href={`/movimientos/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-fondo">
                  <span className="w-12 shrink-0 text-xs text-suave">{fechaCorta(m.fecha).slice(0, 5)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate font-medium">
                      {m.descripcion} {m.recurring_rule_id && <Repeat size={12} className="text-suave" aria-label="Recurrente" />}
                    </span>
                    <span className="block truncate text-xs text-suave">
                      {detalle}{compartido ? ` · ${m.tipo === "traspaso" ? "aporta" : "pagó"} ${nombrePersona.get(m.pagado_por) ?? ""}` : ""}
                    </span>
                  </span>
                  <Cifra c={m.tipo === "gasto" ? -m.monto : m.monto} signo={m.tipo === "ingreso"} className={`font-semibold ${color}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
