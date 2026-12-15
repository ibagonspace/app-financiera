"use client";
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Respuesta inmediata al tocar un botón de un formulario: el botón se marca
 * como "enviando" (se atenúa y no admite un segundo toque) hasta que la
 * página se actualiza. Así se nota que la app recibió la orden.
 */
export function EnvioFormularios() {
  const ruta = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const limpiar = () => document.querySelectorAll(".enviando").forEach((b) => b.classList.remove("enviando"));
    limpiar();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const alEnviar = (e: SubmitEvent) => {
      const boton = e.submitter ?? (e.target as HTMLFormElement).querySelector("button:not([type=button])");
      if (!boton || e.defaultPrevented) return;
      // Después del envío (no antes) para no alterar lo que el formulario manda.
      setTimeout(() => boton.classList.add("enviando"), 0);
      clearTimeout(reloj);
      reloj = setTimeout(limpiar, 10000);
    };
    document.addEventListener("submit", alEnviar);
    return () => {
      document.removeEventListener("submit", alEnviar);
      clearTimeout(reloj);
    };
  }, [ruta, params]);

  return null;
}
