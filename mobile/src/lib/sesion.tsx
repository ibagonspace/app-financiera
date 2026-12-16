// Sesión, espacio activo (personal / compartido), conexión y cola de cambios.
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient, onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { cargarContexto, type Contexto, type Espacio } from "../compartido";
import { cargarCola, leerCola, procesarCola, suscribirCola, type EnCola } from "./cola";
import { supabase } from "./supabase";

// Conexión: la app sabe cuándo hay internet para leer de la caché o de la nube.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(!!s.isConnected && s.isInternetReachable !== false)),
);

const VIDA_CACHE = 1000 * 60 * 60 * 24 * 20;

export const clienteConsultas = new QueryClient({
  defaultOptions: {
    queries: {
      // Sin red se muestra lo último guardado en el teléfono.
      networkMode: "offlineFirst",
      // 20 días. Ojo: más de ~24,8 días desborda los temporizadores de JS y la caché se borra al instante.
      gcTime: VIDA_CACHE,
      staleTime: 1000 * 20,
      retry: 1,
    },
    mutations: { networkMode: "always" },
  },
});

const persistidor = createAsyncStoragePersister({ storage: AsyncStorage, key: "cache-consultas:v1" });

interface ValorSesion {
  sesion: Session | null;
  cargando: boolean;
  espacio: Espacio;
  cambiarEspacio: (e: Espacio) => void;
  errorCtx: string | null;
  recargarCtx: () => void;
  ctx: Contexto | undefined;
  enLinea: boolean;
  cola: EnCola[];
  /** Subir ya los cambios pendientes y refrescar los datos. */
  sincronizar: () => Promise<void>;
  ultimaSincronizacion: number | null;
}

const Contexto_ = createContext<ValorSesion | null>(null);

export function useSesion() {
  const v = useContext(Contexto_);
  if (!v) throw new Error("useSesion fuera de ProveedorSesion");
  return v;
}

/** Contexto listo (usuario, hogar, miembros). Úsalo en pantallas con sesión. */
export function useCtx(): Contexto {
  const { ctx } = useSesion();
  if (!ctx) throw new Error("Sin contexto");
  return ctx;
}

export function useEnLinea() {
  return useSyncExternalStore(onlineManager.subscribe.bind(onlineManager), () => onlineManager.isOnline());
}

function ProveedorInterno({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [sesion, setSesion] = useState<Session | null>(null);
  const [cargando, setCargando] = useState(true);
  const [espacio, setEspacio] = useState<Espacio>("personal");
  const [ultima, setUltima] = useState<number | null>(null);
  const enLinea = useEnLinea();
  const cola = useSyncExternalStore(suscribirCola, leerCola);

  useEffect(() => {
    let vivo = true;
    Promise.all([supabase.auth.getSession(), AsyncStorage.getItem("espacio"), cargarCola()]).then(([{ data }, e]) => {
      if (!vivo) return;
      setSesion(data.session);
      if (e === "compartido") setEspacio("compartido");
      setCargando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSesion(s));
    return () => { vivo = false; data.subscription.unsubscribe(); };
  }, []);

  const userId = sesion?.user.id;
  const { data: ctx, error: errorCtx, refetch: recargarCtx } = useQuery({
    queryKey: ["contexto", userId, espacio],
    enabled: !!userId,
    // Al cambiar de espacio se sigue mostrando el anterior mientras carga (no se desmonta nada).
    placeholderData: (previo) => previo,
    queryFn: () => cargarContexto(supabase, { userId: userId!, email: sesion?.user.email ?? "" }, espacio),
  });

  const cambiarEspacio = useCallback((e: Espacio) => {
    setEspacio(e);
    AsyncStorage.setItem("espacio", e);
  }, []);

  // Contexto de quien hizo cada cambio (solo el de la sesión abierta).
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const sincronizar = useCallback(async () => {
    if (!onlineManager.isOnline() || !userId) return;
    await procesarCola((u) => (u === userId ? ctxRef.current : undefined));
    // La nube es la fuente de verdad: después de subir, se vuelve a leer todo.
    await qc.invalidateQueries();
    setUltima(Date.now());
  }, [qc, userId]);

  // Al volver la conexión, al volver a la app o al encolar algo: subir la cola.
  useEffect(() => { if (enLinea && ctx) sincronizar(); }, [enLinea, ctx, sincronizar]);
  const pendientes = cola.filter((c) => !c.error).length;
  useEffect(() => { if (enLinea && ctx && pendientes > 0) sincronizar(); }, [pendientes, enLinea, ctx, sincronizar]);
  useEffect(() => {
    const s = AppState.addEventListener("change", (e) => { if (e === "active") sincronizar(); });
    return () => s.remove();
  }, [sincronizar]);

  const valor = useMemo<ValorSesion>(() => ({
    sesion, cargando, espacio, cambiarEspacio, ctx, errorCtx: errorCtx ? String(errorCtx.message ?? errorCtx) : null, recargarCtx, enLinea, cola, sincronizar, ultimaSincronizacion: ultima,
  }), [sesion, cargando, espacio, cambiarEspacio, ctx, enLinea, cola, sincronizar, ultima]);
  return <Contexto_.Provider value={valor}>{children}</Contexto_.Provider>;
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={clienteConsultas}
      persistOptions={{ persister: persistidor, maxAge: VIDA_CACHE, buster: "v1" }}
      onSuccess={() => clienteConsultas.resumePausedMutations()}
    >
      <ProveedorInterno>{children}</ProveedorInterno>
    </PersistQueryClientProvider>
  );
}

// Solo en el navegador de pruebas: permite inspeccionar la caché desde Playwright.
if (Platform.OS === "web" && typeof window !== "undefined") (window as unknown as { __consultas: QueryClient }).__consultas = clienteConsultas;
