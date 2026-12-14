"use client";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const cop = (centavos: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(centavos / 100);
const corto = (centavos: number) => {
  const p = centavos / 100;
  if (Math.abs(p) >= 1_000_000) return `${(p / 1_000_000).toFixed(1).replace(".", ",")} M`;
  if (Math.abs(p) >= 1_000) return `${Math.round(p / 1_000)} mil`;
  return String(p);
};

export function IngresosVsGastos({ datos }: { datos: { mes: string; ingresos: number; gastos: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={datos} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="#e2e8e5" />
          <XAxis dataKey="mes" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickFormatter={corto} tickLine={false} axisLine={false} fontSize={12} width={56} />
          <Tooltip formatter={(v) => cop(Number(v))} cursor={{ fill: "#f5f7f6" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="ingresos" name="Ingresos" fill="#2f9e6b" radius={[6, 6, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="gastos" name="Gastos" fill="#c2453d" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PALETA = ["#1c2f4a", "#0f5132", "#2f9e6b", "#b7791f", "#c2453d", "#5d7fa8", "#7aa88f", "#a3a3a3"];

export function DistribucionGastos({ datos }: { datos: { nombre: string; valor: number }[] }) {
  return (
    <div className="flex h-64 w-full items-center">
      <div className="h-full w-[55%]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={datos} dataKey="valor" nameKey="nombre" innerRadius="55%" outerRadius="90%" paddingAngle={2} isAnimationActive={false}>
            {datos.map((_, i) => <Cell key={i} fill={PALETA[i % PALETA.length]} />)}
          </Pie>
          <Tooltip formatter={(v) => cop(Number(v))} />
        </PieChart>
      </ResponsiveContainer>
      </div>
      <ul className="w-[45%] space-y-1 text-xs">
        {datos.map((d, i) => (
          <li key={d.nombre} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETA[i % PALETA.length] }} />
            <span className="truncate">{d.nombre}</span>
            <span className="cifra ml-auto text-suave">{corto(d.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
