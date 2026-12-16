import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { Alert, Platform, Pressable, Text, View } from "react-native";
import { useSesion } from "../../lib/sesion";
import { supabase } from "../../lib/supabase";
import { Pantalla, Separador, Tarjeta, Titulo, e } from "../../ui/base";
import { BarraConexion } from "../../ui/conexion";
import { C } from "../../ui/tema";

type Icono = keyof typeof Ionicons.glyphMap;

export default function Mas() {
  const { ctx, cola, enLinea } = useSesion();
  const qc = useQueryClient();
  const opciones: { t: string; d: string; i: Icono; href: Href }[] = [
    { t: "Mi dinero", d: "Cuentas, flujo de caja y recurrentes", i: "wallet-outline", href: { pathname: "/dinero", params: { espacio: "personal" } } },
    ...(ctx?.hogar ? [{ t: "Dinero compartido", d: "Fondo común, aportes y recurrentes", i: "people-outline" as Icono, href: { pathname: "/dinero", params: { espacio: "compartido" } } as Href }] : []),
    { t: "Metas de ahorro", d: "Progreso, aportes, retiros y nuevas metas", i: "flag-outline", href: "/metas" },
    { t: "Plan de independencia", d: "Cuánto falta y cuándo estarán listos", i: "home-outline", href: "/independencia" },
    { t: "Configuración", d: "Perfil, hogar, invitación, reparto y categorías", i: "settings-outline", href: "/configuracion" },
    { t: "Cambios por subir", d: `${cola.length} en el teléfono`, i: "cloud-upload-outline", href: "/pendientes" },
  ];

  const salir = () => {
    const hacer = async () => {
      // Cierra la sesión en todos los dispositivos, como en la web, y borra la copia local.
      await supabase.auth.signOut({ scope: enLinea ? "global" : "local" });
      qc.clear();
    };
    const aviso = cola.length ? `Tienes ${cola.length} cambio(s) sin subir: se subirán cuando vuelvas a entrar.` : "Tus datos siguen guardados en la nube.";
    if (Platform.OS === "web") return void hacer();
    Alert.alert("¿Cerrar sesión?", aviso, [{ text: "Cancelar", style: "cancel" }, { text: "Cerrar sesión", style: "destructive", onPress: hacer }]);
  };

  return (
    <Pantalla>
      <Titulo sub={ctx ? `${ctx.nombre} · ${ctx.email}` : undefined}>Más</Titulo>
      <BarraConexion />
      <Tarjeta estilo={{ paddingVertical: 4 }}>
        {opciones.map((o, i) => (
          <View key={o.t}>
            {i > 0 && <Separador />}
            <Pressable onPress={() => router.push(o.href)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }} accessibilityRole="button">
              <Ionicons name={o.i} size={22} color={C.ahorro} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: "600" }}>{o.t}</Text>
                <Text style={e.nota}>{o.d}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.suave} />
            </Pressable>
          </View>
        ))}
      </Tarjeta>
      <Pressable onPress={salir} style={{ padding: 12, alignItems: "center" }}><Text style={{ color: C.gasto, fontWeight: "700" }}>Cerrar sesión</Text></Pressable>
      <Text style={[e.nota, { textAlign: "center" }]}>Presupuestos e informes llegarán a la web y al iPhone a la vez (fase 3).</Text>
    </Pantalla>
  );
}
