export type Frecuencia = "semanal" | "quincenal" | "mensual" | "bimestral" | "trimestral" | "anual";

const pasos: Record<Frecuencia, { dias?: number; meses?: number }> = {
  semanal: { dias: 7 }, quincenal: { dias: 14 }, mensual: { meses: 1 },
  bimestral: { meses: 2 }, trimestral: { meses: 3 }, anual: { meses: 12 },
};

/** Igual que public.fecha_ocurrencia en la base de datos. */
export function fechaOcurrencia(inicio: string, f: Frecuencia, k: number): string {
  const [a, m, d] = inicio.split("-").map(Number);
  const p = pasos[f];
  if (p.dias) {
    const t = new Date(Date.UTC(a, m - 1, d + p.dias * k));
    return t.toISOString().slice(0, 10);
  }
  const total = m - 1 + p.meses! * k;
  const ultimo = new Date(Date.UTC(a, total + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, total, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** Ocurrencias entre [desde, hasta] (inclusive). */
export function ocurrencias(inicio: string, f: Frecuencia, desde: string, hasta: string, fin?: string | null): string[] {
  const res: string[] = [];
  for (let k = 0; k < 2000; k++) {
    const x = fechaOcurrencia(inicio, f, k);
    if (x > hasta || (fin && x > fin)) break;
    if (x >= desde) res.push(x);
  }
  return res;
}

/** Monto mensual equivalente de una regla (para proyecciones). */
export function montoMensual(monto: number, f: Frecuencia): number {
  const veces = { semanal: 52 / 12, quincenal: 26 / 12, mensual: 1, bimestral: 0.5, trimestral: 1 / 3, anual: 1 / 12 }[f];
  return Math.round(monto * veces);
}
