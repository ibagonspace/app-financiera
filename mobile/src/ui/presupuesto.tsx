// Presupuesto total del hogar: el disponible de ambos + el fondo común, y el
// balance del mes de los dos. De la pareja solo llegan totales, y solo si
// ella decidió compartirlos.
import { Text, View } from "react-native";
import { compartirMisTotales, presupuestoHogar } from "../compartido";
import { useResumenHogar } from "../lib/datos";
import { useCtx } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { useAccion } from "./accion";
import { Aviso, Boton, Cifra, Progreso, Subtitulo, Tarjeta, e } from "./base";
import { C } from "./tema";

const COLORES = [C.violeta, "#9B8CFF"];

export function PresupuestoHogar({ compartido }: { compartido: { disponible: number; ingresos: number; gastos: number } }) {
  const ctx = useCtx();
  const q = useResumenHogar(true);
  const { ejecutar, aviso, enviando } = useAccion();
  if (!ctx.hogar) return null;
  if (!q.data) {
    return q.error ? (
      <Tarjeta><Subtitulo>Presupuesto total</Subtitulo><Text style={e.nota}>Se verá cuando haya conexión.</Text></Tarjeta>
    ) : null;
  }
  const p = presupuestoHogar(q.data, compartido, ctx.userId);
  const base = Math.max(p.disponibleTotal, 1);
  const pctUsado = p.usado ?? 0;
  const cambiar = (activar: boolean) => ejecutar(async () => {
    try { await compartirMisTotales(supabase, ctx, activar); return {}; }
    catch (err) { return { error: err instanceof Error ? err.message : "No se pudo guardar." }; }
  }, activar ? "Listo: tu pareja ya ve tu disponible y tu balance del mes (solo los totales)." : "Dejaste de compartir tus totales.");

  return (
    <Tarjeta>
      <Subtitulo>Presupuesto total</Subtitulo>
      <Text style={e.nota}>Disponible de los dos (incluye el fondo común)</Text>
      <Cifra c={p.disponibleTotal} estilo={{ fontSize: 30, fontWeight: "800", color: C.tinta }} />

      <View style={{ gap: 6, marginTop: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={e.nota}>Gastado este mes: <Cifra c={p.gastosTotal} estilo={e.nota} /> de <Cifra c={p.ingresosTotal} estilo={e.nota} /></Text>
          <Text style={[e.nota, { fontWeight: "700" }]}>{p.usado === null ? "—" : `${String(p.usado).replace(".", ",")} %`}</Text>
        </View>
        <Progreso pct={pctUsado} color={pctUsado > 100 ? C.gasto : C.violeta} />
        <Text style={{ fontWeight: "700", color: p.balanceTotal < 0 ? C.gasto : C.ingreso }}>
          Balance del mes de los dos: <Cifra c={p.balanceTotal} signo estilo={{ color: p.balanceTotal < 0 ? C.gasto : C.ingreso, fontWeight: "700" }} />
        </Text>
      </View>

      <Text style={[e.subtitulo, { fontSize: 15, marginTop: 14 }]}>Por persona</Text>
      <View style={{ gap: 10 }}>
        {p.personas.map((x, i) => (
          <View key={x.user_id} style={{ backgroundColor: C.fondo, borderRadius: 12, padding: 10, gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontWeight: "700" }}>{x.esYo ? `${x.nombre} (tú)` : x.nombre}</Text>
              {x.disponible === null ? <Text style={e.nota}>No lo comparte aún</Text> : <Cifra c={x.disponible} estilo={{ fontWeight: "700" }} />}
            </View>
            {x.disponible !== null && <Progreso pct={(x.disponible / base) * 100} color={COLORES[i % 2]} />}
            {x.balance !== null && (
              <Text style={e.nota}>
                Ingresos <Cifra c={x.ingresos!} estilo={e.nota} /> · Gastos <Cifra c={x.gastos!} estilo={e.nota} /> · Balance{" "}
                <Cifra c={x.balance} signo estilo={[e.nota, { color: x.balance < 0 ? C.gasto : C.ingreso, fontWeight: "700" }]} />
              </Text>
            )}
          </View>
        ))}
        <View style={{ backgroundColor: C.fondo, borderRadius: 12, padding: 10, gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontWeight: "700" }}>Fondo común</Text>
            <Cifra c={p.fondoComun} estilo={{ fontWeight: "700" }} />
          </View>
          <Progreso pct={(p.fondoComun / base) * 100} color={C.negro} />
          <Text style={e.nota}>
            Ingresos <Cifra c={compartido.ingresos} estilo={e.nota} /> · Gastos <Cifra c={compartido.gastos} estilo={e.nota} />
          </Text>
        </View>
      </View>

      {p.personas.length < 2 && <Text style={[e.nota, { marginTop: 8 }]}>Cuando tu pareja se una al espacio compartido aparecerá aquí.</Text>}
      {!p.yoComparto ? (
        <View style={{ marginTop: 10, gap: 6 }}>
          <Text style={e.nota}>Tu pareja aún no ve tus totales. Solo se comparte el disponible y el balance del mes, nunca tus cuentas ni movimientos.</Text>
          <Boton texto="Compartir mis totales" onPress={() => cambiar(true)} cargando={enviando} />
        </View>
      ) : (
        <Boton texto="Dejar de compartir mis totales" tipo="texto" onPress={() => cambiar(false)} cargando={enviando} />
      )}
      {aviso && <View style={{ marginTop: 8 }}><Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso></View>}
    </Tarjeta>
  );
}
