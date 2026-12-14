import { contexto } from "@/lib/datos";
import { categorias } from "@/lib/consultas";
import { Aviso, Titulo } from "@/components/ui";
import { crearCategoria, crearHogar, guardarPerfil, guardarReparto, invitar } from "./acciones";

const OK: Record<string, string> = {
  perfil: "Perfil guardado.", hogar: "Espacio compartido creado.", reparto: "Reparto guardado.", categoria: "Categoría creada.",
};

export default async function Configuracion({ searchParams }: PageProps<"/configuracion">) {
  const sp = await searchParams;
  const ctx = await contexto();
  const cats = await categorias(ctx);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Titulo>Configuración</Titulo>
      {sp.error && <Aviso>{String(sp.error)}</Aviso>}
      {typeof sp.ok === "string" && <Aviso tipo="ok">{OK[sp.ok] ?? "Guardado."}</Aviso>}

      <form action={guardarPerfil} className="tarjeta space-y-3">
        <h2 className="font-semibold">Mi perfil</h2>
        <p className="text-sm text-suave">{ctx.email} · Moneda COP · Fechas dd/mm/aaaa · Hora de Bogotá</p>
        <div className="flex gap-2">
          <input name="nombre" defaultValue={ctx.nombre} className="campo" aria-label="Nombre" />
          <button className="boton-sec">Guardar</button>
        </div>
      </form>

      <section className="tarjeta space-y-3">
        <h2 className="font-semibold">Espacio compartido</h2>
        {!ctx.hogar ? (
          <form action={crearHogar} className="space-y-2">
            <p className="text-sm text-suave">Créalo y luego invita a tu pareja. Lo personal de cada uno seguirá siendo privado.</p>
            <div className="flex gap-2">
              <input name="nombre" placeholder="Nuestro hogar" className="campo" required />
              <button className="boton">Crear</button>
            </div>
          </form>
        ) : (
          <>
            <p className="text-sm"><b>{ctx.hogar.nombre}</b> · {ctx.miembros.map((m) => m.nombre).join(" y ")}</p>
            {ctx.miembros.length < 2 && (
              <form action={invitar} className="space-y-2">
                <label className="etiqueta" htmlFor="email">Invitar por correo</label>
                <div className="flex gap-2">
                  <input id="email" name="email" type="email" placeholder="correo@ejemplo.com" className="campo" required />
                  <button className="boton">Crear enlace</button>
                </div>
                {typeof sp.invitacion === "string" && (
                  <div className="rounded-xl bg-ahorro-claro p-3 text-sm text-ahorro">
                    Envíale este enlace (sirve una sola vez, solo para ese correo y vence en 72 horas):
                    <code className="mt-1 block break-all rounded bg-white p-2 text-xs text-tinta">{sp.invitacion}</code>
                  </div>
                )}
              </form>
            )}
            {ctx.miembros.length === 2 && (
              <form action={guardarReparto} className="space-y-2">
                <label className="etiqueta" htmlFor="pct">Reparto por defecto de los gastos compartidos</label>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {ctx.miembros[0].nombre}
                  <input id="pct" name="pct" inputMode="decimal" defaultValue={String(ctx.miembros[0].porcentaje_aporte)} className="campo !w-24" /> %
                  <span className="text-suave">· {ctx.miembros[1].nombre} {ctx.miembros[1].porcentaje_aporte} %</span>
                  <button className="boton-sec">Guardar</button>
                </div>
                <p className="text-xs text-suave">Ej.: si uno gana el 60 % del total, puede asumir el 60 % de los gastos. Se puede cambiar en cada gasto.</p>
              </form>
            )}
          </>
        )}
      </section>

      <section className="tarjeta space-y-3">
        <h2 className="font-semibold">Categorías ({ctx.espacio === "compartido" ? "compartidas" : "personales"})</h2>
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <span key={c.id} className={`rounded-full px-2.5 py-1 text-xs ${c.tipo === "ingreso" ? "bg-ahorro-claro text-ahorro" : "bg-fondo"}`}>
              {c.nombre}{c.esencial ? " ·esencial" : ""}
            </span>
          ))}
        </div>
        <form action={crearCategoria} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input type="hidden" name="espacio" value={ctx.espacio} />
          <input name="nombre" placeholder="Nueva categoría" className="campo col-span-2" required />
          <select name="tipo" className="campo" defaultValue="gasto"><option value="gasto">Gasto</option><option value="ingreso">Ingreso</option></select>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="esencial" value="si" /> Esencial</label>
          <button className="boton-sec col-span-2 sm:col-span-4">Agregar</button>
        </form>
      </section>
    </div>
  );
}
