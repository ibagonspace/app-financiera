// Aviso de conexión y de cambios pendientes de subir.
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSesion } from "../lib/sesion";
import { C } from "./tema";

export function BarraConexion() {
  const { enLinea, cola } = useSesion();
  const pendientes = cola.filter((c) => !c.error).length;
  const rechazados = cola.filter((c) => c.error).length;
  if (enLinea && pendientes === 0 && rechazados === 0) return null;
  const [fondo, color, texto] = rechazados > 0
    ? [C.gastoClaro, C.gasto, `${rechazados} cambio${rechazados > 1 ? "s" : ""} no se pudo subir · toca para revisar`]
    : !enLinea
      ? [C.alertaClaro, C.alerta, pendientes > 0
        ? `Sin conexión · ${pendientes} cambio${pendientes > 1 ? "s" : ""} se subirá${pendientes > 1 ? "n" : ""} al volver la señal`
        : "Sin conexión · ves los últimos datos guardados"]
      : [C.marinoClaro, C.marino, `Subiendo ${pendientes} cambio${pendientes > 1 ? "s" : ""}…`];
  return (
    <Pressable onPress={() => router.push("/pendientes")} accessibilityRole="button">
      <View style={{ backgroundColor: fondo, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12 }}>
        <Text style={{ color, fontSize: 13, fontWeight: "600" }}>{texto}</Text>
      </View>
    </Pressable>
  );
}
