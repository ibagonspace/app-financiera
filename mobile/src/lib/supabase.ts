// Cliente de Supabase del teléfono: el mismo proyecto, los mismos usuarios y
// las mismas reglas (RLS) que la web. La sesión se guarda en el teléfono.
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const CLAVE = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";

export const configurado = SUPABASE_URL !== "" && CLAVE !== "";

export const supabase = createClient(SUPABASE_URL || "http://localhost", CLAVE || "sin-clave", {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Renovar la sesión solo con la app en primer plano (recomendado en móviles).
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (estado) => {
    if (estado === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
