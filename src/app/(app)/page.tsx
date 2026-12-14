import Link from "next/link";
import { CalendarClock, Home } from "lucide-react";
import { contexto, fechaCorta, hoyISO, nombreMes, rangoMes } from "@/lib/datos";
import {
  categorias, cuentas, deudas, metas, misAportes, movimientos, ponerAlDiaRecurrentes, reglasRecurrentes, repartos,
} from "@/lib/consultas";
import { capacidadDeAhorro, ocurrencias, progresoMeta, proximoPago, sumar, tasaDeAhorro, type Frecuencia } from "@/lib/finanzas";
import { Cifra, Indicador, Progreso, Titulo, Vacio } from "@/components/ui";
import { DistribucionGastos, IngresosVsGastos } from "@/components/Graficos";

function mesAnterior(iso: string, n: number) {
  const [a, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 1));
  return d.toISOString().slice(0, 10);
}

function sumarDias(iso: string, dias: number) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export default async function Inicio() {
  const ctx = await contexto();
  const hoy = hoyISO();
  await ponerAlDiaRecurrentes(hoy);
  const compartido = ctx.espacio === "compartido";
  const { desde, hasta } = rangoMes(hoy);
  const inicioSerie = mesAnterior(hoy, 5);

  const [ctas, movs, cats, ms, reglas, dds] = await Promise.all([
    cuentas(ctx),
    movimientos(ctx, { desde: inicioSerie, hasta }),
    categorias(ctx),
    metas(ctx, ctx.espacio),
    reglasRecurrentes(ctx),
    deudas(ctx, ctx.espacio),
  ]);
  const deudasVivas = dds.filter((d) => d.saldo_pendiente > 0);
  const totalDeuda = sumar(deudasVivas.map((d) => d.saldo_pendiente));
  const cuotasDeuda = sumar(deudasVivas.map((d) => d.cuota_mensual));

  const activas = ctas.filter((c) => !c.archivada);
  const disponible = sumar(activas.filter((c) => !["meta", "ahorro", "tarjeta"].includes(c.tipo)).map((c) => c.saldo));
  const ahorros = sumar(activas.filter((c) => ["meta", "ahorro"].includes(c.tipo)).map((c) => c.saldo));

  const delMes = movs.filter((m) => m.fecha >= desde && m.fecha <= hasta);
  const ingresos = sumar(delMes.filter((m) => m.tipo === "ingreso").map((m) => m.monto));
  const gastos = sumar(delMes.filter((m) => m.tipo === "gasto").map((m) => m.monto));
  const balance = capacidadDeAhorro(ingresos, gastos);
  const tasa = tasaDeAhorro(ingresos, balance);

  const serie = Array.from({ length: 6 }, (_, i) => {
    const r = rangoMes(mesAnterior(hoy, 5 - i));
    const del = movs.filter((m) => m.fecha >= r.desde && m.fecha <= r.hasta);
    return {
      mes: nombreMes(r.desde),
      ingresos: sumar(del.filter((m) => m.tipo === "ingreso").map((m) => m.monto)),
      gastos: sumar(del.filter((m) => m.tipo === "gasto").map((m) => m.monto)),
    };
  });

  const nombreCat = new Map(cats.map((c) => [c.id, c.nombre]));
  const porCat = new Map<string, number>();
  for (const m of delMes.filter((x) => x.tipo === "gasto")) {
    const n = m.category_id ? nombreCat.get(m.category_id) ?? "Sin categoría" : "Sin categoría";
    porCat.set(n, (porCat.get(n) ?? 0) + m.monto);
  }
  const distribucion = [...porCat.entries()].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);

  const limite = sumarDias(hoy, 30);
  const proximos = reglas
    .filter((r) => r.tipo === "gasto")
    .flatMap((r) => ocurrencias(r.fecha_inicio, r.frecuencia as Frecuencia, sumarDias(hoy, 1), limite, r.fecha_fin)
      .map((f) => ({ fecha: f, descripcion: r.descripcion as string, monto: r.monto as number })))
    .concat(deudasVivas.filter((d) => d.dia_pago && d.cuota_mensual > 0).map((d) => ({
      fecha: proximoPago(sumarDias(hoy, 1), d.dia_pago!), descripcion: `Cuota ${d.nombre}`, monto: Math.min(d.cuota_mensual, d.saldo_pendiente),
    })).filter((p) => p.fecha <= limite))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .slice(0, 6);

  // Aportes de cada persona (solo en compartido) y aportes míos (en personal)
  let aportes: { user_id: string; nombre: string; pagado: number; corresponde: number; traspasos: number }[] = [];
  if (compartido) {
    const gastosMes = delMes.filter((m) => m.tipo === "gasto");
    const reps = await repartos(gastosMes.map((m) => m.id));
    const idsCompartidas = new Set(activas.map((c) => c.account_id));
    aportes = ctx.miembros.map((p) => ({
      user_id: p.user_id,
      nombre: p.nombre,
      pagado: sumar(gastosMes.filter((m) => m.pagado_por === p.user_id).map((m) => m.monto)),
      corresponde: sumar(reps.filter((r) => r.user_id === p.user_id).map((r) => r.monto)),
      traspasos: sumar(delMes.filter((m) => m.tipo === "traspaso" && m.pagado_por === p.user_id && m.to_account_id && idsCompartidas.has(m.to_account_id) && !idsCompartidas.has(m.account_id)).map((m) => m.monto)),
    }));
  }
  const aportadoAlHogar = compartido ? 0 : sumar((await misAportes(ctx, desde, hasta)).map((m) => m.monto));

  return (
    <div className="space-y-5">
      <Titulo>
        {compartido ? `Nuestro dinero · ${nombreMes(hoy)}` : `Hola, ${ctx.nombre || "de nuevo"} · ${nombreMes(hoy)}`}
      </Titulo>

      {!ctx.hogar && (
        <Link href="/configuracion" className="tarjeta block border-ahorro/30 bg-ahorro-claro text-sm text-ahorro">
          Crea el espacio compartido e invita a tu pareja para registrar gastos comunes y metas conjuntas →
        </Link>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Saldo disponible" valor={disponible} tono={disponible < 0 ? "malo" : "neutro"} nota="Cuentas de uso diario" />
        <Indicador titulo="Ingresos del mes" valor={ingresos} tono="bueno" />
        <Indicador titulo="Gastos del mes" valor={gastos} tono="malo" />
        <Indicador
          titulo="Balance del mes" valor={balance} tono={balance < 0 ? "malo" : "bueno"}
          nota={tasa === null ? "Sin ingresos registrados" : `Ahorro: ${String(tasa).replace(".", ",")} % de los ingresos`}
        />
        <Indicador titulo={compartido ? "Ahorro conjunto" : "Ahorros"} valor={ahorros} tono="ahorro" nota="Cuentas de ahorro y metas" />
        <Indicador
          titulo="Deudas pendientes" valor={totalDeuda} tono={totalDeuda > 0 ? "malo" : "neutro"}
          nota={totalDeuda > 0 ? <>Cuotas: <Cifra c={cuotasDeuda} />/mes · <Link className="font-semibold text-marino" href="/deudas">ver</Link></> : "Sin deudas registradas"}
        />
        {!compartido && ctx.hogar && <Indicador titulo="Aporté a lo compartido" valor={aportadoAlHogar} nota="Traspasos este mes" />}
      </section>

      {compartido && (
        <section className="tarjeta">
          <h2 className="mb-3 font-semibold">Aportes de cada uno este mes</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {aportes.map((a) => {
              const dif = a.pagado - a.corresponde;
              return (
                <div key={a.user_id} className="rounded-xl bg-fondo p-3 text-sm">
                  <p className="font-semibold">{a.nombre}</p>
                  <p>Pagó en gastos comunes: <Cifra c={a.pagado} /></p>
                  <p>Le corresponde según el reparto: <Cifra c={a.corresponde} /></p>
                  <p>Puso en el fondo común o metas: <Cifra c={a.traspasos} /></p>
                  <p className={`mt-1 font-semibold ${dif >= 0 ? "text-ingreso" : "text-gasto"}`}>
                    {dif === 0 ? "Está al día" : dif > 0 ? <>Ha pagado <Cifra c={dif} /> de más</> : <>Debe <Cifra c={-dif} /></>}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="tarjeta">
          <h2 className="mb-2 font-semibold">Ingresos y gastos, últimos 6 meses</h2>
          {movs.length ? <IngresosVsGastos datos={serie} /> : <Vacio>Aún no hay movimientos registrados.</Vacio>}
        </div>
        <div className="tarjeta">
          <h2 className="mb-2 font-semibold">¿En qué se va el dinero este mes?</h2>
          {distribucion.length ? <DistribucionGastos datos={distribucion} /> : <Vacio>Sin gastos este mes.</Vacio>}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="tarjeta">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><CalendarClock size={18} /> Próximos pagos (30 días)</h2>
          {proximos.length ? (
            <ul className="divide-y divide-borde text-sm">
              {proximos.map((p, i) => (
                <li key={i} className="flex justify-between py-2">
                  <span><span className="text-suave">{fechaCorta(p.fecha)}</span> · {p.descripcion}</span>
                  <Cifra c={p.monto} className="text-gasto" />
                </li>
              ))}
            </ul>
          ) : (
            <Vacio>Registra gastos recurrentes (arriendo, servicios…) para verlos aquí.</Vacio>
          )}
        </div>
        <div className="tarjeta">
          <h2 className="mb-3 font-semibold">{compartido ? "Nuestras metas" : "Mis metas"}</h2>
          {ms.length ? (
            <ul className="space-y-3">
              {ms.map((m) => {
                const p = progresoMeta(m.monto_objetivo, m.acumulado, hoy, m.fecha_limite);
                return (
                  <li key={m.id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium">{m.nombre}</span>
                      <span className="cifra text-suave">{String(p.porcentaje).replace(".", ",")} %</span>
                    </div>
                    <Progreso pct={p.porcentaje} />
                    <p className="mt-1 text-xs text-suave">
                      <Cifra c={m.acumulado} /> de <Cifra c={m.monto_objetivo} />
                      {p.aporteMensual ? <> · ahorrar <Cifra c={p.aporteMensual} />/mes</> : null}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Vacio><Link className="font-semibold text-marino" href="/metas">Crea tu primera meta</Link></Vacio>
          )}
          {compartido && (
            <Link href="/independencia" className="boton-sec mt-4 w-full"><Home size={16} /> Ver plan de independencia</Link>
          )}
        </div>
      </section>
    </div>
  );
}
