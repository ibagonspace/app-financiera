// Registrar o editar un ingreso, gasto o traspaso. Funciona sin internet:
// el cambio va a la cola y se sube solo al volver la conexión.
import { router, useLocalSearchParams } from "expo-router";
import { volver } from "../lib/navegacion";
import { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, Switch, Text, View } from "react-native";
import { formatear, hoyISO, leerMonto, servicios, type Espacio, type Frecuencia } from "../compartido";
import { encolar, nuevoId } from "../lib/cola";
import { useFormulario, useMovimiento } from "../lib/datos";
import { useCtx, useSesion } from "../lib/sesion";
import { Aviso, Boton, Campo, CampoFecha, Cargando, Fichas, Pantalla, Segmentos, Tarjeta, e } from "../ui/base";
import { C } from "../ui/tema";

type Tipo = "gasto" | "ingreso" | "traspaso";
const FRECUENCIAS: { v: Frecuencia; t: string }[] = [
  { v: "semanal", t: "Cada semana" }, { v: "quincenal", t: "Cada 14 días" }, { v: "mensual", t: "Cada mes" },
  { v: "bimestral", t: "Cada 2 meses" }, { v: "trimestral", t: "Cada 3 meses" }, { v: "anual", t: "Cada año" },
];
const aTexto = (c: number) => new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(c / 100);

export default function Registrar() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existente = useMovimiento(id);
  if (id && !existente.data) {
    return <Pantalla sinBordeSuperior>{existente.isError ? <Aviso>Para editar necesitas haber visto este movimiento con conexión.</Aviso> : <Cargando />}</Pantalla>;
  }
  if (id && !existente.data?.mov) return <Pantalla sinBordeSuperior><Aviso>Este movimiento ya no existe (quizá tu pareja lo borró).</Aviso></Pantalla>;
  return <Formulario ini={existente.data ?? undefined} />;
}

function Formulario({ ini }: { ini?: NonNullable<ReturnType<typeof useMovimiento>["data"]> }) {
  const ctx = useCtx();
  const { espacio: espacioSesion, enLinea } = useSesion();
  const mov = ini?.mov ?? null;
  const espacio: Espacio = mov ? (mov.household_id ? "compartido" : "personal") : espacioSesion;
  const compartido = espacio === "compartido";
  const { data: f } = useFormulario(espacio);

  const pctInicial = (() => {
    if (!mov || !ini?.reps.length || mov.monto === 0) return null;
    const primero = ini.reps.find((r) => r.user_id === ctx.miembros[0]?.user_id);
    const pct = primero ? Math.round((primero.monto / mov.monto) * 10000) / 100 : null;
    return pct !== null && pct !== ctx.miembros[0]?.porcentaje_aporte ? pct : null;
  })();

  const [tipo, setTipo] = useState<Tipo>(mov?.tipo ?? "gasto");
  const [monto, setMonto] = useState(mov ? aTexto(mov.monto) : "");
  const [descripcion, setDescripcion] = useState(mov?.descripcion ?? "");
  const [cuenta, setCuenta] = useState<string | null>(mov?.account_id ?? null);
  const [destino, setDestino] = useState<string | null>(mov?.to_account_id ?? null);
  const [categoria, setCategoria] = useState<string | null>(mov?.category_id ?? null);
  const [fecha, setFecha] = useState(mov?.fecha ?? hoyISO());
  const [pagadoPor, setPagadoPor] = useState(mov?.pagado_por ?? ctx.userId);
  const [repartoOtro, setRepartoOtro] = useState(pctInicial !== null);
  const [pct, setPct] = useState(String(pctInicial ?? 50).replace(".", ","));
  const [repite, setRepite] = useState(false);
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("mensual");
  const [mas, setMas] = useState(false);
  const [naturaleza, setNaturaleza] = useState<"fijo" | "variable" | "extraordinario">((mov?.naturaleza as "fijo") ?? "variable");
  const [metodo, setMetodo] = useState<string | null>(mov?.metodo_pago ?? null);
  const [notas, setNotas] = useState(mov?.notas ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Cuentas: las del espacio; en compartido, las mías personales solo para aportar (traspaso).
  const opcionesCuenta = useMemo(() => {
    if (!f) return [];
    const propias = compartido && tipo === "traspaso" ? f.propias.map((c) => ({ ...c, nombre: `${c.nombre} (mía)` })) : [];
    return [...f.ctas, ...propias].filter((c) => c.tipo !== "meta" || tipo === "traspaso");
  }, [f, compartido, tipo]);
  const cats = (f?.cats ?? []).filter((c) => c.tipo === (tipo === "ingreso" ? "ingreso" : "gasto"));

  useEffect(() => {
    if (!cuenta && opcionesCuenta.length) setCuenta(opcionesCuenta.find((c) => c.tipo !== "meta")?.account_id ?? null);
  }, [opcionesCuenta, cuenta]);

  const guardar = async () => {
    setError(null);
    const m = leerMonto(monto);
    if (!m) return setError("Escribe un monto válido mayor que cero (ej. 125.000)");
    if (!descripcion.trim()) return setError("Escribe una descripción");
    if (!cuenta) return setError("Elige una cuenta");
    if (tipo === "traspaso" && !destino) return setError("Elige la cuenta de destino");
    if (tipo === "traspaso" && destino === cuenta) return setError("Las cuentas de origen y destino deben ser distintas");
    let repartoPct: number | null = null;
    if (compartido && tipo === "gasto" && repartoOtro) {
      repartoPct = Number(pct.replace(",", "."));
      if (!(repartoPct >= 0 && repartoPct <= 100)) return setError("El porcentaje del reparto debe estar entre 0 y 100");
    }
    const datos: Omit<servicios.EntradaMovimiento, "id"> = {
      espacio, tipo, monto: m, fecha, descripcion: descripcion.trim(), account_id: cuenta,
      to_account_id: tipo === "traspaso" ? destino : null, category_id: tipo === "traspaso" ? null : categoria,
      naturaleza: repite && !mov ? "fijo" : naturaleza, metodo_pago: metodo, notas: notas.trim() || null,
      pagado_por: compartido ? pagadoPor : ctx.userId, reparto_pct: repartoPct,
      frecuencia: !mov && repite && tipo !== "traspaso" ? frecuencia : null,
    };
    setGuardando(true);
    await encolar(mov
      ? { tipo: "movimiento", id: mov.id, edicion: true, base: mov.actualizado_en, datos }
      : { tipo: "movimiento", id: nuevoId(), edicion: false, datos }, ctx.userId);
    setGuardando(false);
    volver();
  };

  const borrar = () => {
    if (!mov) return;
    const hacer = async () => { await encolar({ tipo: "borrar", id: mov.id }, ctx.userId); volver(); };
    if (Platform.OS === "web") { hacer(); return; }
    Alert.alert("¿Borrar este movimiento?", `${mov.descripcion} · ${formatear(mov.monto)}`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Borrar", style: "destructive", onPress: hacer },
    ]);
  };

  if (!f) return <Pantalla sinBordeSuperior><Cargando /></Pantalla>;
  const colorTipo = { gasto: C.gasto, ingreso: C.ingreso, traspaso: C.marino }[tipo];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pantalla sinBordeSuperior>
        <Text style={e.nota}>{compartido ? `Dinero compartido · ${ctx.hogar?.nombre ?? ""}` : "Mi dinero (privado)"}{!enLinea ? " · sin conexión: se subirá luego" : ""}</Text>
        {error && <Aviso>{error}</Aviso>}
        {!mov && (
          <Segmentos valor={tipo} onCambio={(t) => { setTipo(t); setCategoria(null); }} opciones={[
            { v: "gasto", t: "Gasto", color: C.gasto }, { v: "ingreso", t: "Ingreso", color: C.ingreso }, { v: "traspaso", t: "Traspaso", color: C.marino },
          ]} />
        )}
        <Campo
          etiqueta="Monto (COP)" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" placeholder="125.000"
          autoFocus={!mov} style={{ fontSize: 28, fontWeight: "700", color: colorTipo, lineHeight: 34 }}
          ayuda={leerMonto(monto) ? formatear(leerMonto(monto)!) : undefined}
        />
        <Campo etiqueta="Descripción" value={descripcion} onChangeText={setDescripcion} maxLength={200}
          placeholder={tipo === "ingreso" ? "Salario" : tipo === "gasto" ? "Mercado" : "Aporte al fondo común"} />
        <Fichas etiqueta={tipo === "ingreso" ? "Entra a la cuenta" : "Sale de la cuenta"} valor={cuenta} onCambio={setCuenta}
          opciones={opcionesCuenta.map((c) => ({ v: c.account_id, t: c.nombre }))} />
        {tipo === "traspaso" ? (
          <Fichas etiqueta="Entra a" valor={destino} onCambio={setDestino}
            opciones={opcionesCuenta.filter((c) => c.account_id !== cuenta).map((c) => ({ v: c.account_id, t: c.nombre }))} />
        ) : (
          <Fichas etiqueta="Categoría" valor={categoria ?? ""} onCambio={(v) => setCategoria(v || null)}
            opciones={[{ v: "", t: "Sin categoría" }, ...cats.map((c) => ({ v: c.id, t: c.nombre }))]} />
        )}
        <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} />
        {compartido && ctx.miembros.length > 0 && (
          <Fichas etiqueta={tipo === "traspaso" ? "Quién aporta" : tipo === "ingreso" ? "Quién lo trae" : "Quién pagó"} valor={pagadoPor} onCambio={setPagadoPor}
            opciones={ctx.miembros.map((m) => ({ v: m.user_id, t: m.nombre || "—" }))} />
        )}
        {compartido && tipo === "gasto" && ctx.miembros.length === 2 && (
          <Tarjeta>
            <Text style={e.etiqueta}>¿Cómo se reparte?</Text>
            <View style={{ marginTop: 6 }}>
              <Segmentos valor={repartoOtro ? "otro" : "defecto"} onCambio={(v) => setRepartoOtro(v === "otro")} opciones={[
                { v: "defecto", t: `Como siempre (${ctx.miembros.map((m) => `${m.porcentaje_aporte} %`).join(" / ")})` }, { v: "otro", t: "Otro %" },
              ]} />
            </View>
            {repartoOtro && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                <Text>{ctx.miembros[0].nombre} asume</Text>
                <Campo value={pct} onChangeText={setPct} keyboardType="decimal-pad" style={{ width: 70, flex: 0 }} />
                <Text>% y {ctx.miembros[1].nombre} el resto</Text>
              </View>
            )}
          </Tarjeta>
        )}
        {!mov && tipo !== "traspaso" && (
          <Tarjeta>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ flex: 1 }}>Se repite (arriendo, salario, servicios…)</Text>
              <Switch value={repite} onValueChange={setRepite} trackColor={{ true: C.ingreso }} />
            </View>
            {repite && (
              <View style={{ marginTop: 8, gap: 4 }}>
                <Fichas valor={frecuencia} onCambio={setFrecuencia} opciones={FRECUENCIAS} />
                <Text style={e.nota}>Se registrará automáticamente en cada fecha, sin duplicarse.</Text>
              </View>
            )}
          </Tarjeta>
        )}
        <Pressable onPress={() => setMas((x) => !x)}><Text style={{ color: C.marino, fontWeight: "700" }}>{mas ? "Menos opciones" : "Más opciones (tipo, método de pago, notas)"}</Text></Pressable>
        {mas && (
          <View style={{ gap: 12 }}>
            <Fichas etiqueta="Tipo" valor={naturaleza} onCambio={setNaturaleza} opciones={[{ v: "fijo", t: "Fijo" }, { v: "variable", t: "Variable" }, { v: "extraordinario", t: "Extraordinario" }]} />
            <Fichas etiqueta="Método de pago" valor={metodo ?? ""} onCambio={(v) => setMetodo(v || null)} opciones={[
              { v: "", t: "—" }, { v: "efectivo", t: "Efectivo" }, { v: "debito", t: "Débito" }, { v: "credito", t: "Crédito" }, { v: "transferencia", t: "Transferencia" }, { v: "otro", t: "Otro" },
            ]} />
            <Campo etiqueta="Notas" value={notas} onChangeText={setNotas} multiline />
          </View>
        )}
        <Boton texto={mov ? "Guardar cambios" : "Registrar"} onPress={guardar} cargando={guardando} />
        {mov && <Boton texto="Borrar movimiento" tipo="peligro" onPress={borrar} />}
      </Pantalla>
    </KeyboardAvoidingView>
  );
}
