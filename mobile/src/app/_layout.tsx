import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ProveedorSesion, useSesion } from "../lib/sesion";
import { Text, View } from "react-native";
import { Boton } from "../ui/base";
import { Arranque } from "../ui/marca";
import { C } from "../ui/tema";

function Navegacion() {
  const { sesion, cargando, ctx, errorCtx, recargarCtx } = useSesion();
  if (cargando) return <Arranque />;
  // Con sesión, ninguna pantalla se muestra hasta tener el contexto (hogar, miembros).
  if (sesion && !ctx) {
    if (!errorCtx) return <Arranque />;
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: C.fondo }}>
        <Text style={{ fontSize: 16, color: C.tinta, textAlign: "center" }}>No se pudieron cargar tus datos. La primera vez en este teléfono se necesita internet.</Text>
        <Boton texto="Reintentar" onPress={recargarCtx} />
      </View>
    );
  }
  const conSesion = !!sesion;
  return (
    <Stack screenOptions={{
      headerTintColor: C.violeta, headerBackButtonDisplayMode: "minimal", headerTitleAlign: "center", headerShadowVisible: false,
      headerStyle: { backgroundColor: C.fondo }, headerTitleStyle: { color: C.violeta, fontWeight: "700", fontSize: 19 },
      contentStyle: { backgroundColor: C.fondo },
    }}>
      <Stack.Protected guard={conSesion}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="registrar" options={{ presentation: "modal", title: "Registrar" }} />
        <Stack.Screen name="pendientes" options={{ presentation: "modal", title: "Cambios por subir" }} />
        <Stack.Screen name="dinero" options={{ title: "" }} />
        <Stack.Screen name="deudas" options={{ title: "Deudas y tarjetas" }} />
        <Stack.Screen name="independencia" options={{ title: "Plan de independencia" }} />
        <Stack.Screen name="configuracion" options={{ title: "Configuración" }} />
      </Stack.Protected>
      <Stack.Protected guard={!conSesion}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="registro" options={{ title: "Crear cuenta" }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Raiz() {
  return (
    <SafeAreaProvider>
      <ProveedorSesion>
        <StatusBar style="dark" />
        <Navegacion />
      </ProveedorSesion>
    </SafeAreaProvider>
  );
}
