import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Toda la app es por usuario y depende de la sesión: render dinámico en cada petición.
  cacheComponents: false,
  experimental: {
    // Las páginas ya vistas o precargadas se reutilizan en el navegador por un
    // rato: volver a ellas es instantáneo. Guardar algo (acción con
    // revalidatePath) borra esta memoria, así que nunca se ve un dato viejo propio.
    staleTimes: { dynamic: 30, static: 60 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
