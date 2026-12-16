// Total del hogar dentro de la tarjeta negra (vista Compartido): el disponible
// de los dos + el fondo común, y solo porcentajes (qué parte pone cada uno y
// cuánto de los ingresos del mes ya se gastó). Sin movimientos ni montos de
// cada persona.
import { Text, View } from "react-native";
import { presupuestoHogar, type PresupuestoHogar } from "../compartido";
import { useResumenHogar } from "../lib/datos";
import { useCtx } from "../lib/sesion";
import { C } from "./tema";

const COLORES = ["#8B7BFF", "#E9E4FF", "#5E5A6E"];
const pctTxt = (n: number) => `${String(n).replace(".", ",")} %`;

/** Datos del total del hogar; null mientras carga o sin espacio compartido. */
export function usePresupuestoHogar(compartido: { disponible: number; ingresos: number; gastos: number }) {
  const ctx = useCtx();
  const q = useResumenHogar(!!ctx.hogar);
  return q.data ? presupuestoHogar(q.data, compartido, ctx.userId) : null;
}

/** Lo que va debajo del total en la tarjeta negra. */
export function DetalleTarjetaHogar({ p }: { p: PresupuestoHogar }) {
  const usado = p.usado ?? 0;
  const conPct = p.partes.filter((x) => x.pct !== null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", height: 8, borderRadius: 8, overflow: "hidden", backgroundColor: "#2C2A33" }}>
        {conPct.map((x, i) => <View key={x.nombre} style={{ width: `${x.pct}%`, backgroundColor: COLORES[i % 3] }} />)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
        {p.partes.map((x, i) => (
          <View key={x.nombre} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.pct === null ? "#45424F" : COLORES[conPct.indexOf(x) % 3] }} />
            <Text style={{ color: "#CFCBDA", fontSize: 13 }}>{x.nombre} <Text style={{ color: C.blanco, fontWeight: "700" }}>{x.pct === null ? "—" : pctTxt(x.pct)}</Text></Text>
          </View>
        ))}
      </View>
      <Text style={{ color: "#CFCBDA", fontSize: 13 }}>
        Gastado este mes: <Text style={{ color: usado > 100 ? "#FF8DA1" : C.blanco, fontWeight: "700" }}>{p.usado === null ? "sin ingresos aún" : `${pctTxt(p.usado)} de los ingresos`}</Text>
      </Text>
      <View style={{ height: 6, borderRadius: 6, overflow: "hidden", backgroundColor: "#2C2A33" }}>
        <View style={{ width: `${Math.min(usado, 100)}%`, height: "100%", backgroundColor: usado > 100 ? "#FF8DA1" : "#8B7BFF" }} />
      </View>
    </View>
  );
}
