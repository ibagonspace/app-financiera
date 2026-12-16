// Plan de independencia: el mismo simulador de la web (simularIndependencia),
// con los mismos datos (datosPlan). Simular funciona sin internet; guardar necesita conexión.
import { useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { ESCENARIOS, aCentavos, datosPlan, formatear, hoyISO, servicios, simularIndependencia, type DatosSimulador, type Supuestos } from "../compartido";
import { useCtx } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { useAccion } from "../ui/accion";
import { Aviso, Boton, Campo, CampoFecha, Cargando, Pantalla, Progreso, Segmentos, Separador, Subtitulo, Tarjeta, Vacio, e } from "../ui/base";
import { BarraConexion } from "../ui/conexion";
import { C } from "../ui/tema";

type Item = DatosSimulador["items"][number];
type Persona = DatosSimulador["personas"][number];
const aTexto = (c: number) => (c === 0 ? "" : new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(c / 100));
const leer = (t: string) => { if (t.trim() === "") return 0; try { return aCentavos(t); } catch { return null; } };
const ESTADO = {
  listos: { t: "¡Listos para independizarse!", c: C.ingreso },
  casi: { t: "Casi listos", c: C.alerta },
  todavia_no: { t: "Todavía no", c: C.gasto },
};

function CampoDinero({ valor, onCambio, etiqueta, ayuda }: { valor: number; onCambio: (c: number) => void; etiqueta?: string; ayuda?: string }) {
  const [texto, setTexto] = useState(aTexto(valor));
  const [malo, setMalo] = useState(false);
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={malo} value={texto} placeholder="0" keyboardType="decimal-pad"
      onChangeText={(t) => { setTexto(t); const c = leer(t); setMalo(c === null); if (c !== null) onCambio(c); }}
      onBlur={() => { const c = leer(texto); if (c !== null) setTexto(aTexto(c)); }} />
  );
}

export default function Independencia() {
  const ctx = useCtx();
  const hoy = hoyISO();
  const { data, isLoading } = useQuery({
    queryKey: ["plan", ctx.hogar?.id, ctx.userId],
    queryFn: () => datosPlan(supabase, ctx, hoy),
    enabled: !!ctx.hogar,
  });
  if (!ctx.hogar) return <Pantalla sinBordeSuperior><Stack.Screen options={{ title: "Independencia" }} /><Vacio>Este plan es conjunto. Crea el espacio compartido en Configuración para empezar.</Vacio></Pantalla>;
  if (isLoading || !data) return <Pantalla sinBordeSuperior><Stack.Screen options={{ title: "Independencia" }} /><Cargando /></Pantalla>;
  return <Simulador {...data} />;
}

function Simulador({ datos: d, tienePlan, tieneMeta }: NonNullable<Awaited<ReturnType<typeof datosPlan>>>) {
  const [fecha, setFecha] = useState(d.fechaObjetivo ?? "");
  const [items, setItems] = useState<Item[]>(d.items);
  const [personas, setPersonas] = useState<Persona[]>(d.personas);
  const [escenario, setEscenario] = useState<"personalizado" | keyof typeof ESCENARIOS>("personalizado");
  const [mesesFondo, setMesesFondo] = useState(String(d.mesesFondo));
  const { ejecutar, aviso, enviando } = useAccion();
  const ctx = useCtx();
  // Si llegan datos nuevos de la nube (lo guardó la pareja), se recargan.
  useEffect(() => { setItems(d.items); setPersonas(d.personas); setFecha(d.fechaObjetivo ?? ""); setMesesFondo(String(d.mesesFondo)); }, [d]);

  const fondo = Number(mesesFondo.replace(",", ".")) || 0;
  const supuestos: Supuestos = useMemo(() => (escenario === "personalizado"
    ? { nombre: "Tus datos", ajusteIngresosPct: 0, ajusteGastosPct: 0, mesesFondoEmergencia: fondo }
    : ESCENARIOS[escenario]), [escenario, fondo]);
  const sumaPct = personas.reduce((a, p) => a + p.aportePct, 0);
  const r = useMemo(() => {
    if (Math.abs(sumaPct - 100) > 0.001) return null;
    return simularIndependencia({
      hoy: d.hoy, fechaObjetivo: fecha || null, supuestos,
      gastosIniciales: items.filter((i) => i.tipo === "inicial"),
      gastosMensuales: items.filter((i) => i.tipo === "mensual"),
      personas: personas.map((p) => ({ ...p, ahorroActual: p.ahorroEnMeta + p.ahorroExtra })),
    });
  }, [d.hoy, fecha, supuestos, items, personas, sumaPct]);

  const cambiarPersona = (i: number, cambios: Partial<Persona>) => setPersonas((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambios } : p)));
  const cambiarItem = (i: number, cambios: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...cambios } : x)));
  const guardar = () => ejecutar(() => servicios.guardarPlan(supabase, ctx, {
    fecha_objetivo: fecha || null,
    meses_fondo_emergencia: fondo,
    items: items.filter((i) => i.concepto.trim()),
    personas: Object.fromEntries(personas.map((p) => [p.user_id, {
      ingresoMensual: p.ingresoMensual, gastosHoy: p.gastosHoy, gastosPersonalesDespues: p.gastosPersonalesDespues,
      cuotasDeuda: p.cuotasDeuda, ahorroExtra: p.ahorroExtra, ingresoFijoPct: p.ingresoFijoPct, aportePct: p.aportePct,
    }])),
  }), "Plan guardado.");

  const lista = (tipo: "inicial" | "mensual") => (
    <View style={{ gap: 8 }}>
      {items.map((it, i) => it.tipo !== tipo ? null : (
        <View key={i} style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <View style={{ flex: 1.3 }}><Campo value={it.concepto} onChangeText={(t) => cambiarItem(i, { concepto: t })} accessibilityLabel="Concepto" /></View>
          <View style={{ flex: 1 }}><CampoDinero valor={it.monto} onCambio={(c) => cambiarItem(i, { monto: c })} /></View>
          {tipo === "mensual" && <Switch value={it.esencial} onValueChange={(v) => cambiarItem(i, { esencial: v })} accessibilityLabel="Esencial" />}
          <Pressable onPress={() => setItems((xs) => xs.filter((_, j) => j !== i))} accessibilityLabel="Quitar" hitSlop={8}><Text style={{ color: C.gasto, fontSize: 18 }}>✕</Text></Pressable>
        </View>
      ))}
      {tipo === "mensual" && <Text style={e.nota}>El interruptor marca si es esencial (cuenta para el fondo de emergencia).</Text>}
      <Pressable onPress={() => setItems((xs) => [...xs, { tipo, concepto: "", monto: 0, esencial: true }])}><Text style={{ color: C.marino, fontWeight: "700" }}>+ Agregar</Text></Pressable>
    </View>
  );

  return (
    <Pantalla sinBordeSuperior>
      <Stack.Screen options={{ title: "Independencia" }} />
      <BarraConexion />
      <Text style={e.suave}>
        ¿Cuánto necesitan, cuánto les falta y cuándo estarán listos? Cambien los valores para simular escenarios.
        {!tienePlan && " Los gastos mensuales vienen de su hoja de cálculo; revísenlos y guarden el plan."}
        {!tieneMeta && " Para medir lo ahorrado, creen una meta compartida marcada como “ahorro para independizarnos”."}
      </Text>
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}

      <Segmentos valor={escenario} onCambio={setEscenario} opciones={[
        { v: "personalizado", t: "Tus datos" }, { v: "conservador", t: ESCENARIOS.conservador.nombre },
        { v: "equilibrado", t: ESCENARIOS.equilibrado.nombre }, { v: "optimista", t: ESCENARIOS.optimista.nombre },
      ]} />
      {escenario !== "personalizado" && (
        <Aviso tipo="info">Supuestos: ingresos {supuestos.ajusteIngresosPct >= 0 ? "+" : ""}{supuestos.ajusteIngresosPct} %, gastos +{supuestos.ajusteGastosPct} %, fondo de {supuestos.mesesFondoEmergencia} meses. Es una proyección, no datos reales.</Aviso>
      )}

      {!r ? <Aviso>Los porcentajes de costos deben sumar 100 % (ahora suman {sumaPct} %).</Aviso> : (
        <>
          <Tarjeta estilo={{ alignItems: "center", gap: 6 }}>
            <Text style={{ backgroundColor: ESTADO[r.preparacion.estado].c, color: C.blanco, fontWeight: "700", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, overflow: "hidden" }}>{ESTADO[r.preparacion.estado].t}</Text>
            <Text style={{ fontSize: 38, fontWeight: "800", color: C.tinta }}>{r.preparacion.puntaje}<Text style={{ fontSize: 18, color: C.suave }}>/100</Text></Text>
            <Text style={e.nota}>Indicador de preparación financiera</Text>
            <View style={{ alignSelf: "stretch", gap: 8, marginTop: 6 }}>
              {r.preparacion.componentes.map((c) => (
                <View key={c.clave} style={{ gap: 3 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: C.tinta }}>{c.nombre}</Text><Text style={{ color: C.tinta }}>{c.puntos}/{c.maximo}</Text></View>
                  <Progreso pct={(c.puntos / c.maximo) * 100} color={C.ahorro} />
                  <Text style={e.nota}>{c.explicacion}</Text>
                </View>
              ))}
            </View>
            {r.preparacion.bloqueos.length > 0 && <Aviso>{r.preparacion.bloqueos.map((b) => `• ${b}`).join("\n")}</Aviso>}
          </Tarjeta>

          <Tarjeta estilo={{ gap: 4 }}>
            <Linea t="Gastos iniciales" v={r.capitalInicial} />
            <Linea t={`Fondo de emergencia (${r.supuestos.mesesFondoEmergencia} meses)`} v={r.fondoEmergencia} />
            <Linea t="Capital necesario" v={r.capitalNecesario} fuerte />
            <Linea t="Ya ahorrado" v={r.ahorroDisponible} color={C.ingreso} />
            <Linea t="Falta" v={r.pendiente} fuerte color={C.gasto} />
            <Separador />
            <Linea t="Capacidad de ahorro mensual" v={r.capacidadAhorroMensual} />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={e.suave}>Tiempo estimado</Text>
              <Text style={{ fontWeight: "700", color: C.tinta }}>{r.mesesEstimados === null ? "No alcanzan a ahorrar" : r.mesesEstimados === 0 ? "Ya" : `${r.mesesEstimados} meses (${r.fechaEstimada?.split("-").reverse().join("/")})`}</Text>
            </View>
            {r.ahorroMensualNecesario !== null && (
              <Aviso tipo={r.objetivoAlcanzable ? "ok" : "error"}>
                Para la fecha objetivo deben ahorrar {formatear(r.ahorroMensualNecesario)} al mes.
                {r.objetivoAlcanzable ? " Les alcanza." : ` Les faltan ${formatear(r.ahorroMensualNecesario - r.capacidadAhorroMensual)} al mes.`}
              </Aviso>
            )}
            <Separador />
            <Linea t="Gastos mensuales viviendo juntos" v={r.gastosMensualesDespues} />
            <Linea t="Balance mensual después" v={r.balanceMensualDespues} fuerte color={r.balanceMensualDespues < 0 ? C.gasto : C.ingreso} />
            {r.margenPct !== null && <Text style={e.nota}>Margen: {String(r.margenPct).replace(".", ",")} % de los ingresos.</Text>}
          </Tarjeta>

          <Tarjeta estilo={{ gap: 8 }}>
            <Subtitulo>Por persona</Subtitulo>
            {r.personas.map((p) => (
              <View key={p.user_id} style={{ backgroundColor: C.fondo, borderRadius: 10, padding: 10, gap: 3 }}>
                <Text style={{ fontWeight: "700", color: C.tinta }}>{p.nombre}</Text>
                <Linea t="Le toca reunir" v={p.aporteAsignado} />
                {p.aporteMensualNecesario !== null && <Linea t="Ahorro mensual para la fecha" v={p.aporteMensualNecesario} />}
                <Linea t="Capacidad de ahorro hoy" v={p.capacidadAhorro} />
                <Linea t="Su parte de los gastos del hogar" v={p.parteGastosMensuales} />
                <Linea t="Le queda al mes después" v={p.balanceDespues} color={p.balanceDespues < 0 ? C.gasto : undefined} />
              </View>
            ))}
          </Tarjeta>
        </>
      )}
      <Boton texto="Guardar plan" cargando={enviando} onPress={guardar} />

      <Tarjeta estilo={{ gap: 8 }}><Subtitulo>A. Gastos iniciales (para mudarse)</Subtitulo>{lista("inicial")}</Tarjeta>
      <Tarjeta estilo={{ gap: 8 }}><Subtitulo>B. Gastos mensuales viviendo juntos</Subtitulo>{lista("mensual")}</Tarjeta>
      <Tarjeta estilo={{ gap: 8 }}>
        <Subtitulo>C. Fondo de emergencia y fecha</Subtitulo>
        <Campo etiqueta="Meses de gastos esenciales" value={escenario === "personalizado" ? mesesFondo : String(supuestos.mesesFondoEmergencia)}
          onChangeText={setMesesFondo} keyboardType="decimal-pad" editable={escenario === "personalizado"} />
        {fecha
          ? <View style={{ gap: 4 }}><CampoFecha etiqueta="Fecha objetivo de mudanza" valor={fecha} onCambio={setFecha} minimo={d.hoy} /><Pressable onPress={() => setFecha("")}><Text style={e.nota}>Quitar fecha</Text></Pressable></View>
          : <Boton texto="+ Fecha objetivo de mudanza" tipo="secundario" onPress={() => setFecha(d.hoy)} />}
      </Tarjeta>
      <Tarjeta estilo={{ gap: 10 }}>
        <Subtitulo>D. Cada persona</Subtitulo>
        <Text style={e.nota}>Estos valores del plan los ven ambos. Tus movimientos personales siguen siendo privados.</Text>
        {personas.map((p, i) => (
          <View key={p.user_id} style={{ backgroundColor: C.fondo, borderRadius: 10, padding: 10, gap: 8 }}>
            <Text style={{ fontWeight: "700", color: C.tinta }}>{p.nombre}</Text>
            <CampoDinero etiqueta="Ingreso mensual" valor={p.ingresoMensual} onCambio={(c) => cambiarPersona(i, { ingresoMensual: c })}
              ayuda={p.ingresoReal !== null ? `Promedio registrado (3 meses): ${formatear(p.ingresoReal)}` : undefined} />
            <CampoDinero etiqueta="Gastos mensuales hoy" valor={p.gastosHoy} onCambio={(c) => cambiarPersona(i, { gastosHoy: c })} ayuda="Lo que gasta hoy cada mes" />
            <CampoDinero etiqueta="Gastos personales después" valor={p.gastosPersonalesDespues} onCambio={(c) => cambiarPersona(i, { gastosPersonalesDespues: c })} ayuda="Aparte de los del hogar" />
            <CampoDinero etiqueta="Cuotas de deudas personales al mes" valor={p.cuotasDeuda} onCambio={(c) => cambiarPersona(i, { cuotasDeuda: c })} />
            <CampoDinero etiqueta="Ahorro fuera de la app" valor={p.ahorroExtra} onCambio={(c) => cambiarPersona(i, { ahorroExtra: c })}
              ayuda={`En la meta de independencia ya aportó ${formatear(p.ahorroEnMeta)}`} />
            <Campo etiqueta="% del ingreso que es fijo" value={String(p.ingresoFijoPct)} keyboardType="number-pad"
              onChangeText={(t) => cambiarPersona(i, { ingresoFijoPct: Math.min(100, Math.max(0, Number(t) || 0)) })} />
            <Campo etiqueta="% de los costos que asume" value={String(p.aportePct)} keyboardType="number-pad"
              onChangeText={(t) => {
                const v = Math.min(100, Math.max(0, Number(t) || 0));
                setPersonas((ps) => ps.length === 2 ? ps.map((x, j) => ({ ...x, aportePct: j === i ? v : 100 - v })) : ps.map((x, j) => (j === i ? { ...x, aportePct: v } : x)));
              }} />
          </View>
        ))}
      </Tarjeta>
      <Boton texto="Guardar plan" cargando={enviando} onPress={guardar} />
    </Pantalla>
  );
}

function Linea({ t, v, fuerte, color }: { t: string; v: number; fuerte?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
      <Text style={[e.suave, { flex: 1 }]}>{t}</Text>
      <Text style={{ fontVariant: ["tabular-nums"], fontWeight: fuerte ? "700" : "400", color: color ?? C.tinta }}>{v < 0 ? "−" : ""}{formatear(Math.abs(v))}</Text>
    </View>
  );
}
