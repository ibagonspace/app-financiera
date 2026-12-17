import { router } from "expo-router";

/** Vuelve a la pantalla anterior; si se abrió directo (enlace, notificación), va al inicio. */
export const volver = () => (router.canGoBack() ? router.back() : router.replace("/"));
