import { contexto, fechaCorta, hoyISO } from "@/lib/datos";
import { cuentas, metas } from "@/lib/consultas";
import { progresoMeta } from "@/lib/finanzas";
import { supabaseServidor } from "@/lib/supabase/server";
import { Aviso, Cifra, Progreso, Titulo, Vacio } from "@/components/ui";
import { aportarMeta, archivarMeta, crearMeta } from "./acciones";

export default async function Metas({ searchParams }: PageProps<"/metas">) {
  const sp = await searchParams;
  const ctx = await contexto();
  const hoy = hoyISO();
  const sb = await supabaseServidor();
  const [todas, mias, comunes] = await Promise.all([
    metas(ctx),
    cuentas(ctx, "personal"),
    ctx.hogar ? cuentas(ctx, "compartido") : Promise.resolve([]),
  ]);
  const ids = todas.map((m) => m.id);
  const [{ data: participantes }, { data: aportes }, { data: historial }] = await Promise.all([
    ids.length ? sb.from("goal_members").select("goal_id, user_id, porcentaje").in("goal_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? sb.from("v_aportes_meta").select("goal_id, user_id, aportado").in("goal_id", ids) : Promise.resolve({ data: [] }),
    ids.length
      ? sb.from("transactions").select("id, fecha, monto, pagado_por, account_id, to_account_id")
          .eq("tipo", "traspaso").in("to_account_id", todas.map((m) => m.account_id)).order("fecha", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] }),
  ]);
  const nombre = new Map(ctx.miembros.map((m) => [m.user_id, m.nombre]));
  nombre.set(ctx.userId, ctx.nombre);
  const origenes = (compartida: boolean) => [
    ...mias.filter((c) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada).map((c) => ({ id: c.account_id, n: `${c.nombre} (mía)` })),
    ...(compartida ? comunes.filter((c) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada).map((c) => ({ id: c.account_id, n: `${c.nombre} (compartida)` })) : []),
  ];

  return (
    <div className="space-y-5">
      <Titulo>Metas de ahorro</Titulo>
      {sp.error && <Aviso>{String(sp.error)}</Aviso>}
      {sp.ok && <Aviso tipo="ok">{sp.ok === "aporte" ? "Aporte registrado." : "Meta creada."}</Aviso>}

      {todas.length === 0 && <Vacio>Todavía no hay metas. Crea la primera abajo.</Vacio>}
      <div className="grid gap-4 lg:grid-cols-2">
        {todas.map((m) => {
          const parts = (participantes ?? []).filter((p) => p.goal_id === m.id).map((p) => ({ user_id: p.user_id, porcentaje: Number(p.porcentaje) }));
          const p = progresoMeta(m.monto_objetivo, m.acumulado, hoy, m.fecha_limite, parts);
          const ap = (aportes ?? []).filter((a) => a.goal_id === m.id);
          const hist = (historial ?? []).filter((h) => h.to_account_id === m.account_id).slice(0, 5);
          const compartida = !!m.household_id;
          return (
            <article key={m.id} className="tarjeta space-y-3">
              <header className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-suave">
                    {compartida ? "Compartida" : "Personal"}{m.es_independencia ? " · Independencia" : ""}
                  </p>
                  <h2 className="text-lg font-semibold">{m.nombre}</h2>
                  {m.descripcion && <p className="text-sm text-suave">{m.descripcion}</p>}
                </div>
                <form action={archivarMeta}><input type="hidden" name="id" value={m.id} /><button className="boton-peligro">Archivar</button></form>
              </header>
              <div>
                <div className="mb-1 flex justify-between text-sm">
                  <span><Cifra c={m.acumulado} className="font-semibold" /> de <Cifra c={m.monto_objetivo} /></span>
                  <span className="font-semibold">{String(p.porcentaje).replace(".", ",")} %</span>
                </div>
                <Progreso pct={p.porcentaje} />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-suave">Falta</dt><dd><Cifra c={p.pendiente} className="font-semibold" /></dd></div>
                <div><dt className="text-suave">Fecha límite</dt><dd>{m.fecha_limite ? `${fechaCorta(m.fecha_limite)} (${p.meses} meses)` : "Sin fecha"}</dd></div>
                {p.aporteMensual !== null && (
                  <div className="col-span-2"><dt className="text-suave">Para llegar a tiempo hay que ahorrar</dt>
                    <dd><Cifra c={p.aporteMensual} className="font-semibold" /> al mes
                      {p.aportePorPersona.length > 0 && (
                        <span className="text-suave"> ({p.aportePorPersona.map((x, i) => (
                          <span key={x.user_id}>{i > 0 && " · "}{nombre.get(x.user_id)}: <Cifra c={x.mensual} /></span>
                        ))})</span>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
              {compartida && ap.length > 0 && (
                <div className="rounded-xl bg-fondo p-3 text-sm">
                  <p className="mb-1 font-semibold">Aportado por cada uno</p>
                  {ap.map((a) => (
                    <p key={a.user_id} className="flex justify-between">
                      <span>{nombre.get(a.user_id)} {parts.find((x) => x.user_id === a.user_id) ? <span className="text-suave">(pactado {parts.find((x) => x.user_id === a.user_id)!.porcentaje} %)</span> : null}</span>
                      <Cifra c={a.aportado} />
                    </p>
                  ))}
                </div>
              )}
              {hist.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-suave">Últimos aportes</summary>
                  <ul className="mt-1">
                    {hist.map((h) => (
                      <li key={h.id} className="flex justify-between py-0.5">
                        <span>{fechaCorta(h.fecha)} · {nombre.get(h.pagado_por) ?? ""}</span><Cifra c={h.monto} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <form action={aportarMeta} className="grid grid-cols-2 gap-2 border-t border-borde pt-3">
                <input type="hidden" name="goal_id" value={m.id} />
                <input type="hidden" name="fecha" value={hoy} />
                <input name="monto" placeholder="Monto" inputMode="decimal" className="campo" required />
                <select name="desde" className="campo" required defaultValue="">
                  <option value="" disabled>Desde / hacia</option>
                  {origenes(compartida).map((o) => <option key={o.id} value={o.id}>{o.n}</option>)}
                </select>
                <button className="boton col-span-1">Aportar</button>
                <button name="retiro" value="si" className="boton-sec col-span-1">Retirar</button>
              </form>
            </article>
          );
        })}
      </div>

      <form action={crearMeta} className="tarjeta grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Nueva meta</h2>
        <div>
          <label className="etiqueta">¿De quién?</label>
          <select name="espacio" className="campo" defaultValue={ctx.hogar ? "compartido" : "personal"}>
            <option value="personal">Personal (solo mía)</option>
            {ctx.hogar && <option value="compartido">Compartida (de los dos)</option>}
          </select>
        </div>
        <div><label className="etiqueta">Nombre</label><input name="nombre" className="campo" placeholder="Fondo de emergencia" required /></div>
        <div><label className="etiqueta">Cantidad objetivo</label><input name="objetivo" inputMode="decimal" className="campo" placeholder="10.000.000" required /></div>
        <div><label className="etiqueta">Fecha límite (opcional)</label><input name="fecha_limite" type="date" min={hoy} className="campo" /></div>
        {ctx.miembros.length === 2 && (
          <div className="sm:col-span-2">
            <label className="etiqueta">Si es compartida: ¿qué porcentaje aporta {ctx.miembros[0].nombre}?</label>
            <div className="flex items-center gap-2 text-sm">
              <input name="pct_primero" inputMode="decimal" defaultValue={String(ctx.miembros[0].porcentaje_aporte)} className="campo !w-24" /> %
              <span className="text-suave">({ctx.miembros[1].nombre} aporta el resto; puede ser según lo que gana cada uno)</span>
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="es_independencia" value="si" /> Es el ahorro para independizarnos</label>
          </div>
        )}
        <div className="sm:col-span-2"><label className="etiqueta">Descripción (opcional)</label><input name="descripcion" className="campo" /></div>
        <button className="boton sm:col-span-2">Crear meta</button>
      </form>
    </div>
  );
}
