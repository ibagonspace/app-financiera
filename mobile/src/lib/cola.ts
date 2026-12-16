// Cola de cambios para el modo sin internet.
// Cada cambio se guarda primero en el teléfono (sobrevive a cerrar la app) y
// se sube en orden cuando hay conexión. Cada alta lleva un id generado aquí:
// si un envío se repite tras un corte, la base lo reconoce y no lo duplica.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { servicios, type Contexto, type EntradaAporteCola, type EntradaMetaCola, type EntradaMovimientoCola } from "./tipos-cola";
import { supabase } from "./supabase";

export type Operacion =
  /** Alta (id = id nuevo) o edición (base = actualizado_en de la versión editada). */
  | { tipo: "movimiento"; id: string; edicion: boolean; base?: string; datos: EntradaMovimientoCola }
  | { tipo: "borrar"; id: string }
  | { tipo: "aporte"; id: string; datos: EntradaAporteCola; vista: { cuentaMeta: string; nombre: string; household_id: string | null } }
  | { tipo: "meta"; id: string; cuenta: string; datos: EntradaMetaCola };

export interface EnCola {
  clave: string;
  op: Operacion;
  creado: string;
  usuario: string;
  /** Mensaje si la base rechazó el cambio (queda a la vista para corregir). */
  error?: string;
  conflicto?: boolean;
}

const LLAVE = "cola-cambios:v1";
let items: EnCola[] = [];
let cargada = false;
let procesando = false;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export async function cargarCola() {
  if (cargada) return;
  const t = await AsyncStorage.getItem(LLAVE);
  items = t ? (JSON.parse(t) as EnCola[]) : [];
  cargada = true;
  avisar();
}

async function guardar(nuevos: EnCola[]) {
  items = nuevos;
  avisar();
  await AsyncStorage.setItem(LLAVE, JSON.stringify(items));
}

export const leerCola = () => items;
export function suscribirCola(f: () => void) {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}

export const nuevoId = () => randomUUID();

export async function encolar(op: Operacion, usuario: string) {
  await cargarCola();
  await guardar([...items, { clave: nuevoId(), op, creado: new Date().toISOString(), usuario }]);
}

export async function descartar(clave: string) {
  await guardar(items.filter((i) => i.clave !== clave));
}

/** Reintentar uno que la base rechazó (por ejemplo, tras revisar un conflicto). */
export async function reintentar(clave: string, cambios: Partial<Operacion> = {}) {
  await guardar(items.map((i) => (i.clave === clave ? { ...i, op: { ...i.op, ...cambios } as Operacion, error: undefined, conflicto: undefined } : i)));
}

const esErrorDeRed = (m: string) => /network request failed|failed to fetch|fetch failed|networkerror|timed? ?out|load failed/i.test(m);

async function ejecutar(op: Operacion, ctx: Contexto): Promise<servicios.Resultado> {
  switch (op.tipo) {
    case "movimiento":
      return servicios.guardarMovimiento(supabase, ctx, { ...op.datos, id: op.edicion ? op.id : null },
        op.edicion ? { baseActualizadoEn: op.base } : { idCliente: op.id });
    case "borrar":
      return servicios.borrarMovimiento(supabase, op.id, { siYaNoExisteEsOk: true });
    case "aporte":
      return servicios.aportarMeta(supabase, ctx, op.datos, { idCliente: op.id });
    case "meta":
      return servicios.crearMeta(supabase, ctx, op.datos, { cuenta: op.cuenta, meta: op.id });
  }
}

/**
 * Sube la cola en orden. Se detiene en el primer error de red (se reintenta
 * luego); un rechazo de la base queda marcado y se sigue con el resto.
 * Devuelve cuántos cambios se subieron.
 */
export async function procesarCola(ctxDe: (usuario: string) => Contexto | undefined): Promise<number> {
  await cargarCola();
  if (procesando) return 0;
  procesando = true;
  let subidos = 0;
  try {
    for (const item of [...items]) {
      if (item.error) continue;
      const ctx = ctxDe(item.usuario);
      if (!ctx) continue; // cambio de otra sesión: espera a que esa persona entre
      let r: servicios.Resultado;
      try {
        r = await ejecutar(item.op, ctx);
      } catch (e) {
        r = { error: e instanceof Error ? e.message : String(e) };
      }
      if (r.error && esErrorDeRed(r.error)) break;
      if (r.error) {
        await guardar(items.map((i) => (i.clave === item.clave ? { ...i, error: r.error, conflicto: r.conflicto } : i)));
      } else {
        await guardar(items.filter((i) => i.clave !== item.clave));
        subidos++;
      }
    }
  } finally {
    procesando = false;
  }
  return subidos;
}
