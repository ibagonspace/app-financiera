import Link from "next/link";
import { contexto, fechaCorta, hoyISO, nombreMes, rangoMes, type Espacio } from "@/lib/datos";
import { cuentas, movimientos, ponerAlDiaRecurrentes, reglasRecurrentes } from "@/lib/consultas";
import { flujoDeCaja, montoMensual, ocurrencias, sumar, type Frecuencia } from "@/lib/finanzas";
import { supabaseServidor } from "@/lib/supabase/server";
import { archivarCuenta, crearCuenta, pausarRecurrente } from "@/app/(app)/cuentas/acciones";
import { Aviso, Cifra, Indicador, Titulo, Vacio } from "./ui";

const TIPOS: Record<string, string> = { efectivo: "Efectivo", banco: "Banco", ahorro: "Ahorro", tarjeta: "Tarjeta de crédito", meta: "Meta", otra: "Otra" };
const FREC: Record<string, string> = { semanal: "semanal", quincenal: "cada 14 días", mensual: "mensual", bimestral: "bimestral", trimestral: "trimestral", anual: "anual" };

function mesSiguiente(iso: string, n: number) {
  const [a, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}

export async function VistaDinero({ espacio, sp }: { espacio: Espacio; sp: Record<string, string | string[] | undefined> }) {
  const hoy = hoyISO();
  const [ctx] = await Promise.all([contexto(), ponerAlDiaRecurrentes(hoy)]);
  const compartido = espacio === "compartido";
  if (compartido && !ctx.hogar) {
    return <Vacio>Aún no tienes espacio compartido. Créalo en Configuración.</Vacio>;
  }
  const mes = rangoMes(hoy);
  const [ctas, reglas, movsMes] = await Promise.all([
    cuentas(ctx, espacio),
    reglasRecurrentes(ctx, espacio),
    movimientos(ctx, { espacio, desde: mes.desde, hasta: mes.hasta }),
  ]);
  const activas = ctas.filter((c) => !c.archivada);
  // Flujo de caja = plata real: sin metas ni tarjetas de crédito (lo de la
  // tarjeta es deuda; su pago sí sale como traspaso enviado).
  const diarias = activas.filter((c) => !["meta", "tarjeta"].includes(c.tipo));

  // Flujo de caja del mes sobre las cuentas de uso diario (incluye traspasos compartidos que tocan mis cuentas)
  const sb = await supabaseServidor();
  const ids = diarias.map((c) => c.account_id);
  const [{ data: tocan }, { data: iniciales }] = ids.length
    ? await Promise.all([
        sb.from("transactions").select("tipo, monto, fecha, account_id, to_account_id")
          .or(`account_id.in.(${ids.join(",")}),to_account_id.in.(${ids.join(",")})`).lte("fecha", mes.hasta),
        sb.from("accounts").select("id, saldo_inicial").in("id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  const flujo = flujoDeCaja(iniciales ?? [], tocan ?? [], mes.desde, mes.hasta);

  // Proyección de los próximos 3 meses con reglas recurrentes
  const proyeccion = [1, 2, 3].map((n) => {
    const r = rangoMes(mesSiguiente(hoy, n));
    let ing = 0, gas = 0;
    for (const g of reglas) {
      const veces = ocurrencias(g.fecha_inicio, g.frecuencia as Frecuencia, r.desde, r.hasta, g.fecha_fin).length;
      if (g.tipo === "ingreso") ing += veces * g.monto; else gas += veces * g.monto;
    }
    return { mes: nombreMes(r.desde), ingresos: ing, gastos: gas };
  });
  let saldoProy = flujo.saldoFinal;
  const fijosMes = sumar(reglas.filter((g) => g.tipo === "gasto").map((g) => montoMensual(g.monto, g.frecuencia as Frecuencia)));
  const gastosMes = sumar(movsMes.filter((m) => m.tipo === "gasto").map((m) => m.monto));
  const pendientesMes = sumar(
    reglas.filter((g) => g.tipo === "gasto").flatMap((g) =>
      ocurrencias(g.fecha_inicio, g.frecuencia as Frecuencia, hoy > mes.desde ? hoy : mes.desde, mes.hasta, g.fecha_fin)
        .filter((f) => f > hoy).map(() => g.monto)),
  );
  const ahorroMetas = sumar(activas.filter((c) => c.tipo === "meta").map((c) => c.saldo));

  return (
    <div className="space-y-5">
      <Titulo>{compartido ? `Dinero compartido · ${ctx.hogar!.nombre}` : "Mi dinero"}</Titulo>
      {sp.error && <Aviso>{String(sp.error)}</Aviso>}
      {sp.ok && <Aviso tipo="ok">Cuenta creada.</Aviso>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Disponible" valor={flujo.saldoFinal - pendientesMes} nota="Saldo menos pagos programados del mes" tono="neutro" />
        <Indicador titulo="Comprometido" valor={pendientesMes} nota="Recurrentes que faltan este mes" tono="malo" />
        <Indicador titulo="Destinado a metas" valor={ahorroMetas} tono="ahorro" />
        <Indicador titulo="Gastos fijos al mes" valor={fijosMes} nota={`Gastado este mes: ${new Intl.NumberFormat("es-CO").format(gastosMes / 100)}`} />
      </section>

      <section className="tarjeta">
        <h2 className="mb-3 font-semibold">Flujo de caja · {nombreMes(hoy)}</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-suave">Saldo inicial</dt><dd><Cifra c={flujo.saldoInicial} className="font-semibold" /></dd></div>
          <div><dt className="text-suave">Entradas</dt><dd><Cifra c={flujo.ingresos} className="font-semibold text-ingreso" /></dd></div>
          <div><dt className="text-suave">Salidas</dt><dd><Cifra c={flujo.gastos} className="font-semibold text-gasto" /></dd></div>
          <div><dt className="text-suave">Traspasos recibidos</dt><dd><Cifra c={flujo.traspasosEntrada} /></dd></div>
          <div><dt className="text-suave">Traspasos enviados</dt><dd><Cifra c={flujo.traspasosSalida} /></dd></div>
          <div><dt className="text-suave">Flujo neto</dt><dd><Cifra c={flujo.flujoNeto} signo className="font-semibold" /></dd></div>
        </dl>
        <p className="mt-3 border-t border-borde pt-3 text-sm">
          Saldo final: <Cifra c={flujo.saldoFinal} className="text-lg font-semibold" />
          <span className="ml-2 text-xs text-suave">= inicial + entradas − salidas ± traspasos</span>
        </p>
        {reglas.length > 0 && (
          <div className="mt-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-suave">Proyección (solo recurrentes)</p>
            <table className="w-full text-sm">
              <tbody>
                {proyeccion.map((p) => {
                  saldoProy += p.ingresos - p.gastos;
                  return (
                    <tr key={p.mes} className="border-t border-borde">
                      <td className="py-1.5">{p.mes}</td>
                      <td className="text-right"><Cifra c={p.ingresos} className="text-ingreso" /></td>
                      <td className="text-right"><Cifra c={-p.gastos} className="text-gasto" /></td>
                      <td className="text-right font-semibold"><Cifra c={saldoProy} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-suave">Es una proyección: no incluye gastos variables que aún no se han registrado.</p>
          </div>
        )}
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="tarjeta">
          <h2 className="mb-3 font-semibold">Cuentas</h2>
          {activas.length ? (
            <ul className="divide-y divide-borde text-sm">
              {activas.map((c) => (
                <li key={c.account_id} className="flex items-center gap-2 py-2">
                  <span className="flex-1">{c.nombre} <span className="text-xs text-suave">· {TIPOS[c.tipo]}</span></span>
                  <Cifra c={c.saldo} className={`font-semibold ${c.saldo < 0 ? "text-gasto" : ""}`} />
                  {!["meta", "tarjeta"].includes(c.tipo) && (
                    <form action={archivarCuenta}>
                      <input type="hidden" name="id" value={c.account_id} />
                      <input type="hidden" name="espacio" value={espacio} />
                      <button className="boton-peligro" title="Archivar">Archivar</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : <Vacio>Sin cuentas.</Vacio>}
          <form action={crearCuenta} className="mt-4 grid grid-cols-2 gap-2 border-t border-borde pt-4">
            <input type="hidden" name="espacio" value={espacio} />
            <input name="nombre" placeholder="Nombre (ej. Nequi)" className="campo col-span-2" required />
            <select name="tipo" className="campo" defaultValue="banco">
              <option value="banco">Banco</option>
              <option value="efectivo">Efectivo</option>
              <option value="ahorro">Ahorro</option>
              <option value="otra">Otra</option>
            </select>
            <input name="saldo_inicial" placeholder="Saldo actual" inputMode="decimal" className="campo" />
            <button className="boton-sec col-span-2">Agregar cuenta</button>
            <p className="col-span-2 text-xs text-suave">Las tarjetas de crédito se crean en <Link href="/deudas" className="underline">Deudas</Link>, para que cada compra sume a lo que se debe.</p>
          </form>
        </div>

        <div className="tarjeta">
          <h2 className="mb-3 font-semibold">Ingresos y gastos recurrentes</h2>
          {reglas.length ? (
            <ul className="divide-y divide-borde text-sm">
              {reglas.map((g) => (
                <li key={g.id} className="flex items-center gap-2 py-2">
                  <span className="flex-1">
                    {g.descripcion}
                    <span className="block text-xs text-suave">{FREC[g.frecuencia]} desde {fechaCorta(g.fecha_inicio)}</span>
                  </span>
                  <Cifra c={g.tipo === "gasto" ? -g.monto : g.monto} className={g.tipo === "gasto" ? "text-gasto" : "text-ingreso"} />
                  <form action={pausarRecurrente}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="espacio" value={espacio} />
                    <button className="boton-peligro">Detener</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : <Vacio>Al registrar un movimiento marca “Se repite” para verlo aquí.</Vacio>}
        </div>
      </section>
    </div>
  );
}
