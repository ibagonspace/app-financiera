// Total del hogar (inicio, vista compartida): disponible de los dos + fondo
// común, y solo porcentajes. Misma lógica que la tarjeta negra de la app iOS
// (src/lib/nucleo/indicadores.ts → presupuestoHogar).
import type { PresupuestoHogar as Datos } from "@/lib/nucleo";
import { Cifra } from "@/components/ui";

const COLORES = ["bg-[#8B7BFF]", "bg-[#E9E4FF]", "bg-[#5E5A6E]"];
const pctTxt = (n: number) => `${String(n).replace(".", ",")} %`;

export function PresupuestoHogar({ p }: { p: Datos }) {
  const usado = p.usado ?? 0;
  const conPct = p.partes.filter((x) => x.pct !== null);
  return (
    <section id="presupuesto" className="space-y-3 rounded-3xl border-2 border-[#5B4BD6] bg-[#131217] p-5 text-white">
      <p className="text-sm font-semibold text-[#CFCBDA]">Disponible de los dos</p>
      <p className={`text-4xl font-black ${p.disponibleTotal < 0 ? "text-[#FF8DA1]" : ""}`}><Cifra c={p.disponibleTotal} /></p>
      <div className="flex h-2 overflow-hidden rounded-full bg-[#2C2A33]">
        {conPct.map((x, i) => <div key={x.nombre} className={COLORES[i % 3]} style={{ width: `${x.pct}%` }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#CFCBDA]">
        {p.partes.map((x) => (
          <span key={x.nombre} className="flex items-center gap-1.5">
            <span className={`inline-block h-2 w-2 rounded-full ${x.pct === null ? "bg-[#45424F]" : COLORES[conPct.indexOf(x) % 3]}`} />
            {x.nombre} <b className="text-white">{x.pct === null ? "—" : pctTxt(x.pct)}</b>
          </span>
        ))}
      </div>
      <p className="text-sm text-[#CFCBDA]">
        Gastado este mes: <b className={usado > 100 ? "text-[#FF8DA1]" : "text-white"}>{p.usado === null ? "sin ingresos aún" : `${pctTxt(p.usado)} de los ingresos`}</b>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-[#2C2A33]">
        <div className={`h-full ${usado > 100 ? "bg-[#FF8DA1]" : "bg-[#8B7BFF]"}`} style={{ width: `${Math.min(usado, 100)}%` }} />
      </div>
    </section>
  );
}
