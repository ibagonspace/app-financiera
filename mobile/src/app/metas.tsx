// Metas de ahorro: progreso, aporte mensual por persona, aportes y retiros
// (sin internet también), crear metas y archivarlas.
import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Alert, Platform, Pressable, Switch, Text, View } from "react-native";
import { fechaCorta, formatear, hoyISO, leerMonto, progresoMeta, type Espacio } from "../compartido";
import { encolar, nuevoId } from "../lib/cola";
import { useMetas } from "../lib/datos";
import { useCtx, useSesion } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { servicios } from "../compartido";
import { useQueryClient } from "@tanstack/react-query";
import { Aviso, Boton, Campo, CampoFecha, Cargando, Cifra, Fichas, Pantalla, Progreso, Segmentos, Separador, Subtitulo, Tarjeta, Vacio, e } from "../ui/base";
import { BarraConexion } from "../ui/conexion";
import { C } from "../ui/tema";

export default function Metas() {
  const { ctx } = useSesion();
  if (!ctx) return <Pantalla sinBordeSuperior><Cargando /></Pantalla>;
  return <Contenido />;
}

function Contenido() {
  const ctx = useCtx();
  const { sincronizar, enLinea } = useSesion();
  const qc = useQueryClient();
  const { vista, isFetching } = useMetas();
  // Desde el Inicio se puede llegar con una meta ya abierta para aportar.
  const { abrir } = useLocalSearchParams<{ abrir?: string }>();
  const [abierta, setAbierta] = useState<string | null>(abrir ?? null);
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const hoy = hoyISO();
  const nombre = new Map(ctx.miembros.map((m) => [m.user_id, m.nombre]));
  nombre.set(ctx.userId, ctx.nombre);

  const archivar = (id: string, n: string) => {
    const hacer = async () => {
      const r = await servicios.archivarMeta(supabase, id);
      if (r.error) setAviso({ ok: false, t: r.error }); else qc.invalidateQueries();
    };
    if (!enLinea) return setAviso({ ok: false, t: "Archivar una meta necesita conexión." });
    if (Platform.OS === "web") return void hacer();
    Alert.alert(`¿Archivar “${n}”?`, "Dejará de verse; el dinero aportado sigue en su cuenta.", [
      { text: "Cancelar", style: "cancel" }, { text: "Archivar", style: "destructive", onPress: hacer },
    ]);
  };

  return (
    <Pantalla sinBordeSuperior refrescando={isFetching && !!vista} alRefrescar={sincronizar}>
      <BarraConexion />
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}
      {!vista ? <Cargando /> : (
        <>
          {vista.todas.length === 0 && <Vacio>Todavía no hay metas. Crea la primera abajo.</Vacio>}
          {vista.todas.map((m) => {
            const parts = vista.participantes.filter((p) => p.goal_id === m.id);
            const p = progresoMeta(m.monto_objetivo, m.acumulado, hoy, m.fecha_limite, parts);
            const ap = vista.aportes.filter((a) => a.goal_id === m.id);
            const hist = vista.historial.filter((h) => h.to_account_id === m.account_id).slice(0, 5);
            const compartida = !!m.household_id;
            // En una meta compartida el fondo común va primero y queda elegido:
            // así el progreso se guarda con el dinero de los dos.
            const origenes = [
              ...(compartida ? vista.comunes.filter((c) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada).map((c) => ({ v: c.account_id, t: `${c.nombre} (${formatear(c.saldo)})` })) : []),
              ...vista.mias.filter((c) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada).map((c) => ({ v: c.account_id, t: `${c.nombre} (mía)` })),
            ];
            return (
              <Tarjeta key={m.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={e.etiquetaMayus}>{compartida ? "Compartida" : "Personal"}{m.es_independencia ? " · Independencia" : ""}{m.enCola ? " · cambios por subir" : ""}</Text>
                    <Text style={{ fontSize: 18, fontWeight: "700" }}>{m.nombre}</Text>
                    {m.descripcion ? <Text style={e.suave}>{m.descripcion}</Text> : null}
                  </View>
                  <Pressable onPress={() => archivar(m.id, m.nombre)} hitSlop={10}><Text style={{ color: C.gasto, fontSize: 13 }}>Archivar</Text></Pressable>
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10, marginBottom: 4 }}>
                  <Text><Cifra c={m.acumulado} estilo={{ fontWeight: "700" }} /> de <Cifra c={m.monto_objetivo} /></Text>
                  <Text style={{ fontWeight: "700" }}>{String(p.porcentaje).replace(".", ",")} %</Text>
                </View>
                <Progreso pct={p.porcentaje} />
                <View style={{ flexDirection: "row", marginTop: 10 }}>
                  <View style={{ flex: 1 }}><Text style={e.nota}>Falta</Text><Cifra c={p.pendiente} estilo={{ fontWeight: "700" }} /></View>
                  <View style={{ flex: 1 }}><Text style={e.nota}>Fecha límite</Text><Text>{m.fecha_limite ? `${fechaCorta(m.fecha_limite)} (${p.meses} meses)` : "Sin fecha"}</Text></View>
                </View>
                {p.aporteMensual !== null && (
                  <Text style={[e.nota, { marginTop: 8 }]}>
                    Para llegar a tiempo hay que ahorrar <Cifra c={p.aporteMensual} estilo={[e.nota, { fontWeight: "700", color: C.tinta }]} /> al mes
                    {p.aportePorPersona.length > 0 ? ` (${p.aportePorPersona.map((x) => `${nombre.get(x.user_id)}: ${new Intl.NumberFormat("es-CO").format(x.mensual / 100)}`).join(" · ")})` : ""}
                  </Text>
                )}
                {compartida && ap.length > 0 && (
                  <View style={{ backgroundColor: C.fondo, borderRadius: 12, padding: 10, marginTop: 10 }}>
                    <Text style={{ fontWeight: "700", marginBottom: 4 }}>Aportado por cada uno</Text>
                    {ap.map((a) => {
                      const pactado = parts.find((x) => x.user_id === a.user_id);
                      return (
                        <View key={a.user_id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                          <Text>{nombre.get(a.user_id)} {pactado ? <Text style={e.nota}>(pactado {pactado.porcentaje} %)</Text> : null}</Text>
                          <Cifra c={a.aportado} />
                        </View>
                      );
                    })}
                  </View>
                )}
                {hist.length > 0 && abierta === m.id && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={e.etiqueta}>Últimos aportes</Text>
                    {hist.map((h) => (
                      <View key={h.id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <Text style={e.nota}>{fechaCorta(h.fecha)} · {nombre.get(h.pagado_por) ?? ""}</Text><Cifra c={h.monto} estilo={e.nota} />
                      </View>
                    ))}
                  </View>
                )}
                <View style={{ marginTop: 10 }}>
                  {abierta === m.id
                    ? <FormAporte meta={m} origenes={origenes} alTerminar={(t) => { setAbierta(null); setAviso({ ok: true, t }); }} />
                    : <Boton texto="Aportar o retirar" tipo="secundario" onPress={() => setAbierta(m.id)} />}
                </View>
              </Tarjeta>
            );
          })}
          <NuevaMeta alCrear={(t) => setAviso({ ok: true, t })} />
        </>
      )}
    </Pantalla>
  );
}

function FormAporte({ meta, origenes, alTerminar }: {
  meta: { id: string; nombre: string; account_id: string; household_id: string | null };
  origenes: { v: string; t: string }[];
  alTerminar: (mensaje: string) => void;
}) {
  const ctx = useCtx();
  const { enLinea } = useSesion();
  const [monto, setMonto] = useState("");
  const [desde, setDesde] = useState<string | null>(origenes[0]?.v ?? null);
  const [error, setError] = useState<string | null>(null);
  const enviar = async (retiro: boolean) => {
    const m = leerMonto(monto);
    if (!m) return setError("Escribe un monto válido");
    if (!desde) return setError("Elige de qué cuenta sale el dinero");
    await encolar({
      tipo: "aporte", id: nuevoId(), datos: { goal_id: meta.id, desde, monto: m, fecha: hoyISO(), retiro },
      vista: { cuentaMeta: meta.account_id, nombre: meta.nombre, household_id: meta.household_id },
    }, ctx.userId);
    alTerminar(`${retiro ? "Retiro" : "Aporte"} registrado${enLinea ? "." : ": se subirá al volver la conexión."}`);
  };
  return (
    <View style={{ gap: 10 }}>
      <Separador />
      {error && <Aviso>{error}</Aviso>}
      <Campo etiqueta="Monto" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" placeholder="200.000" autoFocus />
      <Fichas etiqueta="Desde / hacia" valor={desde} onCambio={setDesde} opciones={origenes} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Boton texto="Aportar" onPress={() => enviar(false)} /></View>
        <View style={{ flex: 1 }}><Boton texto="Retirar" tipo="secundario" onPress={() => enviar(true)} /></View>
      </View>
    </View>
  );
}

export function NuevaMeta({ alCrear }: { alCrear: (t: string) => void }) {
  const ctx = useCtx();
  const { enLinea } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [espacio, setEspacio] = useState<Espacio>(ctx.hogar ? "compartido" : "personal");
  const [nombre, setNombre] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [fecha, setFecha] = useState("");
  const [pct, setPct] = useState(String(ctx.miembros[0]?.porcentaje_aporte ?? 50));
  const [indep, setIndep] = useState(false);
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!abierto) return <Boton texto="+ Nueva meta" onPress={() => setAbierto(true)} />;

  const crear = async () => {
    const obj = leerMonto(objetivo);
    if (!nombre.trim()) return setError("Escribe el nombre de la meta");
    if (!obj) return setError("Escribe una cantidad objetivo válida");
    if (fecha && fecha < hoyISO()) return setError("La fecha límite ya pasó");
    const p = Number(pct.replace(",", "."));
    if (espacio === "compartido" && ctx.miembros.length === 2 && !(p >= 0 && p <= 100)) return setError("El porcentaje debe estar entre 0 y 100");
    await encolar({
      tipo: "meta", id: nuevoId(), cuenta: nuevoId(),
      datos: { espacio, nombre: nombre.trim(), objetivo: obj, fecha_limite: fecha || null, pct_primero: p, es_independencia: indep, descripcion: descripcion.trim() || null },
    }, ctx.userId);
    setAbierto(false); setNombre(""); setObjetivo(""); setFecha(""); setDescripcion("");
    alCrear(enLinea ? "Meta creada." : "Meta creada: se subirá al volver la conexión.");
  };

  return (
    <Tarjeta estilo={{ gap: 12 }}>
      <Subtitulo>Nueva meta</Subtitulo>
      {error && <Aviso>{error}</Aviso>}
      {ctx.hogar && <Segmentos valor={espacio} onCambio={setEspacio} opciones={[{ v: "compartido", t: "Compartida" }, { v: "personal", t: "Solo mía" }]} />}
      <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} placeholder="Fondo de emergencia, viaje, trasteo…" maxLength={80} />
      <Campo etiqueta="Cantidad objetivo" value={objetivo} onChangeText={setObjetivo} keyboardType="decimal-pad" placeholder="10.000.000" />
      <CampoFecha etiqueta="Fecha límite (opcional)" valor={fecha} onCambio={setFecha} minimo={hoyISO()} />
      {espacio === "compartido" && ctx.miembros.length === 2 && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text>{ctx.miembros[0].nombre} aporta</Text>
            <Campo value={pct} onChangeText={setPct} keyboardType="decimal-pad" style={{ width: 70, flex: 0 }} />
            <Text style={{ flex: 1 }}>% y {ctx.miembros[1].nombre} el resto</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text>Es el ahorro para independizarnos</Text>
            <Switch value={indep} onValueChange={setIndep} trackColor={{ true: C.ingreso }} />
          </View>
        </>
      )}
      <Campo etiqueta="Descripción (opcional)" value={descripcion} onChangeText={setDescripcion} />
      <Boton texto="Crear meta" onPress={crear} />
      <Boton texto="Cancelar" tipo="texto" onPress={() => setAbierto(false)} />
    </Tarjeta>
  );
}
