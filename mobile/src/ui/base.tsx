import DateTimePicker from "@react-native-community/datetimepicker";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { fechaCorta, formatear } from "../compartido";
import { C } from "./tema";

export function Pantalla({ children, refrescando, alRefrescar, sinBordeSuperior }: {
  children: ReactNode; refrescando?: boolean; alRefrescar?: () => void; sinBordeSuperior?: boolean;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.fondo }} edges={sinBordeSuperior ? ["left", "right"] : ["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={alRefrescar ? <RefreshControl refreshing={!!refrescando} onRefresh={alRefrescar} /> : undefined}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <View>
      <Text style={e.titulo}>{children}</Text>
      {sub ? <Text style={e.suave}>{sub}</Text> : null}
    </View>
  );
}

export function Tarjeta({ children, estilo }: { children: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  return <View style={[e.tarjeta, estilo]}>{children}</View>;
}

export function Subtitulo({ children }: { children: ReactNode }) {
  return <Text style={e.subtitulo}>{children}</Text>;
}

export function Cifra({ c, estilo, signo }: { c: number; estilo?: StyleProp<TextStyle>; signo?: boolean }) {
  return (
    <Text style={[{ fontVariant: ["tabular-nums"], color: C.tinta }, estilo]}>
      {c < 0 ? "−" : signo && c > 0 ? "+" : ""}{formatear(Math.abs(c))}
    </Text>
  );
}

const TONO = { neutro: C.tinta, bueno: C.ingreso, malo: C.gasto, ahorro: C.ahorro };

export function Indicador({ titulo, valor, nota, tono = "neutro" }: { titulo: string; valor: number; nota?: ReactNode; tono?: keyof typeof TONO }) {
  return (
    <View style={[e.tarjeta, { flexBasis: "47%", flexGrow: 1, padding: 12 }]}>
      <Text style={e.etiquetaMayus}>{titulo}</Text>
      <Cifra c={valor} estilo={{ fontSize: 19, fontWeight: "700", marginTop: 4, color: TONO[tono] }} />
      {nota ? <Text style={[e.nota, { marginTop: 3 }]}>{nota}</Text> : null}
    </View>
  );
}

export function Rejilla({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{children}</View>;
}

export function Progreso({ pct, color = C.ingreso }: { pct: number; color?: string }) {
  return (
    <View style={{ height: 9, borderRadius: 9, backgroundColor: C.borde, overflow: "hidden" }} accessibilityRole="progressbar">
      <View style={{ height: "100%", width: `${Math.max(0, Math.min(pct, 100))}%`, backgroundColor: color, borderRadius: 9 }} />
    </View>
  );
}

export function Boton({ texto, onPress, tipo = "principal", cargando, deshabilitado, icono }: {
  texto: string; onPress: () => void; tipo?: "principal" | "secundario" | "peligro" | "texto"; cargando?: boolean; deshabilitado?: boolean; icono?: ReactNode;
}) {
  const fondo = { principal: C.violeta, secundario: C.blanco, peligro: C.gastoClaro, texto: "transparent" }[tipo];
  const color = { principal: C.blanco, secundario: C.marino, peligro: C.gasto, texto: C.marino }[tipo];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={deshabilitado || cargando}
      style={({ pressed }) => [e.boton, tipo === "secundario" && { borderWidth: 1.5, borderColor: C.violeta }, { backgroundColor: fondo, opacity: deshabilitado ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      {cargando ? <ActivityIndicator color={color} /> : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {icono}
          <Text style={{ color, fontWeight: "700", fontSize: 15 }}>{texto}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Campo({ etiqueta, ayuda, error, ...props }: TextInputProps & { etiqueta?: string; ayuda?: string; error?: boolean }) {
  return (
    <View style={{ gap: 4, flex: 1 }}>
      {etiqueta ? <Text style={e.etiqueta}>{etiqueta}</Text> : null}
      <TextInput
        placeholderTextColor="#9aa7a2"
        accessibilityLabel={etiqueta}
        {...props}
        style={[e.campo, error ? { borderColor: C.gasto } : null, props.style]}
      />
      {ayuda ? <Text style={e.nota}>{ayuda}</Text> : null}
    </View>
  );
}

/** Opciones como fichas (pocas) — tocar para elegir. */
export function Fichas<T extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: { v: T; t: string; color?: string }[]; valor: T | null | undefined; onCambio: (v: T) => void; etiqueta?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      {etiqueta ? <Text style={e.etiqueta}>{etiqueta}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {opciones.map((o) => {
          const activo = o.v === valor;
          return (
            <Pressable
              key={o.v}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              onPress={() => onCambio(o.v)}
              style={[e.ficha, activo && { backgroundColor: o.color ?? C.marino, borderColor: o.color ?? C.marino }]}
            >
              <Text style={{ color: activo ? C.blanco : C.tinta, fontWeight: activo ? "700" : "500" }}>{o.t}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Selector segmentado (2-3 opciones que ocupan el ancho). */
export function Segmentos<T extends string>({ opciones, valor, onCambio }: {
  opciones: { v: T; t: string; color?: string }[]; valor: T; onCambio: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: C.borde, borderRadius: 12, padding: 3 }}>
      {opciones.map((o) => {
        const activo = o.v === valor;
        return (
          <Pressable key={o.v} accessibilityRole="tab" accessibilityState={{ selected: activo }} onPress={() => onCambio(o.v)}
            style={{ flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: activo ? (o.color ?? C.blanco) : "transparent" }}>
            <Text style={{ fontWeight: "700", color: activo ? (o.color ? C.blanco : C.tinta) : C.suave }}>{o.t}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CampoFecha({ etiqueta, valor, onCambio, minimo }: { etiqueta: string; valor: string; onCambio: (iso: string) => void; minimo?: string }) {
  const [abierto, setAbierto] = useState(false);
  if (Platform.OS === "web") {
    return <Campo etiqueta={etiqueta} value={valor} onChangeText={onCambio} placeholder="aaaa-mm-dd" />;
  }
  const aFecha = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d, 12); };
  const aIso = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={e.etiqueta}>{etiqueta}</Text>
      <Pressable onPress={() => setAbierto((x) => !x)} style={e.campo} accessibilityRole="button">
        <Text style={{ fontSize: 16, color: C.tinta }}>{valor ? fechaCorta(valor) : "Sin fecha"}</Text>
      </Pressable>
      {abierto && (
        <DateTimePicker
          value={valor ? aFecha(valor) : new Date()}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          minimumDate={minimo ? aFecha(minimo) : undefined}
          locale="es-CO"
          onChange={(_ev, f) => { if (Platform.OS !== "ios") setAbierto(false); if (f) onCambio(aIso(f)); }}
        />
      )}
    </View>
  );
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "ok" | "info" | "alerta"; children: ReactNode }) {
  const [fondo, color] = { error: [C.gastoClaro, C.gasto], ok: [C.ahorroClaro, C.ahorro], info: [C.marinoClaro, C.marino], alerta: [C.alertaClaro, C.alerta] }[tipo];
  return (
    <View style={{ backgroundColor: fondo, borderRadius: 12, padding: 12 }} accessibilityRole="alert">
      <Text style={{ color, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return (
    <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: C.borde, borderRadius: 12, padding: 18 }}>
      <Text style={{ textAlign: "center", color: C.suave, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

export function Cargando() {
  return <View style={{ padding: 40 }}><ActivityIndicator color={C.ahorro} /></View>;
}

export function Fila({ izquierda, derecha, sub, onPress, onLongPress }: { izquierda: ReactNode; derecha?: ReactNode; sub?: ReactNode; onPress?: () => void; onLongPress?: () => void }) {
  const contenido = (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 10 }}>
      <View style={{ flex: 1 }}>
        {typeof izquierda === "string" ? <Text style={{ fontSize: 15, color: C.tinta }}>{izquierda}</Text> : izquierda}
        {sub ? <Text style={e.nota}>{sub}</Text> : null}
      </View>
      {derecha}
    </View>
  );
  return onPress || onLongPress ? <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button">{contenido}</Pressable> : contenido;
}

export const Separador = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.borde }} />;

export const e = StyleSheet.create({
  titulo: { fontSize: 26, fontWeight: "800", color: C.tinta, letterSpacing: -0.5 },
  subtitulo: { fontSize: 16, fontWeight: "700", color: C.tinta, marginBottom: 6 },
  suave: { color: C.suave, fontSize: 14, marginTop: 2 },
  nota: { color: C.suave, fontSize: 12 },
  etiqueta: { color: C.suave, fontSize: 13, fontWeight: "600" },
  etiquetaMayus: { color: C.suave, fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" },
  tarjeta: { backgroundColor: C.blanco, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: C.borde },
  boton: { borderRadius: 26, paddingVertical: 13, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", minHeight: 48 },
  campo: { borderWidth: 1.5, borderColor: C.borde, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, backgroundColor: C.blanco, color: C.tinta },
  ficha: { borderWidth: 1, borderColor: C.borde, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.blanco },
});
