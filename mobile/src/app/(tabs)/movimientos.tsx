import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, SectionList, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { fechaCorta, formatear, hoyISO, mesAnterior, nombreMes, rangoMes, sumar, type FiltrosMovimientos } from "../../compartido";
import { useMovimientos, type MovimientoVista } from "../../lib/datos";
import { useSesion } from "../../lib/sesion";
import { Cifra, Fichas, Vacio, e } from "../../ui/base";
import { BarraConexion } from "../../ui/conexion";
import { SelectorEspacio } from "../../ui/espacio";
import { C } from "../../ui/tema";

export default function Movimientos() {
  const { ctx } = useSesion();
  if (!ctx) return null;
  return <Lista />;
}

function Lista() {
  const { ctx, sincronizar } = useSesion();
  const [mes, setMes] = useState(rangoMes(hoyISO()).desde);
  const [tipo, setTipo] = useState("");
  const [texto, setTexto] = useState("");
  const [persona, setPersona] = useState("");
  const [categoria, setCategoria] = useState("");
  const [filtros, setFiltros] = useState(false);
  const compartido = ctx!.espacio === "compartido";
  const r = rangoMes(mes);
  const f: FiltrosMovimientos = useMemo(() => ({
    desde: r.desde, hasta: r.hasta, tipo: tipo || undefined, texto: texto.trim() || undefined,
    pagadoPor: persona || undefined, categoria: categoria || undefined,
  }), [r.desde, r.hasta, tipo, texto, persona, categoria]);
  const { movs, data, isFetching } = useMovimientos(f);
  const nombreCat = new Map((data?.cats ?? []).map((c) => [c.id, c.nombre]));
  const nombreCta = new Map((data?.ctas ?? []).map((c) => [c.account_id, c.nombre]));
  const nombrePersona = new Map(ctx!.miembros.map((m) => [m.user_id, m.nombre]));
  const ingresos = sumar(movs.filter((m) => m.tipo === "ingreso").map((m) => m.monto));
  const gastos = sumar(movs.filter((m) => m.tipo === "gasto").map((m) => m.monto));

  const secciones = useMemo(() => {
    const g = new Map<string, MovimientoVista[]>();
    for (const m of movs) g.set(m.fecha, [...(g.get(m.fecha) ?? []), m]);
    return [...g.entries()].map(([fecha, data]) => ({ title: fecha, data }));
  }, [movs]);

  const cabecera = (
    <View style={{ gap: 12, padding: 16, paddingBottom: 6 }}>
      <Text style={{ fontSize: 21, fontWeight: "700", color: C.violeta, textAlign: "center" }}>Movimientos {compartido ? "compartidos" : "personales"}</Text>
      <SelectorEspacio />
      <BarraConexion />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable onPress={() => setMes(mesAnterior(mes, 1))} hitSlop={12}><Text style={{ fontSize: 22, color: C.marino }}>‹</Text></Pressable>
        <Text style={{ fontWeight: "700", fontSize: 16 }}>{nombreMes(mes)}</Text>
        <Pressable onPress={() => setMes(mesAnterior(mes, -1))} hitSlop={12}><Text style={{ fontSize: 22, color: C.marino }}>›</Text></Pressable>
      </View>
      <TextInput placeholder="Buscar…" value={texto} onChangeText={setTexto} style={e.campo} placeholderTextColor="#9aa7a2" />
      <Pressable onPress={() => setFiltros((x) => !x)}><Text style={{ color: C.marino, fontWeight: "700" }}>{filtros ? "Ocultar filtros" : "Filtros"}</Text></Pressable>
      {filtros && (
        <View style={{ gap: 10 }}>
          <Fichas valor={tipo} onCambio={setTipo} opciones={[{ v: "", t: "Todos" }, { v: "ingreso", t: "Ingresos" }, { v: "gasto", t: "Gastos" }, { v: "traspaso", t: "Traspasos" }]} />
          <Fichas etiqueta="Categoría" valor={categoria} onCambio={setCategoria} opciones={[{ v: "", t: "Todas" }, ...(data?.cats ?? []).map((c) => ({ v: c.id, t: c.nombre }))]} />
          {compartido && <Fichas etiqueta="Quién pagó" valor={persona} onCambio={setPersona} opciones={[{ v: "", t: "Ambos" }, ...ctx!.miembros.map((m) => ({ v: m.user_id, t: m.nombre }))]} />}
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Text style={e.nota}>Ingresos <Cifra c={ingresos} estilo={{ color: C.ingreso, fontSize: 12 }} /></Text>
        <Text style={e.nota}>Gastos <Cifra c={gastos} estilo={{ color: C.gasto, fontSize: 12 }} /></Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.blanco }} edges={["top", "left", "right"]}>
      <SectionList
        sections={secciones}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={cabecera}
        refreshing={isFetching && !!data}
        onRefresh={sincronizar}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={<View style={{ padding: 16 }}><Vacio>{data ? "No hay movimientos con estos filtros." : "Cargando…"}</Vacio></View>}
        renderSectionHeader={({ section }) => <Text style={[e.etiquetaMayus, { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 }]}>{fechaCorta(section.title)}</Text>}
        renderItem={({ item: m, index }) => {
          const sub = [
            m.tipo === "traspaso" ? `${nombreCta.get(m.account_id) ?? "Mi cuenta"} → ${nombreCta.get(m.to_account_id ?? "") ?? "otra cuenta"}`
              : (m.category_id ? nombreCat.get(m.category_id) : "Sin categoría"),
            compartido ? nombrePersona.get(m.pagado_por) : null,
            m.recurring_rule_id ? "recurrente" : null,
          ].filter(Boolean).join(" · ");
          const icono = m.tipo === "ingreso" ? "arrow-down" : m.tipo === "traspaso" ? "swap-horizontal" : "cart";
          const destacado = index === 0 && m.tipo === "ingreso";
          return (
            <Pressable
              onPress={() => (m.pendiente ? router.push("/pendientes") : router.push({ pathname: "/registrar", params: { id: m.id } }))}
              style={{ marginHorizontal: 16, marginBottom: 4, paddingVertical: 12, paddingHorizontal: 14, gap: 6,
                borderRadius: 16, borderWidth: destacado ? 1.5 : 0, borderColor: C.tinta,
                borderBottomWidth: destacado ? 1.5 : 1, borderBottomColor: destacado ? C.tinta : C.borde }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.lila, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={icono} size={16} color={C.violeta} />
                </View>
                <Text style={{ fontSize: 18, color: C.tinta, flex: 1 }} numberOfLines={1}>{m.descripcion}</Text>
              </View>
              <Text style={{ fontSize: 26, fontWeight: "800", color: m.tipo === "ingreso" ? C.violeta : C.tinta, fontVariant: ["tabular-nums"] }}>
                {m.tipo === "ingreso" ? "+" : m.tipo === "gasto" ? "-" : ""}{formatear(m.monto)}
              </Text>
              <Text style={e.nota}>{sub}{m.pendiente ? (m.errorCola ? " · no se pudo subir" : " · pendiente de subir") : ""}</Text>
            </Pressable>
          );
        }}
        contentContainerStyle={{ paddingBottom: 40 }}
      />
    </SafeAreaView>
  );
}
