import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Toda la app es por usuario y depende de la sesión: render dinámico en cada petición.
  cacheComponents: false,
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
