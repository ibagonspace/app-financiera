// Presupuesto total del hogar (inicio, vista compartida). Misma lógica que la
// app iOS: src/lib/nucleo/indicadores.ts → presupuestoHogar.
import type { PresupuestoHogar as Datos } from "@/lib/nucleo";
import { Cifra, Progreso } from "@/components/ui";
import { compartirTotales } from "@/app/(app)/acciones-inicio";

export function PresupuestoHogar({ p, compartido }: { p: Datos; compartido: { ingresos: number; gastos: number } }) {
  const base = Math.max(p.disponibleTotal, 1);
  const usado = p.usado ?? 0;
  return (
    <section id="presupuesto" className="tarjeta scroll-mt-4">
      <h2 className="font-semibold">Presupuesto total</h2>
      <p className="text-sm text-suave">Disponible de los dos (incluye el fondo común)</p>
      <p className="text-3xl font-extrabold"><Cifra c={p.disponibleTotal} /></p>

      <div className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between text-suave">
          <span>Gastado este mes: <Cifra c={p.gastosTotal} /> de <Cifra c={p.ingresosTotal} /></span>
          <span className="font-semibold">{p.usado === null ? "—" : `${String(p.usado).replace(".", ",")} %`}</span>
        </div>
        <Progreso pct={usado} tono={usado > 100 ? "gasto" : "ahorro"} />
        <p className={`font-semibold ${p.balanceTotal < 0 ? "text-gasto" : "text-ingreso"}`}>
          Balance del mes de los dos: <Cifra c={p.balanceTotal} />
        </p>
      </div>

      <h3 className="mt-4 mb-2 text-sm font-semibold">Por persona</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {p.personas.map((x) => (
          <div key={x.user_id} className="space-y-1 rounded-xl bg-fondo p-3 text-sm">
            <div className="flex justify-between">
              <span className="font-semibold">{x.esYo ? `${x.nombre} (tú)` : x.nombre}</span>
              {x.disponible === null ? <span className="text-suave">No lo comparte aún</span> : <span className="font-semibold"><Cifra c={x.disponible} /></span>}
            </div>
            {x.disponible !== null && <Progreso pct={(x.disponible / base) * 100} />}
            {x.balance !== null && (
              <p className="text-suave">
                Ingresos <Cifra c={x.ingresos!} /> · Gastos <Cifra c={x.gastos!} /> · Balance{" "}
                <span className={`font-semibold ${x.balance < 0 ? "text-gasto" : "text-ingreso"}`}><Cifra c={x.balance} /></span>
              </p>
            )}
          </div>
        ))}
        <div className="space-y-1 rounded-xl bg-fondo p-3 text-sm">
          <div className="flex justify-between">
            <span className="font-semibold">Fondo común</span>
            <span className="font-semibold"><Cifra c={p.fondoComun} /></span>
          </div>
          <Progreso pct={(p.fondoComun / base) * 100} tono="alerta" />
          <p className="text-suave">Ingresos <Cifra c={compartido.ingresos} /> · Gastos <Cifra c={compartido.gastos} /></p>
        </div>
      </div>

      {p.personas.length < 2 && <p className="mt-2 text-sm text-suave">Cuando tu pareja se una al espacio compartido aparecerá aquí.</p>}
      <form action={compartirTotales} className="mt-3 space-y-2 text-sm">
        {!p.yoComparto ? (
          <>
            <p className="text-suave">Tu pareja aún no ve tus totales. Solo se comparte el disponible y el balance del mes, nunca tus cuentas ni movimientos.</p>
            <input type="hidden" name="activar" value="1" />
            <button className="boton">Compartir mis totales</button>
          </>
        ) : (
          <>
            <input type="hidden" name="activar" value="0" />
            <button className="font-semibold text-marino">Dejar de compartir mis totales</button>
          </>
        )}
      </form>
    </section>
  );
}
