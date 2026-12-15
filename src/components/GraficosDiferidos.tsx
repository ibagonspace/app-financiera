"use client";
import dynamic from "next/dynamic";

// La librería de gráficos pesa ~120 KB: se descarga después de mostrar la
// página, para que el inicio aparezca y responda antes (sobre todo en el celular).
const Espacio = () => <div className="h-64 w-full animate-pulse rounded-xl bg-fondo" />;

export const IngresosVsGastos = dynamic(() => import("./Graficos").then((m) => m.IngresosVsGastos), { ssr: false, loading: Espacio });
export const DistribucionGastos = dynamic(() => import("./Graficos").then((m) => m.DistribucionGastos), { ssr: false, loading: Espacio });
