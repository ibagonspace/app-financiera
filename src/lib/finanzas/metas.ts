import { type Centavos, repartir } from "./dinero";

/** Meses completos entre dos fechas aaaa-mm-dd (mínimo 1 si la meta no venció). */
export function mesesRestantes(hoy: string, limite: string): number {
  const [a1, m1, d1] = hoy.split("-").map(Number);
  const [a2, m2, d2] = limite.split("-").map(Number);
  let meses = (a2 - a1) * 12 + (m2 - m1);
  if (d2 < d1) meses -= 1;
  if (limite < hoy) return 0;
  return Math.max(meses, 1);
}

export interface ProgresoMeta {
  acumulado: Centavos;
  pendiente: Centavos;
  porcentaje: number; // 0-100 con 1 decimal
  meses: number | null;
  aporteMensual: Centavos | null; // total de ambos
  aportePorPersona: { user_id: string; mensual: Centavos }[];
}

export function progresoMeta(
  objetivo: Centavos,
  acumulado: Centavos,
  hoy: string,
  limite: string | null,
  participantes: { user_id: string; porcentaje: number }[] = [],
): ProgresoMeta {
  const pendiente = Math.max(objetivo - acumulado, 0);
  const porcentaje = Math.min(Math.round((acumulado / objetivo) * 1000) / 10, 100);
  const meses = limite ? mesesRestantes(hoy, limite) : null;
  let aporteMensual: Centavos | null = null;
  let aportePorPersona: { user_id: string; mensual: Centavos }[] = [];
  if (meses !== null) {
    // Redondeado hacia arriba al peso entero.
    aporteMensual = meses === 0 ? pendiente : Math.ceil(pendiente / meses / 100) * 100;
    if (participantes.length > 0 && aporteMensual > 0) {
      const partes = repartir(aporteMensual, participantes.map((p) => p.porcentaje));
      aportePorPersona = participantes.map((p, i) => ({ user_id: p.user_id, mensual: partes[i] }));
    }
  }
  return { acumulado, pendiente, porcentaje, meses, aporteMensual, aportePorPersona };
}
