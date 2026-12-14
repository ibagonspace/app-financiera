import Link from "next/link";
import { registrarse } from "../acciones";

export default async function Registro({ searchParams }: PageProps<"/registro">) {
  const sp = await searchParams;
  const siguiente = typeof sp.siguiente === "string" ? sp.siguiente : "/";
  return (
    <form action={registrarse} className="tarjeta space-y-4">
      {sp.error && <p className="rounded-lg bg-gasto-claro p-3 text-sm text-gasto">{String(sp.error)}</p>}
      <input type="hidden" name="siguiente" value={siguiente} />
      <div>
        <label className="etiqueta" htmlFor="nombre">Nombre</label>
        <input className="campo" id="nombre" name="nombre" autoComplete="given-name" required />
      </div>
      <div>
        <label className="etiqueta" htmlFor="email">Correo</label>
        <input className="campo" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div>
        <label className="etiqueta" htmlFor="password">Contraseña</label>
        <input className="campo" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <p className="mt-1 text-xs text-suave">Mínimo 10 caracteres, con letras y números.</p>
      </div>
      <button className="boton w-full">Crear cuenta</button>
      <p className="text-center text-sm text-suave">
        ¿Ya tienes cuenta? <Link className="font-semibold text-marino" href={`/login?siguiente=${encodeURIComponent(siguiente)}`}>Entrar</Link>
      </p>
    </form>
  );
}
