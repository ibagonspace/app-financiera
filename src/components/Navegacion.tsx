"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ArrowLeftRight, CreditCard, Home, Settings, Plus } from "lucide-react";
import { SECCIONES } from "./secciones";



const activo = (ruta: string, href: string) => (href === "/" ? ruta === "/" : ruta.startsWith(href));

export function BarraLateral() {
  const ruta = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {SECCIONES.map(({ href, texto, icono: Icono }) =>
        href ? (
          <Link
            key={texto}
            href={href}
            prefetch
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium ${
              activo(ruta, href) ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icono size={18} /> {texto}
          </Link>
        ) : (
          <span key={texto} className="flex items-center gap-3 px-3 py-2 text-sm text-white/35" title="Llega en la fase 3">
            <Icono size={18} /> {texto} <span className="ml-auto rounded bg-white/10 px-1.5 text-[10px]">pronto</span>
          </span>
        ),
      )}
    </nav>
  );
}

export function BarraInferior() {
  const ruta = usePathname();
  const item = (href: string, texto: string, Icono: typeof Home) => (
    <Link href={href} prefetch className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${activo(ruta, href) ? "text-marino font-semibold" : "text-suave"}`}>
      <Icono size={20} /> {texto}
    </Link>
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t border-borde bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {item("/", "Inicio", LayoutDashboard)}
      {item("/movimientos", "Movimientos", ArrowLeftRight)}
      <Link href="/movimientos/nuevo" prefetch aria-label="Registrar movimiento" className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-ahorro text-white shadow-lg">
        <Plus size={26} />
      </Link>
      {item("/deudas", "Deudas", CreditCard)}
      {item("/mas", "Más", Settings)}
    </nav>
  );
}

