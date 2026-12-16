import Link from "next/link";
import { contexto, hoyISO } from "@/lib/datos";
import { supabaseServidor } from "@/lib/supabase/server";
import { datosPlan } from "@/lib/nucleo";
import { Simulador } from "@/components/Simulador";
import { Titulo, Vacio } from "@/components/ui";

export default async function Independencia() {
  const ctx = await contexto();
  const r = ctx.hogar ? await datosPlan(await supabaseServidor(), ctx, hoyISO()) : null;
  if (!r) {
    return (
      <div>
        <Titulo>Plan de independencia</Titulo>
        <Vacio>Este plan es conjunto. <Link className="font-semibold text-marino" href="/configuracion">Crea el espacio compartido</Link> para empezar.</Vacio>
      </div>
    );
  }
  return (
    <div>
      <Titulo>Plan de independencia</Titulo>
      <p className="mb-4 text-sm text-suave">
        ¿Cuánto necesitan, cuánto les falta y cuándo estarán listos? Cambien los valores para simular escenarios; los resultados se actualizan al instante.
        {!r.tienePlan && " Los gastos mensuales vienen de su hoja de cálculo; revísenlos y guarden el plan."}
        {!r.tieneMeta && <> Para medir lo ahorrado, <Link href="/metas" className="font-semibold text-marino">creen una meta compartida</Link> marcada como “ahorro para independizarnos”.</>}
      </p>
      <Simulador {...r.datos} />
    </div>
  );
}
