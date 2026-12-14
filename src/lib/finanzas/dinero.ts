// Dinero: siempre enteros en centavos. Nunca float para guardar ni sumar.

export type Centavos = number; // entero seguro (|x| < 2^53), validado en cada entrada

export function esCentavos(x: unknown): x is Centavos {
  return typeof x === "number" && Number.isSafeInteger(x);
}

/** Convierte texto escrito por la persona ("1.300.000", "1300000,50") a centavos. */
export function aCentavos(texto: string): Centavos {
  const limpio = texto.replace(/[$\s]/g, "").trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpio)) {
    throw new Error(`Monto inválido: "${texto}"`);
  }
  const [entero, dec = ""] = limpio.replace(/\./g, "").split(",");
  const c = Number(entero) * 100 + Number(dec.padEnd(2, "0"));
  if (!Number.isSafeInteger(c)) throw new Error("Monto demasiado grande");
  return c;
}

/** Formato colombiano: $ 1.300.000 (centavos solo si los hay). */
export function formatear(c: Centavos, moneda = "COP"): string {
  const tieneCentavos = c % 100 !== 0;
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: moneda,
    minimumFractionDigits: tieneCentavos ? 2 : 0,
    maximumFractionDigits: tieneCentavos ? 2 : 0,
  }).format(c / 100);
}

export function sumar(xs: Centavos[]): Centavos {
  return xs.reduce((a, b) => a + b, 0);
}

/** Aplica un porcentaje (puede tener decimales) redondeando al centavo. */
export function porcentaje(c: Centavos, pct: number): Centavos {
  return Math.round((c * pct) / 100);
}

/**
 * Reparte un monto según pesos (porcentajes) sin perder ni inventar
 * centavos: el último recibe el residuo.
 */
export function repartir(c: Centavos, pesos: number[]): Centavos[] {
  const total = pesos.reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error("Los pesos deben sumar más que cero");
  const partes = pesos.map((p) => Math.floor((c * p) / total));
  let resto = c - sumar(partes);
  for (let i = 0; resto > 0; i = (i + 1) % partes.length, resto--) partes[i]++;
  return partes;
}
