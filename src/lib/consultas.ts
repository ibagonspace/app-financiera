import "server-only";
import { cache } from "react";
import { supabaseServidor } from "./supabase/server";
import * as n from "./nucleo";
import type { Contexto, Espacio, FiltrosMovimientos } from "./nucleo";

// La web lee con el cliente de la petición; las consultas viven en el núcleo
// compartido con la app iOS (src/lib/nucleo/consultas.ts).
export type { FilaMovimiento, FilaCuenta, FilaCategoria, FilaMeta, FilaDeuda } from "./nucleo";

/** Genera recurrentes pendientes hasta hoy (idempotente). */
export const ponerAlDiaRecurrentes = cache(async (hoy: string) => n.ponerAlDiaRecurrentes(await supabaseServidor(), hoy));

export const cuentas = async (ctx: Contexto, espacio?: Espacio) => n.cuentas(await supabaseServidor(), ctx, espacio);
export const categorias = async (ctx: Contexto, espacio?: Espacio) => n.categorias(await supabaseServidor(), ctx, espacio);
export const movimientos = async (ctx: Contexto, opciones: FiltrosMovimientos = {}) => n.movimientos(await supabaseServidor(), ctx, opciones);
export const misAportes = async (ctx: Contexto, desde: string, hasta: string) => n.misAportes(await supabaseServidor(), ctx, desde, hasta);
export const repartos = async (ids: string[]) => n.repartos(await supabaseServidor(), ids);
export const repartosDelHogar = async (hogarId: string, desde: string, hasta: string) => n.repartosDelHogar(await supabaseServidor(), hogarId, desde, hasta);
export const metas = async (ctx: Contexto, espacio?: Espacio) => n.metas(await supabaseServidor(), ctx, espacio);
export const detalleMetas = async (ms: n.FilaMeta[]) => n.detalleMetas(await supabaseServidor(), ms);
export const reglasRecurrentes = async (ctx: Contexto, espacio?: Espacio) => n.reglasRecurrentes(await supabaseServidor(), ctx, espacio);
export const deudas = async (ctx: Contexto, espacio?: Espacio) => n.deudas(await supabaseServidor(), ctx, espacio);
export const pagosDeudas = async () => n.pagosDeudas(await supabaseServidor());
export const datosFlujo = async (ids: string[], hasta: string) => n.datosFlujo(await supabaseServidor(), ids, hasta);
export const resumenHogar = async (desde: string, hasta: string) => n.resumenHogar(await supabaseServidor(), desde, hasta);
export const serieHogar = async (hoy: string) => n.serieHogar(await supabaseServidor(), hoy);
