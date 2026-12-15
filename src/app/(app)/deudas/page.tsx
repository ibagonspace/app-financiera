import { AlertTriangle } from "lucide-react";
import { contexto, fechaCorta, hoyISO } from "@/lib/datos";
import { categorias, cuentas, deudas } from "@/lib/consultas";
import {
  aCentavos, interesDelMes, planDePago, proximoPago, proyectarDeuda, sumar, sumarMeses, tasaMensual,
  type DeudaPlan, type PlanDeudas,
} from "@/lib/finanzas";
import { supabaseServidor } from "@/lib/supabase/server";
import { Aviso, Cifra, Indicador, Progreso, Titulo, Vacio } from "@/components/ui";
import { archivarDeuda, cargarInteresTarjeta, comprarConTarjeta, crearDeuda, pagarDeuda, pagarTarjeta } from "./acciones";

const pct = (x: number, dec = 1) => x.toFixed(dec).replace(".", ",");
const enMeses = (n: number) => {
  const a = Math.floor(n / 12), m = n % 12;
  return [a && `${a} año${a > 1 ? "s" : ""}`, m && `${m} mes${m > 1 ? "es" : ""}`].filter(Boolean).join(" y ") || "0 meses";
};
/** Valor para un campo editable: "1300000" o "1300000,50" (lo que entiende aCentavos). */
const sinDecimales = (c: number) => `${Math.floor(c / 100)}${c % 100 ? `,${String(c % 100).padStart(2, "0")}` : ""}`;

export default async function Deudas({ searchParams }: PageProps<"/deudas">) {
  const sp = await searchParams;
  const ctx = await contexto();
  const hoy = hoyISO();
  const sb = await supabaseServidor();
  type Pago = { id: string; debt_id: string; fecha: string; capital: number; interes: number; pagado_por: string };
  const [todas, mias, comunes, catsMias, catsComunes, pagosVisibles] = await Promise.all([
    deudas(ctx),
    cuentas(ctx, "personal"),
    ctx.hogar ? cuentas(ctx, "compartido") : Promise.resolve([]),
    categorias(ctx, "personal"),
    ctx.hogar ? categorias(ctx, "compartido") : Promise.resolve([]),
    // Pagos de las deudas activas, en la misma ronda (RLS ya limita a las que veo).
    sb.from("debt_payments").select("id, debt_id, fecha, capital, interes, pagado_por, debts!inner(archivada)")
      .eq("debts.archivada", false).order("fecha", { ascending: false }).limit(200)
      .then(({ data }) => (data ?? []).map(({ id, debt_id, fecha, capital, interes, pagado_por }) => ({ id, debt_id, fecha, capital, interes, pagado_por }) as Pago)),
  ]);
  const ids = new Set(todas.map((d) => d.id));
  const pagos = pagosVisibles.filter((p) => ids.has(p.debt_id));

  const nombre = new Map(ctx.miembros.map((m) => [m.user_id, m.nombre]));
  nombre.set(ctx.userId, ctx.nombre);
  // De dónde puede salir un pago: cuentas con plata (no metas ni tarjetas).
  // En una deuda compartida también vale la cuenta personal de quien paga.
  // Un pago de deuda es un gasto: en compartidas, solo desde cuentas compartidas.
  // Un pago de tarjeta es un traspaso: en compartidas vale también la cuenta personal de quien paga.
  const conPlata = (c: { tipo: string; archivada: boolean }) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada;
  const pagables = (compartida: boolean, tarjeta = false) =>
    (compartida ? (tarjeta ? [...comunes, ...mias] : comunes) : mias).filter(conPlata);
  const gastosDe = (compartida: boolean) => (compartida ? catsComunes : catsMias).filter((c) => c.tipo === "gasto");

  const vivas = todas.filter((d) => d.saldo_pendiente > 0);
  const totalPendiente = sumar(vivas.map((d) => d.saldo_pendiente));
  const totalCuotas = sumar(vivas.map((d) => d.cuota_mensual));
  const interesesPagados = sumar(todas.map((d) => d.intereses_pagados));

  const plan: DeudaPlan[] = vivas.map((d) => ({ id: d.id, nombre: d.nombre, saldo: d.saldo_pendiente, tasaEA: d.tasa_ea, cuota: d.cuota_mensual }));
  let extra = 0;
  try { extra = sp.extra ? aCentavos(String(sp.extra)) : 0; } catch { extra = 0; }
  const minimo = planDePago(plan, 0, "minimo");
  const estrategias: PlanDeudas[] = plan.length ? [minimo, planDePago(plan, extra, "avalancha"), planDePago(plan, extra, "bola_de_nieve")] : [];
  const nombreEstrategia = { minimo: "Solo las cuotas", avalancha: "Avalancha (primero la de mayor interés)", bola_de_nieve: "Bola de nieve (primero la más pequeña)" };

  return (
    <div className="space-y-5">
      <Titulo>Deudas</Titulo>
      {sp.error && <Aviso>{String(sp.error)}</Aviso>}
      {sp.ok && <Aviso tipo="ok">{({
        pago: "Pago registrado: quedó como gasto y bajó el saldo de la deuda.",
        pago_tarjeta: "Pago de tarjeta registrado: la plata pasó de tu cuenta a la tarjeta y bajó la deuda. No cuenta como gasto nuevo.",
        compra: "Compra registrada: cuenta como gasto del mes y subió la deuda de la tarjeta.",
        cargo: "Cargo registrado: quedó como gasto en Deudas y subió la deuda de la tarjeta.",
        tarjeta: "Tarjeta creada. Registra cada compra con ella y, al pagar, usa \"Pagar tarjeta\".",
      } as Record<string, string>)[String(sp.ok)] ?? "Deuda registrada."}</Aviso>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Total pendiente" valor={totalPendiente} tono={totalPendiente > 0 ? "malo" : "neutro"} nota={ctx.hogar ? "Tuyas y compartidas" : undefined} />
        <Indicador titulo="Cuotas al mes" valor={totalCuotas} nota="Se restan de la capacidad de ahorro" />
        <Indicador titulo="Intereses pagados" valor={interesesPagados} nota="Incluye los cobrados por tarjetas" />
        <div className="tarjeta">
          <p className="text-xs font-medium uppercase tracking-wide text-suave">Libres de deudas</p>
          <p className="mt-1 text-xl font-semibold sm:text-2xl">
            {plan.length === 0 ? "Ya" : minimo.meses === null ? "—" : fechaCorta(sumarMeses(hoy, minimo.meses))}
          </p>
          <p className="mt-1 text-xs text-suave">
            {plan.length === 0 ? "No hay deudas pendientes" : minimo.meses === null ? "Las cuotas no alcanzan a pagarlas" : `Pagando solo las cuotas (${enMeses(minimo.meses)})`}
          </p>
        </div>
      </section>

      {todas.length === 0 && <Vacio>No hay deudas registradas. Si tienen alguna (tarjeta, crédito, préstamo), regístrenla abajo para que cuente en el plan.</Vacio>}

      <div className="grid gap-4 lg:grid-cols-2">
        {todas.map((d) => {
          const compartida = !!d.household_id;
          const proy = proyectarDeuda(d.saldo_pendiente, d.tasa_ea, d.cuota_mensual, hoy);
          const pagada = d.saldo_pendiente === 0;
          const tarjeta = d.es_tarjeta;
          const usoCupo = d.cupo ? (d.saldo_pendiente / d.cupo) * 100 : 0;
          const cats = gastosDe(compartida);
          const avance = d.saldo_inicial > 0 ? (d.capital_pagado / d.saldo_inicial) * 100 : 0;
          const interesSugerido = Math.min(interesDelMes(d.saldo_pendiente, d.tasa_ea), d.cuota_mensual || Infinity);
          const montoSugerido = Math.min(d.cuota_mensual || d.saldo_pendiente, d.saldo_pendiente + interesSugerido);
          const hist = (pagos ?? []).filter((p) => p.debt_id === d.id).slice(0, 6);
          const proxima = d.dia_pago ? proximoPago(hoy, d.dia_pago) : null;
          const ctasPago = pagables(compartida, d.es_tarjeta);
          const tarde = d.fecha_vencimiento && proy.fechaFin && proy.fechaFin > d.fecha_vencimiento;
          return (
            <article key={d.id} className="tarjeta space-y-3">
              <header className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-suave">
                    {tarjeta ? "Tarjeta de crédito · " : ""}{compartida ? `${tarjeta ? "compartida" : "Compartida"} · responsable: ${nombre.get(d.responsable) ?? "—"}` : tarjeta ? "personal" : "Personal"}
                  </p>
                  <h2 className="text-lg font-semibold">{d.nombre}</h2>
                  {d.acreedor && <p className="text-sm text-suave">{d.acreedor}</p>}
                </div>
                <form action={archivarDeuda}><input type="hidden" name="id" value={d.id} /><button className="boton-peligro">Archivar</button></form>
              </header>

              {tarjeta ? (
                <div>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>Debe <Cifra c={d.saldo_pendiente} className="font-semibold" />{d.cupo ? <> de un cupo de <Cifra c={d.cupo} /></> : null}</span>
                    {d.cupo_disponible !== null && <span>Disponible <Cifra c={d.cupo_disponible} className="font-semibold" /></span>}
                  </div>
                  {d.cupo ? <Progreso pct={usoCupo} /> : null}
                </div>
              ) : (
                <div>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>Debe <Cifra c={d.saldo_pendiente} className="font-semibold" /> de <Cifra c={d.saldo_inicial} /></span>
                    <span className="font-semibold">{pct(avance, 0)} % pagado</span>
                  </div>
                  <Progreso pct={avance} />
                </div>
              )}

              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-suave">Interés</dt><dd>{d.tasa_ea > 0 ? <>{pct(d.tasa_ea, 2)} % E.A. <span className="text-suave">({pct(tasaMensual(d.tasa_ea) * 100, 2)} % mes)</span></> : "Sin intereses"}</dd></div>
                <div><dt className="text-suave">{tarjeta ? "Pago mínimo" : "Cuota"}</dt><dd><Cifra c={d.cuota_mensual} />{proxima && <span className="text-suave"> · próxima {fechaCorta(proxima)}</span>}</dd></div>
                {!pagada && (
                  <div className="col-span-2">
                    <dt className="text-suave">{tarjeta ? "Proyección pagando ese valor, sin compras nuevas" : "Proyección pagando la cuota"}</dt>
                    <dd>
                      {proy.meses === null
                        ? <span className="flex items-center gap-1 font-semibold text-gasto"><AlertTriangle size={14} /> La cuota no alcanza a cubrir los intereses: la deuda no baja.</span>
                        : <>Terminan en <b>{enMeses(proy.meses)}</b> ({fechaCorta(proy.fechaFin!)}){proy.interesesFuturos ? <>, pagando <Cifra c={proy.interesesFuturos} /> más en intereses</> : null}.</>}
                      {tarde && <span className="block text-gasto">Con esta cuota terminan después del vencimiento ({fechaCorta(d.fecha_vencimiento!)}).</span>}
                    </dd>
                  </div>
                )}
                {(d.plazo_meses || d.fecha_vencimiento) && (
                  <div className="col-span-2 text-suave">
                    {d.plazo_meses ? `Plazo: ${d.plazo_meses} meses desde ${fechaCorta(d.fecha_inicio)}` : ""}
                    {d.plazo_meses && d.fecha_vencimiento ? " · " : ""}
                    {d.fecha_vencimiento ? `Vence: ${fechaCorta(d.fecha_vencimiento)}` : ""}
                  </div>
                )}
                {d.intereses_pagados > 0 && <div className="col-span-2 text-suave">{tarjeta ? "Intereses y cargos cobrados" : "Intereses pagados"} hasta hoy: <Cifra c={d.intereses_pagados} /></div>}
              </dl>

              {hist.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-suave">{tarjeta ? "Pagos y cargos" : "Historial de pagos"} ({d.numero_pagos})</summary>
                  <ul className="mt-1 divide-y divide-borde">
                    {hist.map((p) => (
                      <li key={p.id} className="flex justify-between py-1">
                        <span>{fechaCorta(p.fecha)}{compartida ? ` · ${nombre.get(p.pagado_por) ?? ""}` : ""}</span>
                        {tarjeta ? (
                          <span>{p.capital > 0 ? <>Pago <Cifra c={p.capital} /></> : <span className="text-gasto">Cargo <Cifra c={p.interes} /></span>}</span>
                        ) : (
                          <span><Cifra c={p.capital + p.interes} /> <span className="text-xs text-suave">(capital <Cifra c={p.capital} /> · interés <Cifra c={p.interes} />)</span></span>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {tarjeta ? (
                <div className="space-y-3 border-t border-borde pt-3">
                  {cats.length > 0 && (
                    <form action={comprarConTarjeta} className="grid grid-cols-2 gap-2">
                      <h3 className="col-span-2 text-sm font-semibold">Registrar compra</h3>
                      <input type="hidden" name="deuda" value={d.id} />
                      <div><label className="etiqueta">Valor</label><input name="monto" inputMode="decimal" className="campo" placeholder="85.000" required /></div>
                      <div><label className="etiqueta">Qué fue</label><input name="descripcion" className="campo" placeholder="Mercado" maxLength={120} required /></div>
                      <div><label className="etiqueta">Categoría</label>
                        <select name="categoria" className="campo" required defaultValue="">
                          <option value="" disabled>Elige…</option>
                          {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                        </select>
                      </div>
                      <div><label className="etiqueta">Fecha</label><input name="fecha" type="date" defaultValue={hoy} max={hoy} className="campo" required /></div>
                      <p className="col-span-2 text-xs text-suave">Cuenta como gasto del mes y sube la deuda de la tarjeta. También puedes registrarla en Movimientos eligiendo la cuenta &quot;{`Tarjeta ${d.nombre}`}&quot;.</p>
                      <button className="boton-sec col-span-2">Registrar compra</button>
                    </form>
                  )}
                  {pagada ? (
                    <p className="rounded-xl bg-ahorro-claro p-3 text-sm font-semibold text-ahorro">Al día: no debes nada en esta tarjeta.</p>
                  ) : ctasPago.length === 0 ? (
                    <p className="text-sm text-suave">Para pagarla hace falta una cuenta con plata (banco o efectivo).</p>
                  ) : (
                    <form action={pagarTarjeta} className="grid grid-cols-2 gap-2 border-t border-borde pt-3">
                      <h3 className="col-span-2 text-sm font-semibold">Pagar tarjeta</h3>
                      <input type="hidden" name="deuda" value={d.id} />
                      <div><label className="etiqueta">Pago</label><input name="monto" inputMode="decimal" defaultValue={sinDecimales(Math.min(d.cuota_mensual || d.saldo_pendiente, d.saldo_pendiente))} className="campo" required /></div>
                      <div><label className="etiqueta">Sale de</label>
                        <select name="cuenta" className="campo" required defaultValue={ctasPago[0].account_id}>
                          {ctasPago.map((c) => <option key={c.account_id} value={c.account_id}>{c.nombre}{compartida && c.owner_user_id ? " (personal)" : ""}</option>)}
                        </select>
                      </div>
                      <div className="col-span-2"><label className="etiqueta">Fecha</label><input name="fecha" type="date" defaultValue={hoy} max={hoy} className="campo" required /></div>
                      <p className="col-span-2 text-xs text-suave">La plata pasa de tu cuenta a la tarjeta: baja la deuda y no cuenta como gasto, porque cada compra ya se contó.</p>
                      <button className="boton col-span-2">Pagar tarjeta</button>
                    </form>
                  )}
                  <details className="text-sm">
                    <summary className="cursor-pointer text-suave">El banco cobró intereses o cuota de manejo</summary>
                    <form action={cargarInteresTarjeta} className="mt-2 grid grid-cols-2 gap-2">
                      <input type="hidden" name="deuda" value={d.id} />
                      <div><label className="etiqueta">Concepto</label>
                        <select name="concepto" className="campo" defaultValue="Intereses">
                          <option>Intereses</option><option>Cuota de manejo</option>
                        </select>
                      </div>
                      <div><label className="etiqueta">Valor (del extracto)</label><input name="monto" inputMode="decimal" className="campo" required /></div>
                      <div className="col-span-2"><label className="etiqueta">Fecha</label><input name="fecha" type="date" defaultValue={hoy} max={hoy} className="campo" required /></div>
                      <button className="boton-sec col-span-2">Registrar cargo</button>
                    </form>
                  </details>
                </div>
              ) : pagada ? (
                <p className="rounded-xl bg-ahorro-claro p-3 text-sm font-semibold text-ahorro">¡Pagada! Pueden archivarla.</p>
              ) : ctasPago.length === 0 ? (
                <p className="text-sm text-suave">Para registrar pagos hace falta una cuenta {compartida ? "compartida" : "personal"}.</p>
              ) : (
                <form action={pagarDeuda} className="grid grid-cols-2 gap-2 border-t border-borde pt-3">
                  <input type="hidden" name="deuda" value={d.id} />
                  <div><label className="etiqueta">Pago</label><input name="monto" inputMode="decimal" defaultValue={sinDecimales(montoSugerido)} className="campo" required /></div>
                  <div><label className="etiqueta">De eso, intereses</label><input name="interes" inputMode="decimal" defaultValue={sinDecimales(interesSugerido)} className="campo" /></div>
                  <div><label className="etiqueta">Sale de</label>
                    <select name="cuenta" className="campo" required defaultValue={ctasPago[0].account_id}>
                      {ctasPago.map((c) => <option key={c.account_id} value={c.account_id}>{c.nombre}</option>)}
                    </select>
                  </div>
                  <div><label className="etiqueta">Fecha</label><input name="fecha" type="date" defaultValue={hoy} max={hoy} className="campo" required /></div>
                  <p className="col-span-2 text-xs text-suave">Los intereses vienen calculados sobre el saldo; cámbialos si el extracto dice otra cosa. El pago queda como gasto en la categoría Deudas{compartida ? " y se reparte como los demás gastos compartidos" : ""}.</p>
                  <button className="boton col-span-2">Registrar pago</button>
                </form>
              )}
            </article>
          );
        })}
      </div>

      {plan.length > 0 && (
        <section className="tarjeta space-y-3">
          <h2 className="font-semibold">¿Cómo salir más rápido?</h2>
          <form className="flex flex-wrap items-end gap-2 text-sm">
            <div><label className="etiqueta">Dinero extra al mes para deudas</label><input name="extra" inputMode="decimal" defaultValue={extra ? sinDecimales(extra) : ""} placeholder="200.000" className="campo !w-40" /></div>
            <button className="boton-sec">Calcular</button>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-suave"><tr><th className="py-1 pr-3 font-medium">Estrategia</th><th className="pr-3 font-medium">Tiempo</th><th className="pr-3 font-medium">Intereses</th><th className="font-medium">Orden en que se terminan</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {estrategias.map((e) => (
                  <tr key={e.estrategia}>
                    <td className="py-2 pr-3">{nombreEstrategia[e.estrategia]}</td>
                    <td className="pr-3">{e.meses === null ? "No se terminan" : enMeses(e.meses)}</td>
                    <td className="pr-3">{e.intereses === null ? "—" : <Cifra c={e.intereses} />}</td>
                    <td className="text-suave">{e.orden.map((o) => o.nombre).join(" → ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-suave">
            Proyección, no datos reales: supone que pagan la misma cuota cada mes, que la tasa no cambia y que no hay compras nuevas.
            {extra === 0 && " Escribe un dinero extra para comparar estrategias."}
          </p>
        </section>
      )}

      <form action={crearDeuda} className="tarjeta grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Nueva deuda o tarjeta</h2>
        <div>
          <label className="etiqueta">¿Qué es?</label>
          <select name="clase" className="campo" defaultValue="deuda">
            <option value="deuda">Crédito o préstamo</option>
            <option value="tarjeta">Tarjeta de crédito</option>
          </select>
        </div>
        <div>
          <label className="etiqueta">¿De quién?</label>
          <select name="espacio" className="campo" defaultValue="personal">
            <option value="personal">Personal (solo mía)</option>
            {ctx.hogar && <option value="compartido">Compartida (de los dos)</option>}
          </select>
        </div>
        <div><label className="etiqueta">Nombre</label><input name="nombre" className="campo" placeholder="Tarjeta de crédito" required /></div>
        <div><label className="etiqueta">Acreedor (opcional)</label><input name="acreedor" className="campo" placeholder="Banco, almacén, persona…" /></div>
        <div><label className="etiqueta">Cuánto se debe hoy (en tarjeta, 0 si nada)</label><input name="saldo" inputMode="decimal" className="campo" placeholder="2.000.000" required /></div>
        <div><label className="etiqueta">Cupo total (solo tarjeta, opcional)</label><input name="cupo" inputMode="decimal" className="campo" placeholder="5.000.000" /></div>
        <div><label className="etiqueta">Interés % E.A. (0 si no cobra)</label><input name="tasa" inputMode="decimal" className="campo" placeholder="28,5" /></div>
        <div><label className="etiqueta">Cuota mensual (en tarjeta, lo que planeas pagar al mes)</label><input name="cuota" inputMode="decimal" className="campo" placeholder="250.000" /></div>
        <div><label className="etiqueta">Día de pago (opcional)</label><input name="dia_pago" type="number" min={1} max={31} className="campo" placeholder="15" /></div>
        <div><label className="etiqueta">Plazo en meses (opcional)</label><input name="plazo" type="number" min={1} max={600} className="campo" placeholder="24" /></div>
        <div><label className="etiqueta">Fecha de vencimiento (opcional)</label><input name="vencimiento" type="date" className="campo" /></div>
        {ctx.miembros.length === 2 && (
          <div>
            <label className="etiqueta">Si es compartida: ¿quién se encarga de pagarla?</label>
            <select name="responsable" className="campo" defaultValue={ctx.userId}>
              {ctx.miembros.map((m) => <option key={m.user_id} value={m.user_id}>{m.nombre}</option>)}
            </select>
          </div>
        )}
        <div className="sm:col-span-2"><label className="etiqueta">Notas (opcional)</label><input name="notas" className="campo" maxLength={300} /></div>
        <p className="text-xs text-suave sm:col-span-2">Una tarjeta crea también su cuenta (&quot;Tarjeta …&quot;): las compras salen de ella y suben la deuda; los pagos la bajan.</p>
        <button className="boton sm:col-span-2">Registrar</button>
      </form>
    </div>
  );
}
