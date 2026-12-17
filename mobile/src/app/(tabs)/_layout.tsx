import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { View } from "react-native";
import { C } from "../../ui/tema";

type Icono = keyof typeof Ionicons.glyphMap;
const icono = (nombre: Icono) => ({ color, size }: { color: unknown; size: number }) => <Ionicons name={nombre} color={color as string} size={size} />;

export default function Pestanas() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.violeta, tabBarInactiveTintColor: C.suave }}>
      <Tabs.Screen name="index" options={{ title: "Inicio", tabBarIcon: icono("grid-outline") }} />
      <Tabs.Screen name="movimientos" options={{ title: "Movimientos", tabBarIcon: icono("swap-horizontal-outline") }} />
      <Tabs.Screen
        name="nuevo"
        options={{
          title: "",
          tabBarAccessibilityLabel: "Registrar movimiento",
          tabBarIcon: () => (
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.violeta, alignItems: "center", justifyContent: "center", marginTop: 14 }}>
              <Ionicons name="add" size={30} color="white" />
            </View>
          ),
        }}
        listeners={{ tabPress: (ev) => { ev.preventDefault(); router.push("/registrar"); } }}
      />
      <Tabs.Screen name="deudas" options={{ title: "Deudas", tabBarIcon: icono("card-outline") }} />
      <Tabs.Screen name="mas" options={{ title: "Más", tabBarIcon: icono("menu-outline") }} />
    </Tabs>
  );
}
