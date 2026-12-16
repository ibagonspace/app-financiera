import type { servicios as S } from "../compartido";
export { servicios } from "../compartido";
export type { Contexto } from "../compartido";

// Lo que se guarda en la cola: datos ya validados, sin funciones.
export type EntradaMovimientoCola = Omit<S.EntradaMovimiento, "id">;
export type EntradaAporteCola = S.EntradaAporte;
export type EntradaMetaCola = S.EntradaMeta;
