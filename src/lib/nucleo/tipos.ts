// Tipos de las filas de la base de datos, compartidos por la web y la app iOS.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Cliente = SupabaseClient;
export type Espacio = "personal" | "compartido";

export interface Miembro {
  user_id: string;
  nombre: string;
  rol: string;
  porcentaje_aporte: number;
}

export interface Contexto {
  userId: string;
  email: string;
  nombre: string;
  hogar: { id: string; nombre: string } | null;
  miembros: Miembro[];
  espacio: Espacio;
}

export interface FilaMovimiento {
  id: string;
  tipo: "ingreso" | "gasto" | "traspaso";
  monto: number;
  fecha: string;
  descripcion: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  naturaleza: string;
  metodo_pago: string | null;
  pagado_por: string;
  notas: string | null;
  owner_user_id: string | null;
  household_id: string | null;
  recurring_rule_id: string | null;
  creado_en?: string;
  actualizado_en?: string;
}

export interface FilaCuenta {
  account_id: string;
  nombre: string;
  tipo: string;
  saldo: number;
  archivada: boolean;
  owner_user_id: string | null;
  household_id: string | null;
}

export interface FilaCategoria {
  id: string;
  nombre: string;
  tipo: "ingreso" | "gasto";
  esencial: boolean;
}

export interface FilaMeta {
  id: string;
  nombre: string;
  descripcion: string | null;
  monto_objetivo: number;
  fecha_inicio: string;
  fecha_limite: string | null;
  account_id: string;
  es_independencia: boolean;
  acumulado: number;
  pendiente: number;
  owner_user_id: string | null;
  household_id: string | null;
}

export interface FilaRegla {
  id: string;
  tipo: "ingreso" | "gasto";
  descripcion: string;
  monto: number;
  account_id: string;
  category_id: string | null;
  frecuencia: string;
  fecha_inicio: string;
  fecha_fin: string | null;
  owner_user_id: string | null;
  household_id: string | null;
}

export interface FilaDeuda {
  id: string;
  nombre: string;
  acreedor: string;
  saldo_inicial: number;
  tasa_ea: number;
  cuota_mensual: number;
  dia_pago: number | null;
  fecha_inicio: string;
  plazo_meses: number | null;
  fecha_vencimiento: string | null;
  responsable: string;
  notas: string | null;
  archivada: boolean;
  owner_user_id: string | null;
  household_id: string | null;
  capital_pagado: number;
  intereses_pagados: number;
  saldo_pendiente: number;
  ultimo_pago: string | null;
  numero_pagos: number;
  /** Tarjeta de crédito: su cuenta (tipo tarjeta), el cupo y lo que queda disponible. */
  account_id: string | null;
  cupo: number | null;
  es_tarjeta: boolean;
  cupo_disponible: number | null;
}

export interface FilaReparto {
  transaction_id: string;
  user_id: string;
  monto: number;
}
