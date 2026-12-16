// Identidad visual "Buckme": marca propia (una "b" con líneas de velocidad),
// patrón de fondo, píldora Premium y tarjeta negra de saldo.
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Image, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop, G } from "react-native-svg";
import { formatear } from "../compartido";
import { C } from "./tema";

/** El logo sale de UN archivo: assets/logo.png (blanco sobre transparente).
 *  Para cambiarlo basta con reemplazar esa imagen; `color` la tiñe (solo si es de un color). */
const LOGO = require("../../assets/logo.png");
export function MarcaB({ tam = 40, color }: { tam?: number; color?: string; hueco?: string }) {
  return <Image source={LOGO} style={{ width: tam, height: tam, tintColor: color }} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

/** Logo en círculo (ícono de la app, barra superior). */
export function LogoCirculo({ tam = 34 }: { tam?: number }) {
  return (
    <View style={{ width: tam, height: tam, borderRadius: tam / 2, backgroundColor: C.violeta, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.blanco }}>
      <MarcaB tam={tam * 0.62} />
    </View>
  );
}

/** Fondo morado con la "b" repetida, como la pantalla de arranque. */
export function FondoPatron({ children, estilo }: { children?: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  const filas = 34, cols = 9;
  return (
    <View style={[{ flex: 1, backgroundColor: C.violeta, overflow: "hidden" }, estilo]}>
      <View style={{ position: "absolute", inset: 0, opacity: 0.14 }} pointerEvents="none">
        {Array.from({ length: filas }).map((_, f) => (
          <View key={f} style={{ flexDirection: "row", gap: 18, marginLeft: f % 2 ? 18 : 0, marginTop: 14 }}>
            {Array.from({ length: cols }).map((__, c) => <MarcaB key={c} tam={26} />)}
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}

/** "buckme" + "PREMIUM" con letras espaciadas. */
export function Palabra({ tam = 40, color = C.blanco }: { tam?: number; color?: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color, fontSize: tam, fontWeight: "800", letterSpacing: -1 }}>buckme</Text>
      <Text style={{ color, fontSize: tam * 0.3, fontWeight: "600", letterSpacing: tam * 0.18, marginTop: 2 }}>PREMIUM</Text>
    </View>
  );
}

/** Pantalla de arranque (mientras carga la sesión). */
export function Arranque() {
  return (
    <FondoPatron estilo={{ alignItems: "center", justifyContent: "center", gap: 18 }}>
      <MarcaB tam={150} />
      <Palabra tam={52} />
    </FondoPatron>
  );
}

/** Barra superior: logo, píldora Premium y las caras del hogar. */
export function BarraSuperior({ nombres }: { nombres: string[] }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <LogoCirculo />
      <View style={{ borderRadius: 22, overflow: "hidden" }}>
        <Svg width={130} height={38} style={{ position: "absolute" }}>
          <Defs>
            <LinearGradient id="pildora" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#1B1640" />
              <Stop offset="1" stopColor={C.violeta} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={130} height={38} rx={19} fill="url(#pildora)" />
        </Svg>
        <Text style={{ width: 130, height: 38, lineHeight: 38, textAlign: "center", color: C.blanco, fontWeight: "800", fontSize: 18 }}>Premium</Text>
      </View>
      <View style={{ flexDirection: "row" }}>
        {nombres.slice(0, 2).map((n, i) => (
          <View key={i} style={{ width: 34, height: 34, borderRadius: 17, marginLeft: i ? -10 : 0, borderWidth: 2, borderColor: C.blanco,
            backgroundColor: i ? "#F2C4D6" : "#C9C1FF", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontWeight: "800", color: C.negro }}>{(n || "?").slice(0, 1).toUpperCase()}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Tarjeta negra con el saldo grande. */
export function TarjetaSaldo({ valor, etiqueta, onPress, extra }: { valor: number; etiqueta: string; onPress?: () => void; extra?: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={{ borderRadius: 24, borderWidth: 2, borderColor: "#5B4BD6", backgroundColor: C.negro, padding: 18, gap: 10, overflow: "hidden" }}>
      <Svg width={260} height={180} style={{ position: "absolute", right: -30, top: -20, opacity: 0.35 }}>
        <G>
          <Circle cx={90} cy={120} r={80} fill="#2C2A33" />
          {[0, 1, 2, 3].map((i) => <Circle key={i} cx={150 + i * 26} cy={40} r={9} fill="none" stroke="#45424F" strokeWidth={3} />)}
        </G>
      </Svg>
      <View>
        <Text style={{ color: C.blanco, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 }}>buckme</Text>
        <Text style={{ color: "#CFCBDA", fontSize: 10, fontWeight: "700", letterSpacing: 4 }}>PREMIUM</Text>
      </View>
      <Text testID="saldo-tarjeta" style={{ color: valor < 0 ? "#FF8DA1" : C.blanco, fontSize: 40, fontWeight: "900", textAlign: "right", fontVariant: ["tabular-nums"] }} adjustsFontSizeToFit numberOfLines={1}>
        {valor < 0 ? "−" : ""}{formatear(Math.abs(valor))}
      </Text>
      {extra}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: "#BDB8CC", borderRadius: 20, paddingVertical: 7, paddingHorizontal: 12 }}>
        <Ionicons name="card-outline" size={18} color={C.blanco} />
        <Text style={{ color: C.blanco, fontSize: 16, fontWeight: "600" }}>{etiqueta}</Text>
      </View>
    </Pressable>
  );
}

/** Píldora con borde (etiqueta de una cuenta o meta). */
export function Pildora({ icono, texto }: { icono?: keyof typeof MaterialCommunityIcons.glyphMap; texto: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: C.borde, borderRadius: 22, paddingVertical: 8, paddingHorizontal: 14, alignSelf: "stretch" }}>
      {icono && <MaterialCommunityIcons name={icono} size={20} color={C.suave} />}
      <Text style={{ color: C.suave, fontSize: 16, flex: 1 }} numberOfLines={1}>{texto}</Text>
    </View>
  );
}

/** Fila de menú con cuadrito negro y flecha ("Beneficios ›"). */
export function FilaMenu({ texto, sub, onPress, icono }: { texto: string; sub?: string; onPress: () => void; icono?: keyof typeof Ionicons.glyphMap }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
      <View style={{ width: 52, height: 36, borderRadius: 6, backgroundColor: C.negro, alignItems: "center", justifyContent: "center" }}>
        {icono ? <Ionicons name={icono} size={18} color={C.blanco} /> : <MarcaB tam={24} color="#BDB8CC" />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 18, color: C.tinta }}>{texto}</Text>
        {sub ? <Text style={{ fontSize: 12, color: C.suave }}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={22} color={C.tinta} />
    </Pressable>
  );
}
