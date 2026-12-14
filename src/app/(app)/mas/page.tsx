import Link from "next/link";
import { SECCIONES as SECCIONES_MAS } from "@/components/secciones";
import { cerrarSesion } from "../../(auth)/acciones";

export default function Mas() {
  return (
    <div className="space-y-2">
      <h1 className="mb-3 text-xl font-semibold">Más</h1>
      {SECCIONES_MAS.map(({ href, texto, icono: Icono }) =>
        href ? (
          <Link key={texto} href={href} className="tarjeta flex items-center gap-3 !py-3"><Icono size={18} /> {texto}</Link>
        ) : (
          <div key={texto} className="tarjeta flex items-center gap-3 !py-3 text-suave"><Icono size={18} /> {texto} <span className="ml-auto text-xs">Fase 3</span></div>
        ),
      )}
      <form action={cerrarSesion}><button className="boton-sec mt-3 w-full">Cerrar sesión</button></form>
    </div>
  );
}
