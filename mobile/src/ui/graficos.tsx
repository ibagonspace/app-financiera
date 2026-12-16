// Gráficos dibujados en el teléfono (react-native-svg), con los mismos datos
// que los de la web (resumenInicio en src/lib/nucleo/indicadores.ts).
import { useState } from "react";
import { Text, View } from "react-native";
import Svg, { G, Rect, Line, Text as SvgText } from "react-native-svg";
import { formatear } from "../compartido";
import { C } from "./tema";

const compacto = (c: number) => {
  const p = c / 100;
  if (p >= 1_000_000) return `${(p / 1_000_000).toFixed(p >= 10_000_000 ? 0 : 1).replace(".", ",")} M`;
  if (p >= 1_000) return `${Math.round(p / 1_000)} mil`;
  return String(Math.round(p));
};

export function IngresosVsGastos({ datos }: { datos: { mes: string; ingresos: number; gastos: number }[] }) {
  const [ancho, setAncho] = useState(320);
  const alto = 170;
  const max = Math.max(1, ...datos.flatMap((d) => [d.ingresos, d.gastos]));
  const grupo = ancho / datos.length;
  const barra = Math.min(16, grupo / 3);
  const util = alto - 24;
  return (
    <View onLayout={(ev) => setAncho(ev.nativeEvent.layout.width)} accessibilityLabel="Ingresos y gastos de los últimos 6 meses">
      <Svg width={ancho} height={alto}>
        <Line x1={0} x2={ancho} y1={util} y2={util} stroke={C.borde} />
        {datos.map((d, i) => {
          const x = i * grupo + grupo / 2;
          const hi = (d.ingresos / max) * (util - 6);
          const hg = (d.gastos / max) * (util - 6);
          return (
            <G key={d.mes}>
              <Rect x={x - barra - 1} y={util - hi} width={barra} height={hi} rx={3} fill={C.ingreso} />
              <Rect x={x + 1} y={util - hg} width={barra} height={hg} rx={3} fill={C.gasto} />
              <SvgText x={x} y={alto - 6} fontSize={10} fill={C.suave} textAnchor="middle">{d.mes.split(" ")[0]}</SvgText>
            </G>
          );
        })}
      </Svg>
      <View style={{ flexDirection: "row", gap: 14, justifyContent: "center" }}>
        <Leyenda color={C.ingreso} t="Ingresos" />
        <Leyenda color={C.gasto} t="Gastos" />
        <Text style={{ fontSize: 11, color: C.suave }}>máx. {compacto(max)}</Text>
      </View>
    </View>
  );
}

const Leyenda = ({ color, t }: { color: string; t: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
    <Text style={{ fontSize: 11, color: C.suave }}>{t}</Text>
  </View>
);

const PALETA = ["#0f5132", "#1c2f4a", "#2f9e6b", "#b7791f", "#c2453d", "#5d6b66", "#6b8fb8", "#9fc5ae"];

export function DistribucionGastos({ datos }: { datos: { nombre: string; valor: number }[] }) {
  const total = datos.reduce((s, d) => s + d.valor, 0) || 1;
  const visibles = datos.slice(0, 6);
  const resto = datos.slice(6).reduce((s, d) => s + d.valor, 0);
  const filas = resto > 0 ? [...visibles, { nombre: "Otras", valor: resto }] : visibles;
  return (
    <View style={{ gap: 9 }}>
      {filas.map((d, i) => {
        const pct = (d.valor / total) * 100;
        return (
          <View key={d.nombre} style={{ gap: 3 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 13, color: C.tinta }}>{d.nombre}</Text>
              <Text style={{ fontSize: 13, color: C.suave, fontVariant: ["tabular-nums"] }}>
                {formatear(d.valor)} · {pct.toFixed(0)} %
              </Text>
            </View>
            <View style={{ height: 8, backgroundColor: C.borde, borderRadius: 8, overflow: "hidden" }}>
              <View style={{ width: `${pct}%`, height: "100%", backgroundColor: PALETA[i % PALETA.length], borderRadius: 8 }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
