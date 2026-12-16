import { useSesion } from "../lib/sesion";
import { Segmentos } from "./base";

/** Cambiar entre Mi dinero y lo compartido (igual que el selector de la web). */
export function SelectorEspacio() {
  const { ctx, espacio, cambiarEspacio } = useSesion();
  if (!ctx?.hogar) return null;
  return (
    <Segmentos
      valor={espacio}
      onCambio={cambiarEspacio}
      opciones={[{ v: "personal", t: "Mi dinero" }, { v: "compartido", t: "Compartido" }]}
    />
  );
}
