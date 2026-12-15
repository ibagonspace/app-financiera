import Link from "next/link";
import { Suspense } from "react";
import { EnvioFormularios } from "@/components/EnvioFormularios";
import { LogOut, Plus } from "lucide-react";
import { contexto } from "@/lib/datos";
import { BarraInferior, BarraLateral } from "@/components/Navegacion";
import { cambiarEspacio } from "./acciones-comunes";
import { cerrarSesion } from "../(auth)/acciones";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const ctx = await contexto();
  const compartido = ctx.espacio === "compartido";
  return (
    <div className="lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-marino p-4 text-white lg:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ahorro font-bold">IF</div>
          <span className="font-semibold leading-tight">Independencia<br />Financiera</span>
        </div>
        <BarraLateral />
        <form action={cerrarSesion} className="mt-auto">
          <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/10">
            <LogOut size={18} /> Cerrar sesión
          </button>
        </form>
      </aside>

      <div className="min-w-0 flex-1 pb-24 lg:pb-8">
        <header className={`sticky top-0 z-20 border-b border-borde backdrop-blur ${compartido ? "bg-ahorro-claro/90" : "bg-marino-claro/90"}`}>
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
            <form action={cambiarEspacio} className="flex rounded-xl bg-white p-1 text-sm shadow-sm">
              <button name="espacio" value="personal" className={`rounded-lg px-3 py-1.5 font-semibold ${!compartido ? "bg-marino text-white" : "text-suave"}`}>
                Mi dinero
              </button>
              <button
                name="espacio" value="compartido" disabled={!ctx.hogar}
                title={ctx.hogar ? "" : "Crea el espacio compartido en Configuración"}
                className={`rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40 ${compartido ? "bg-ahorro text-white" : "text-suave"}`}
              >
                Compartido
              </button>
            </form>
            <span className="hidden text-sm text-suave sm:inline">
              {compartido ? `Viendo: ${ctx.hogar?.nombre} (${ctx.miembros.map((m) => m.nombre).join(" y ")})` : `Viendo: finanzas de ${ctx.nombre}`}
            </span>
            <Link href="/movimientos/nuevo" className="boton ml-auto hidden lg:inline-flex"><Plus size={16} /> Registrar</Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
      </div>
      <BarraInferior />
      <Suspense fallback={null}><EnvioFormularios /></Suspense>
    </div>
  );
}
