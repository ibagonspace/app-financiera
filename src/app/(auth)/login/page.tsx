import Link from "next/link";
import { iniciarSesion } from "../acciones";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const siguiente = typeof sp.siguiente === "string" ? sp.siguiente : "/";
  return (
    <form action={iniciarSesion} className="tarjeta space-y-4">
      {sp.error && <p className="rounded-lg bg-gasto-claro p-3 text-sm text-gasto">{String(sp.error)}</p>}
      {sp.aviso && <p className="rounded-lg bg-ahorro-claro p-3 text-sm text-ahorro">{String(sp.aviso)}</p>}
      <input type="hidden" name="siguiente" value={siguiente} />
      <div>
        <label className="etiqueta" htmlFor="email">Correo</label>
        <input className="campo" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div>
        <label className="etiqueta" htmlFor="password">Contraseña</label>
        <input className="campo" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="boton w-full">Entrar</button>
      <p className="text-center text-sm text-suave">
        ¿No tienes cuenta? <Link className="font-semibold text-marino" href={`/registro?siguiente=${encodeURIComponent(siguiente)}`}>Crear cuenta</Link>
      </p>
    </form>
  );
}
