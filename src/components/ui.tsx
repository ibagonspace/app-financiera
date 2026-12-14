import { formatear } from "@/lib/finanzas";

export function Cifra({ c, className = "", signo = false }: { c: number; className?: string; signo?: boolean }) {
  const t = formatear(Math.abs(c));
  return <span className={`cifra ${className}`}>{c < 0 ? "−" : signo && c > 0 ? "+" : ""}{t}</span>;
}

export function Indicador({ titulo, valor, nota, tono = "neutro" }: {
  titulo: string; valor: number; nota?: React.ReactNode; tono?: "neutro" | "bueno" | "malo" | "ahorro";
}) {
  const color = { neutro: "text-tinta", bueno: "text-ingreso", malo: "text-gasto", ahorro: "text-ahorro" }[tono];
  return (
    <div className="tarjeta">
      <p className="text-xs font-medium uppercase tracking-wide text-suave">{titulo}</p>
      <p className={`mt-1 text-xl font-semibold sm:text-2xl ${color}`}><Cifra c={valor} /></p>
      {nota && <p className="mt-1 text-xs text-suave">{nota}</p>}
    </div>
  );
}

export function Progreso({ pct, tono = "ahorro" }: { pct: number; tono?: "ahorro" | "gasto" | "alerta" }) {
  const color = { ahorro: "bg-ingreso", gasto: "bg-gasto", alerta: "bg-alerta" }[tono];
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-borde" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(pct, 100))}%` }} />
    </div>
  );
}

export function Titulo({ children, accion }: { children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-semibold sm:text-2xl">{children}</h1>
      {accion}
    </div>
  );
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "ok" | "info"; children: React.ReactNode }) {
  const c = { error: "bg-gasto-claro text-gasto", ok: "bg-ahorro-claro text-ahorro", info: "bg-marino-claro text-marino" }[tipo];
  return <p className={`mb-4 rounded-xl p-3 text-sm ${c}`}>{children}</p>;
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-borde p-6 text-center text-sm text-suave">{children}</p>;
}
