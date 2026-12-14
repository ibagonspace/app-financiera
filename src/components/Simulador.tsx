"use client";
import { useMemo, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  ESCENARIOS, aCentavos, formatear, simularIndependencia, type ItemPlan, type PersonaPlan, type Supuestos,
} from "@/lib/finanzas";
import { guardarPlan } from "@/app/(app)/independencia/acciones";

type Item = ItemPlan & { tipo: "inicial" | "mensual" };
type DatosPersona = Omit<PersonaPlan, "ahorroActual" | "nombre"> & { ahorroExtra: number };

export interface DatosSimulador {
  hoy: string;
  fechaObjetivo: string | null;
  mesesFondo: number;
  items: Item[];
  personas: (DatosPersona & { nombre: string; ahorroEnMeta: number; ingresoReal: number | null })[];
  yo: string;
}

const aTexto = (c: number) => (c === 0 ? "" : new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(c / 100));
const leer = (t: string) => {
  if (t.trim() === "") return 0;
  try { return aCentavos(t); } catch { return null; }
};

function CampoDinero({ valor, onCambio, etiqueta, ayuda }: { valor: number; onCambio: (c: number) => void; etiqueta?: string; ayuda?: string }) {
  const [texto, setTexto] = useState(aTexto(valor));
  const [malo, setMalo] = useState(false);
  return (
    <label className="block">
      {etiqueta && <span className="etiqueta">{etiqueta}</span>}
      <input
        className={`campo ${malo ? "!border-gasto" : ""}`} inputMode="decimal" value={texto} placeholder="0"
        onChange={(e) => {
          setTexto(e.target.value);
          const c = leer(e.target.value);
          setMalo(c === null);
          if (c !== null) onCambio(c);
        }}
        onBlur={() => { const c = leer(texto); if (c !== null) setTexto(aTexto(c)); }}
      />
      {ayuda && <span className="mt-0.5 block text-xs text-suave">{ayuda}</span>}
    </label>
  );
}

const ESTADO = {
  listos: { t: "¡Listos para independizarse!", c: "bg-ingreso text-white" },
  casi: { t: "Casi listos", c: "bg-alerta text-white" },
  todavia_no: { t: "Todavía no", c: "bg-gasto text-white" },
};

export function Simulador(d: DatosSimulador) {
  const [fecha, setFecha] = useState(d.fechaObjetivo ?? "");
  const [items, setItems] = useState<Item[]>(d.items);
  const [personas, setPersonas] = useState(d.personas);
  const [escenario, setEscenario] = useState<"personalizado" | keyof typeof ESCENARIOS>("personalizado");
  const [mesesFondo, setMesesFondo] = useState(d.mesesFondo);
  const [guardando, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<{ ok: boolean; t: string } | null>(null);

  const supuestos: Supuestos = useMemo(() => (escenario === "personalizado"
    ? { nombre: "Tus datos", ajusteIngresosPct: 0, ajusteGastosPct: 0, mesesFondoEmergencia: mesesFondo }
    : ESCENARIOS[escenario]), [escenario, mesesFondo]);

  const sumaPct = personas.reduce((a, p) => a + p.aportePct, 0);
  const resultado = useMemo(() => {
    if (Math.abs(sumaPct - 100) > 0.001) return null;
    return simularIndependencia({
      hoy: d.hoy, fechaObjetivo: fecha || null, supuestos,
      gastosIniciales: items.filter((i) => i.tipo === "inicial"),
      gastosMensuales: items.filter((i) => i.tipo === "mensual"),
      personas: personas.map((p) => ({ ...p, ahorroActual: p.ahorroEnMeta + p.ahorroExtra })),
    });
  }, [d.hoy, fecha, supuestos, items, personas, sumaPct]);

  const cambiarPersona = (i: number, cambios: Partial<DatosSimulador["personas"][number]>) =>
    setPersonas((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambios } : p)));
  const cambiarItem = (i: number, cambios: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...cambios } : x)));

  const guardar = () => iniciar(async () => {
    const r = await guardarPlan(JSON.stringify({
      fecha_objetivo: fecha || null,
      meses_fondo_emergencia: mesesFondo,
      items: items.filter((i) => i.concepto.trim()),
      personas: Object.fromEntries(personas.map((p) => [p.user_id, {
        ingresoMensual: p.ingresoMensual, gastosHoy: p.gastosHoy, gastosPersonalesDespues: p.gastosPersonalesDespues,
        cuotasDeuda: p.cuotasDeuda, ahorroExtra: p.ahorroExtra, ingresoFijoPct: p.ingresoFijoPct, aportePct: p.aportePct,
      }])),
    }));
    setMensaje(r.ok ? { ok: true, t: "Plan guardado." } : { ok: false, t: r.error ?? "No se pudo guardar" });
  });

  const listaItems = (tipo: "inicial" | "mensual") => (
    <div className="space-y-2">
      {items.map((it, i) => it.tipo !== tipo ? null : (
        <div key={i} className="grid grid-cols-[1fr_8rem_auto_auto] items-center gap-2">
          <input className="campo" value={it.concepto} onChange={(e) => cambiarItem(i, { concepto: e.target.value })} aria-label="Concepto" />
          <CampoDinero valor={it.monto} onCambio={(c) => cambiarItem(i, { monto: c })} />
          {tipo === "mensual" ? (
            <label className="flex items-center gap-1 text-xs text-suave" title="Esencial: cuenta para el fondo de emergencia">
              <input type="checkbox" checked={it.esencial} onChange={(e) => cambiarItem(i, { esencial: e.target.checked })} /> Esencial
            </label>
          ) : <span />}
          <button type="button" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="text-suave hover:text-gasto" aria-label="Quitar">
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setItems((xs) => [...xs, { tipo, concepto: "", monto: 0, esencial: true }])} className="flex items-center gap-1 text-sm font-semibold text-marino">
        <Plus size={14} /> Agregar
      </button>
    </div>
  );

  const r = resultado;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
      <div className="space-y-5">
        <section className="tarjeta space-y-3">
          <h2 className="font-semibold">A. Gastos iniciales (para mudarse)</h2>
          {listaItems("inicial")}
        </section>
        <section className="tarjeta space-y-3">
          <h2 className="font-semibold">B. Gastos mensuales viviendo juntos</h2>
          {listaItems("mensual")}
        </section>
        <section className="tarjeta grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">C. Fondo de emergencia y fecha</h2>
          <label>
            <span className="etiqueta">Meses de gastos esenciales</span>
            <input type="number" min={0} max={24} step={0.5} className="campo" value={mesesFondo}
              onChange={(e) => setMesesFondo(Number(e.target.value))} disabled={escenario !== "personalizado"} />
          </label>
          <label>
            <span className="etiqueta">Fecha objetivo de mudanza</span>
            <input type="date" className="campo" value={fecha} min={d.hoy} onChange={(e) => setFecha(e.target.value)} />
          </label>
        </section>
        <section className="tarjeta space-y-4">
          <h2 className="font-semibold">D. Cada persona</h2>
          <p className="text-xs text-suave">Estos valores del plan los ven ambos. Tus movimientos personales siguen siendo privados.</p>
          {personas.map((p, i) => (
            <fieldset key={p.user_id} className="grid gap-3 rounded-xl bg-fondo p-3 sm:grid-cols-2">
              <legend className="px-1 font-semibold">{p.nombre}</legend>
              <CampoDinero etiqueta="Ingreso mensual" valor={p.ingresoMensual} onCambio={(c) => cambiarPersona(i, { ingresoMensual: c })}
                ayuda={p.ingresoReal !== null ? `Promedio registrado (3 meses): ${formatear(p.ingresoReal)}` : undefined} />
              <CampoDinero etiqueta="Gastos mensuales hoy" valor={p.gastosHoy} onCambio={(c) => cambiarPersona(i, { gastosHoy: c })} ayuda="Lo que gasta hoy cada mes" />
              <CampoDinero etiqueta="Gastos personales después" valor={p.gastosPersonalesDespues} onCambio={(c) => cambiarPersona(i, { gastosPersonalesDespues: c })} ayuda="Aparte de los del hogar" />
              <CampoDinero etiqueta="Cuotas de deudas personales al mes" valor={p.cuotasDeuda} onCambio={(c) => cambiarPersona(i, { cuotasDeuda: c })} />
              <CampoDinero etiqueta="Ahorro fuera de la app" valor={p.ahorroExtra} onCambio={(c) => cambiarPersona(i, { ahorroExtra: c })}
                ayuda={`En la meta de independencia ya aportó ${formatear(p.ahorroEnMeta)}`} />
              <label>
                <span className="etiqueta">% del ingreso que es fijo</span>
                <input type="number" min={0} max={100} className="campo" value={p.ingresoFijoPct} onChange={(e) => cambiarPersona(i, { ingresoFijoPct: Number(e.target.value) })} />
              </label>
              <label className="sm:col-span-2">
                <span className="etiqueta">% de los costos que asume</span>
                <input type="number" min={0} max={100} className="campo" value={p.aportePct} onChange={(e) => {
                  const v = Number(e.target.value);
                  setPersonas((ps) => ps.length === 2 ? ps.map((x, j) => ({ ...x, aportePct: j === i ? v : 100 - v })) : ps.map((x, j) => (j === i ? { ...x, aportePct: v } : x)));
                }} />
              </label>
            </fieldset>
          ))}
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 text-sm shadow-sm">
          {(["personalizado", "conservador", "equilibrado", "optimista"] as const).map((e) => (
            <button key={e} type="button" onClick={() => setEscenario(e)}
              className={`rounded-lg py-1.5 font-semibold ${escenario === e ? "bg-marino text-white" : "text-suave"}`}>
              {e === "personalizado" ? "Tus datos" : ESCENARIOS[e].nombre}
            </button>
          ))}
        </div>
        {escenario !== "personalizado" && (
          <p className="rounded-xl bg-marino-claro p-3 text-xs text-marino">
            Supuestos de este escenario: ingresos {supuestos.ajusteIngresosPct >= 0 ? "+" : ""}{supuestos.ajusteIngresosPct} %, gastos +{supuestos.ajusteGastosPct} %, fondo de {supuestos.mesesFondoEmergencia} meses. Es una proyección, no datos reales.
          </p>
        )}
        {!r ? (
          <p className="tarjeta text-sm text-gasto">Los porcentajes de costos deben sumar 100 % (ahora suman {sumaPct} %).</p>
        ) : (
          <>
            <div className="tarjeta text-center">
              <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${ESTADO[r.preparacion.estado].c}`}>{ESTADO[r.preparacion.estado].t}</span>
              <p className="mt-2 text-4xl font-bold">{r.preparacion.puntaje}<span className="text-lg text-suave">/100</span></p>
              <p className="text-xs text-suave">Indicador de preparación financiera</p>
              <ul className="mt-3 space-y-1 text-left text-xs">
                {r.preparacion.componentes.map((c) => (
                  <li key={c.clave} title={c.explicacion}>
                    <div className="flex justify-between"><span>{c.nombre}</span><span className="cifra">{c.puntos}/{c.maximo}</span></div>
                    <div className="h-1.5 rounded-full bg-borde"><div className="h-full rounded-full bg-ahorro" style={{ width: `${(c.puntos / c.maximo) * 100}%` }} /></div>
                    <p className="text-suave">{c.explicacion}</p>
                  </li>
                ))}
              </ul>
              {r.preparacion.bloqueos.length > 0 && (
                <ul className="mt-3 rounded-lg bg-gasto-claro p-2 text-left text-xs text-gasto">
                  {r.preparacion.bloqueos.map((b) => <li key={b}>• {b}</li>)}
                </ul>
              )}
            </div>
            <div className="tarjeta space-y-1.5 text-sm">
              <Fila t="Gastos iniciales" v={r.capitalInicial} />
              <Fila t={`Fondo de emergencia (${r.supuestos.mesesFondoEmergencia} meses)`} v={r.fondoEmergencia} />
              <Fila t="Capital necesario" v={r.capitalNecesario} fuerte />
              <Fila t="Ya ahorrado" v={r.ahorroDisponible} tono="text-ingreso" />
              <Fila t="Falta" v={r.pendiente} fuerte tono="text-gasto" />
              <hr className="border-borde" />
              <Fila t="Capacidad de ahorro mensual" v={r.capacidadAhorroMensual} />
              <p className="flex justify-between"><span className="text-suave">Tiempo estimado</span>
                <b>{r.mesesEstimados === null ? "No alcanzan a ahorrar" : r.mesesEstimados === 0 ? "Ya" : `${r.mesesEstimados} meses (${r.fechaEstimada?.split("-").reverse().join("/")})`}</b></p>
              {r.ahorroMensualNecesario !== null && (
                <p className={`rounded-lg p-2 text-xs ${r.objetivoAlcanzable ? "bg-ahorro-claro text-ahorro" : "bg-gasto-claro text-gasto"}`}>
                  Para la fecha objetivo deben ahorrar {formatear(r.ahorroMensualNecesario)} al mes.
                  {r.objetivoAlcanzable ? " Les alcanza." : ` Les faltan ${formatear(r.ahorroMensualNecesario - r.capacidadAhorroMensual)} al mes.`}
                </p>
              )}
              <hr className="border-borde" />
              <Fila t="Gastos mensuales viviendo juntos" v={r.gastosMensualesDespues} />
              <Fila t="Balance mensual después" v={r.balanceMensualDespues} fuerte tono={r.balanceMensualDespues < 0 ? "text-gasto" : "text-ingreso"} />
              {r.margenPct !== null && <p className="text-xs text-suave">Margen: {String(r.margenPct).replace(".", ",")} % de los ingresos.</p>}
            </div>
            <div className="tarjeta space-y-2 text-sm">
              <p className="font-semibold">Por persona</p>
              {r.personas.map((p) => (
                <div key={p.user_id} className="rounded-lg bg-fondo p-2">
                  <p className="font-semibold">{p.nombre}</p>
                  <Fila t="Le toca reunir" v={p.aporteAsignado} />
                  {p.aporteMensualNecesario !== null && <Fila t="Ahorro mensual para la fecha" v={p.aporteMensualNecesario} />}
                  <Fila t="Capacidad de ahorro hoy" v={p.capacidadAhorro} />
                  <Fila t="Su parte de los gastos del hogar" v={p.parteGastosMensuales} />
                  <Fila t="Le queda al mes después" v={p.balanceDespues} tono={p.balanceDespues < 0 ? "text-gasto" : ""} />
                </div>
              ))}
            </div>
          </>
        )}
        <button type="button" onClick={guardar} disabled={guardando} className="boton w-full">{guardando ? "Guardando…" : "Guardar plan"}</button>
        {mensaje && <p className={`text-center text-sm ${mensaje.ok ? "text-ahorro" : "text-gasto"}`}>{mensaje.t}</p>}
      </aside>
    </div>
  );
}

function Fila({ t, v, fuerte, tono = "" }: { t: string; v: number; fuerte?: boolean; tono?: string }) {
  return (
    <p className="flex justify-between gap-2">
      <span className="text-suave">{t}</span>
      <span className={`cifra ${fuerte ? "font-semibold" : ""} ${tono}`}>{v < 0 ? "−" : ""}{formatear(Math.abs(v))}</span>
    </p>
  );
}
