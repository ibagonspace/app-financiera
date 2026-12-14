"use client";
import { useActionState, useState } from "react";
import { guardarMovimiento, type Estado } from "@/app/(app)/movimientos/acciones";

type Opcion = { id: string; nombre: string };
export interface DatosForm {
  espacio: "personal" | "compartido";
  hoy: string;
  cuentas: (Opcion & { grupo: string })[];
  categorias: (Opcion & { tipo: "ingreso" | "gasto" })[];
  miembros: { user_id: string; nombre: string; porcentaje_aporte: number }[];
  yo: string;
  inicial?: {
    id: string; tipo: "ingreso" | "gasto" | "traspaso"; monto: string; fecha: string; descripcion: string;
    account_id: string; to_account_id: string | null; category_id: string | null; naturaleza: string;
    metodo_pago: string | null; pagado_por: string; notas: string | null; reparto_pct: string | null;
  };
}

export const PERSONALES = "Mis cuentas personales";

const TIPOS = [
  { v: "gasto", t: "Gasto", c: "bg-gasto" },
  { v: "ingreso", t: "Ingreso", c: "bg-ingreso" },
  { v: "traspaso", t: "Traspaso", c: "bg-marino" },
] as const;

export function FormMovimiento(d: DatosForm) {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(guardarMovimiento, undefined);
  const ini = d.inicial;
  const [tipo, setTipo] = useState<"ingreso" | "gasto" | "traspaso">(ini?.tipo ?? "gasto");
  const [masOpciones, setMas] = useState(false);
  const [recurrente, setRecurrente] = useState(false);
  const [modo, setModo] = useState(ini?.reparto_pct ? "personalizado" : "defecto");
  const compartido = d.espacio === "compartido";
  // Si el servidor rechaza el envío, se vuelven a mostrar los valores escritos.
  const v = estado?.valores;
  const val = (campo: string, defecto?: string | null) => v?.[campo] ?? defecto ?? "";
  const cats = d.categorias.filter((c) => c.tipo === (tipo === "ingreso" ? "ingreso" : "gasto"));
  const visibles = d.cuentas.filter((c) => c.grupo !== PERSONALES || tipo === "traspaso");
  const grupos = [...new Set(visibles.map((c) => c.grupo))];
  const selectorCuenta = (name: string, def?: string | null) => (
    <select name={name} className="campo" defaultValue={def ?? ""} required>
      <option value="" disabled>Elige una cuenta</option>
      {grupos.map((g) => (
        <optgroup key={g} label={g}>
          {visibles.filter((c) => c.grupo === g).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </optgroup>
      ))}
    </select>
  );

  return (
    <form action={accion} className="tarjeta space-y-4" key={v ? JSON.stringify(v) : "inicial"}>
      {estado?.error && <p className="rounded-xl bg-gasto-claro p-3 text-sm text-gasto" role="alert">{estado.error}</p>}
      <input type="hidden" name="espacio" value={d.espacio} />
      <input type="hidden" name="id" value={ini?.id ?? ""} />
      <input type="hidden" name="tipo" value={tipo} />

      {!ini && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-fondo p-1">
          {TIPOS.map((t) => (
            <button key={t.v} type="button" onClick={() => setTipo(t.v)}
              className={`rounded-lg py-2 text-sm font-semibold ${tipo === t.v ? `${t.c} text-white` : "text-suave"}`}>
              {t.t}
            </button>
          ))}
        </div>
      )}

      <div>
        <label className="etiqueta" htmlFor="monto">Monto (COP)</label>
        <input id="monto" name="monto" inputMode="decimal" placeholder="125.000" className="campo text-2xl font-semibold" defaultValue={val("monto", ini?.monto)} required autoFocus={!ini} />
      </div>
      <div>
        <label className="etiqueta" htmlFor="descripcion">Descripción</label>
        <input id="descripcion" name="descripcion" className="campo" placeholder={tipo === "ingreso" ? "Salario" : tipo === "gasto" ? "Mercado" : "Aporte a la meta"} defaultValue={val("descripcion", ini?.descripcion)} required maxLength={200} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="etiqueta">{tipo === "ingreso" ? "Entra a la cuenta" : tipo === "traspaso" ? "Sale de" : "Sale de la cuenta"}</label>
          {selectorCuenta("account_id", val("account_id", ini?.account_id))}
        </div>
        {tipo === "traspaso" ? (
          <div>
            <label className="etiqueta">Entra a</label>
            {selectorCuenta("to_account_id", val("to_account_id", ini?.to_account_id))}
          </div>
        ) : (
          <div>
            <label className="etiqueta" htmlFor="category_id">Categoría</label>
            <select id="category_id" name="category_id" className="campo" defaultValue={val("category_id", ini?.category_id)}>
              <option value="">Sin categoría</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="etiqueta" htmlFor="fecha">Fecha</label>
          <input id="fecha" name="fecha" type="date" className="campo" defaultValue={val("fecha", ini?.fecha ?? d.hoy)} required />
        </div>
        {compartido && (
          <div>
            <label className="etiqueta" htmlFor="pagado_por">{tipo === "traspaso" ? "Quién aporta" : tipo === "ingreso" ? "Quién lo trae" : "Quién pagó"}</label>
            <select id="pagado_por" name="pagado_por" className="campo" defaultValue={val("pagado_por", ini?.pagado_por ?? d.yo)}>
              {d.miembros.map((m) => <option key={m.user_id} value={m.user_id}>{m.nombre}</option>)}
            </select>
            {tipo === "traspaso" && <p className="mt-1 text-xs text-suave">Solo puedes mover dinero de tus propias cuentas personales.</p>}
          </div>
        )}
      </div>

      {compartido && tipo === "gasto" && d.miembros.length === 2 && (
        <fieldset className="rounded-xl bg-fondo p-3">
          <legend className="etiqueta px-1">¿Cómo se reparte?</legend>
          <input type="hidden" name="reparto_modo" value={modo} />
          <div className="flex flex-wrap gap-2 text-sm">
            <button type="button" onClick={() => setModo("defecto")} className={`rounded-lg px-3 py-1.5 ${modo === "defecto" ? "bg-white font-semibold shadow-sm" : "text-suave"}`}>
              Como siempre ({d.miembros.map((m) => `${m.nombre} ${m.porcentaje_aporte} %`).join(" / ")})
            </button>
            <button type="button" onClick={() => setModo("personalizado")} className={`rounded-lg px-3 py-1.5 ${modo === "personalizado" ? "bg-white font-semibold shadow-sm" : "text-suave"}`}>
              Otro porcentaje
            </button>
          </div>
          {modo === "personalizado" && (
            <label className="mt-2 flex items-center gap-2 text-sm">
              {d.miembros[0].nombre} asume
              <input name="reparto_pct" inputMode="decimal" className="campo !w-24" defaultValue={val("reparto_pct", ini?.reparto_pct ?? "50")} /> %
              <span className="text-suave">y {d.miembros[1].nombre} el resto</span>
            </label>
          )}
        </fieldset>
      )}

      {!ini && tipo !== "traspaso" && (
        <div className="rounded-xl bg-fondo p-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="recurrente" value="si" checked={recurrente} onChange={(e) => setRecurrente(e.target.checked)} />
            Se repite (arriendo, salario, servicios…)
          </label>
          {recurrente && (
            <select name="frecuencia" className="campo mt-2" defaultValue="mensual">
              <option value="semanal">Cada semana</option>
              <option value="quincenal">Cada 14 días</option>
              <option value="mensual">Cada mes</option>
              <option value="bimestral">Cada 2 meses</option>
              <option value="trimestral">Cada 3 meses</option>
              <option value="anual">Cada año</option>
            </select>
          )}
          {recurrente && <p className="mt-1 text-xs text-suave">Se registrará automáticamente en cada fecha, sin duplicarse.</p>}
        </div>
      )}

      <button type="button" onClick={() => setMas(!masOpciones)} className="text-sm font-semibold text-marino">
        {masOpciones ? "Menos opciones" : "Más opciones (tipo, método de pago, notas)"}
      </button>
      <div className={masOpciones ? "grid gap-4 sm:grid-cols-2" : "hidden"}>
        <div>
          <label className="etiqueta" htmlFor="naturaleza">Tipo</label>
          <select id="naturaleza" name="naturaleza" className="campo" defaultValue={val("naturaleza", ini?.naturaleza ?? (recurrente ? "fijo" : "variable"))}>
            <option value="fijo">Fijo</option>
            <option value="variable">Variable</option>
            <option value="extraordinario">Extraordinario</option>
          </select>
        </div>
        <div>
          <label className="etiqueta" htmlFor="metodo_pago">Método de pago</label>
          <select id="metodo_pago" name="metodo_pago" className="campo" defaultValue={val("metodo_pago", ini?.metodo_pago)}>
            <option value="">—</option>
            <option value="efectivo">Efectivo</option>
            <option value="debito">Débito</option>
            <option value="credito">Crédito</option>
            <option value="transferencia">Transferencia</option>
            <option value="otro">Otro</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="etiqueta" htmlFor="notas">Notas</label>
          <textarea id="notas" name="notas" className="campo" rows={2} defaultValue={val("notas", ini?.notas)} />
        </div>
      </div>

      <button className="boton w-full" disabled={enviando}>{enviando ? "Guardando…" : ini ? "Guardar cambios" : "Registrar"}</button>
    </form>
  );
}
