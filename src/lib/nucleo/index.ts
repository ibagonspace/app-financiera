// Núcleo compartido por la web (Next.js) y la app iOS (Expo).
// Regla: aquí no se importa nada de Next, React ni React Native.
export * from "./tipos";
export * from "./fechas";
export * from "./contexto";
export * from "./consultas";
export * from "./indicadores";
export * from "./plan";
export * as servicios from "./servicios";
export { leerMonto, leerSaldo } from "./servicios";
