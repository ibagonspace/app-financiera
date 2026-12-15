/** Se muestra al instante mientras llega la página (los datos tardan un poco). */
export default function Cargando() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Cargando">
      <div className="h-8 w-48 rounded-lg bg-borde" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="tarjeta">
            <div className="h-3 w-20 rounded bg-borde" />
            <div className="mt-3 h-6 w-28 rounded bg-borde" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="tarjeta h-64" />
        <div className="tarjeta h-64" />
      </div>
    </div>
  );
}
