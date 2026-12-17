// Mi dinero / Dinero compartido: flujo de caja, proyección, cuentas, recurrentes
// y pagos programados. Mismos cálculos que la web (resumenDinero).
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { fechaCorta, hoyISO, leerMonto, leerSaldo, nombreMes, servicios, type Espacio, type Frecuencia } from "../compartido";
import { useDinero, useFormulario } from "../lib/datos";
import { useCtx } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { useAccion } from "../ui/accion";
import { Aviso, Boton, Campo, CampoFecha, Cargando, Cifra, Fichas, Fila, Indicador, Pantalla, Rejilla, Separador, Subtitulo, Tarjeta, Vacio, e } from "../ui/base";
import { BarraConexion } from "../ui/conexion";
import { C } from "../ui/tema";

const TIPOS: Record<string, string> = { efectivo: "Efectivo", banco: "Banco", ahorro: "Ahorro", tarjeta: "Tarjeta de crédito", meta: "Meta", otra: "Otra" };
const FREC: Record<string, string> = { semanal: "semanal", quincenal: "cada 14 días", mensual: "mensual", bimestral: "bimestral", trimestral: "trimestral", anual: "anual" };

export default function Dinero() {
  const { espacio: e_, pago } = useLocalSearchParams<{ espacio?: string; pago?: string }>();
  const espacio: Espacio = e_ === "compartido" ? "compartido" : "personal";
  const ctx = useCtx();
  const { data, refetch, isFetching } = useDinero(espacio);
  const { ejecutar, aviso, enviando } = useAccion();
  const compartido = espacio === "compartido";
  const hoy = hoyISO();
  const titulo = compartido ? `Compartido${ctx.hogar ? ` · ${ctx.hogar.nombre}` : ""}` : "Mi dinero";

  if (compartido && !ctx.hogar) return <Pantalla sinBordeSuperior><Stack.Screen options={{ title: titulo }} /><Vacio>Aún no tienes espacio compartido. Créalo en Configuración.</Vacio></Pantalla>;
  return (
    <Pantalla sinBordeSuperior refrescando={isFetching && !!data} alRefrescar={refetch}>
      <Stack.Screen options={{ title: titulo }} />
      <BarraConexion />
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}
      {!data ? <Cargando /> : (
        <>
          <Rejilla>
            <Indicador titulo="Disponible" valor={data.resumen.disponible} nota="Saldo menos pagos programados del mes" />
            <Indicador titulo="Comprometido" valor={data.resumen.pendientesMes} nota="Recurrentes que faltan este mes" tono="malo" />
            <Indicador titulo="Destinado a metas" valor={data.resumen.ahorroMetas} tono="ahorro" />
            <Indicador titulo="Gastos fijos al mes" valor={data.resumen.fijosMes} nota={`Gastado este mes: ${new Intl.NumberFormat("es-CO").format(data.resumen.gastosMes / 100)}`} />
          </Rejilla>

          <Tarjeta>
            <Subtitulo>Flujo de caja · {nombreMes(hoy)}</Subtitulo>
            {([
              ["Saldo inicial", data.resumen.flujo.saldoInicial, C.tinta],
              ["Entradas", data.resumen.flujo.ingresos, C.ingreso],
              ["Salidas", data.resumen.flujo.gastos, C.gasto],
              ["Traspasos recibidos", data.resumen.flujo.traspasosEntrada, C.tinta],
              ["Traspasos enviados", data.resumen.flujo.traspasosSalida, C.tinta],
              ["Flujo neto", data.resumen.flujo.flujoNeto, C.tinta],
            ] as const).map(([t, v, color]) => (
              <View key={t} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
                <Text style={e.suave}>{t}</Text><Cifra c={v} signo={t === "Flujo neto"} estilo={{ color, fontWeight: "600" }} />
              </View>
            ))}
            <Separador />
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6 }}>
              <Text style={{ fontWeight: "700" }}>Saldo final</Text><Cifra c={data.resumen.flujo.saldoFinal} estilo={{ fontWeight: "800", fontSize: 17 }} />
            </View>
            <Text style={e.nota}>= inicial + entradas − salidas ± traspasos</Text>
            {data.reglas.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Text style={e.etiquetaMayus}>Proyección (solo recurrentes)</Text>
                {data.resumen.proyeccion.map((p) => (
                  <View key={p.mes} style={{ flexDirection: "row", paddingVertical: 4, gap: 6 }}>
                    <Text style={{ width: 70 }}>{p.mes}</Text>
                    <Cifra c={p.ingresos} estilo={{ flex: 1, textAlign: "right", color: C.ingreso, fontSize: 13 }} />
                    <Cifra c={-p.gastos} estilo={{ flex: 1, textAlign: "right", color: C.gasto, fontSize: 13 }} />
                    <Cifra c={p.saldo} estilo={{ flex: 1, textAlign: "right", fontWeight: "700", fontSize: 13 }} />
                  </View>
                ))}
                <Text style={e.nota}>Es una proyección: no incluye gastos variables que aún no se han registrado.</Text>
              </View>
            )}
          </Tarjeta>

          <Tarjeta>
            <Subtitulo>Cuentas</Subtitulo>
            {data.ctas.filter((c) => !c.archivada).map((c, i) => (
              <View key={c.account_id}>
                {i > 0 && <Separador />}
                <Fila
                  izquierda={c.nombre} sub={TIPOS[c.tipo]}
                  derecha={<View style={{ alignItems: "flex-end" }}>
                    <Cifra c={c.saldo} estilo={{ fontWeight: "700", color: c.saldo < 0 ? C.gasto : C.tinta }} />
                    {!["meta", "tarjeta"].includes(c.tipo) && (
                      <Pressable onPress={() => ejecutar(() => servicios.archivarCuenta(supabase, c.account_id), "Cuenta archivada.")}><Text style={{ color: C.gasto, fontSize: 12 }}>Archivar</Text></Pressable>
                    )}
                  </View>}
                />
              </View>
            ))}
            <NuevaCuenta espacio={espacio} ejecutar={ejecutar} />
          </Tarjeta>

          <Tarjeta>
            <Subtitulo>Ingresos y gastos recurrentes</Subtitulo>
            {data.reglas.length ? data.reglas.map((g, i) => (
              <View key={g.id}>
                {i > 0 && <Separador />}
                <Fila izquierda={g.descripcion} sub={`${FREC[g.frecuencia]} desde ${fechaCorta(g.fecha_inicio)}`}
                  derecha={<View style={{ alignItems: "flex-end" }}>
                    <Cifra c={g.tipo === "gasto" ? -g.monto : g.monto} estilo={{ color: g.tipo === "gasto" ? C.gasto : C.ingreso }} />
                    <Pressable onPress={() => ejecutar(() => servicios.pausarRecurrente(supabase, g.id), "Recurrente detenido.")}><Text style={{ color: C.gasto, fontSize: 12 }}>Detener</Text></Pressable>
                  </View>} />
              </View>
            )) : <Vacio>Al registrar un movimiento marca “Se repite” para verlo aquí.</Vacio>}
          </Tarjeta>

          <PagoProgramado espacio={espacio} abierto={pago === "1"} ejecutar={ejecutar} enviando={enviando} />
        </>
      )}
    </Pantalla>
  );
}

type Ejecutar = ReturnType<typeof useAccion>["ejecutar"];

function NuevaCuenta({ espacio, ejecutar }: { espacio: Espacio; ejecutar: Ejecutar }) {
  const ctx = useCtx();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<"banco" | "efectivo" | "ahorro" | "otra">("banco");
  const [saldo, setSaldo] = useState("");
  if (!abierto) return <Boton texto="+ Agregar cuenta" tipo="secundario" onPress={() => setAbierto(true)} />;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} placeholder="Nequi, Bancolombia…" />
      <Fichas valor={tipo} onCambio={setTipo} opciones={[{ v: "banco", t: "Banco" }, { v: "efectivo", t: "Efectivo" }, { v: "ahorro", t: "Ahorro" }, { v: "otra", t: "Otra" }]} />
      <Campo etiqueta="Saldo actual" value={saldo} onChangeText={setSaldo} keyboardType="numbers-and-punctuation" placeholder="0" />
      <Text style={e.nota}>Las tarjetas de crédito se crean en Deudas, para que cada compra sume a lo que se debe.</Text>
      <Boton texto="Agregar cuenta" onPress={async () => {
        const s = leerSaldo(saldo);
        if (s === null) return void ejecutar(async () => ({ error: "Saldo inicial inválido" }), "");
        if (await ejecutar(() => servicios.crearCuenta(supabase, ctx, { espacio, nombre, tipo, saldo_inicial: s }), "Cuenta creada.")) {
          setAbierto(false); setNombre(""); setSaldo("");
        }
      }} />
    </View>
  );
}

function PagoProgramado({ espacio, abierto: inicial, ejecutar, enviando }: { espacio: Espacio; abierto: boolean; ejecutar: Ejecutar; enviando: boolean }) {
  const ctx = useCtx();
  const { data: f } = useFormulario(espacio);
  const [abierto, setAbierto] = useState(inicial);
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [frecuencia, setFrecuencia] = useState<Frecuencia | "una_vez">("mensual");
  const [fecha, setFecha] = useState(hoyISO());
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<string>("");
  const cuentas = (f?.ctas ?? []).filter((c) => c.tipo !== "meta");
  const cats = (f?.cats ?? []).filter((c) => c.tipo === "gasto");
  if (!abierto) return <Boton texto="+ Agregar pago (suscripción, servicio, cuenta por pagar)" tipo="secundario" onPress={() => setAbierto(true)} />;
  return (
    <Tarjeta estilo={{ gap: 10 }}>
      <Subtitulo>Programar un pago</Subtitulo>
      <Campo etiqueta="Qué es" value={descripcion} onChangeText={setDescripcion} placeholder="Netflix, plan de celular, matrícula…" maxLength={120} />
      <Campo etiqueta="Valor" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" placeholder="45.000" />
      <Fichas etiqueta="Cada cuánto" valor={frecuencia} onCambio={setFrecuencia} opciones={[
        { v: "una_vez", t: "Una vez" }, { v: "semanal", t: "Semanal" }, { v: "quincenal", t: "Quincenal" }, { v: "mensual", t: "Mensual" },
        { v: "bimestral", t: "Cada 2 meses" }, { v: "trimestral", t: "Cada 3 meses" }, { v: "anual", t: "Anual" },
      ]} />
      <CampoFecha etiqueta="Próximo pago" valor={fecha} onCambio={setFecha} />
      <Fichas etiqueta="Se paga con" valor={cuenta ?? cuentas[0]?.account_id} onCambio={setCuenta} opciones={cuentas.map((c) => ({ v: c.account_id, t: c.nombre }))} />
      <Fichas etiqueta="Categoría" valor={categoria || (cats.find((c) => c.nombre === "Suscripciones")?.id ?? "")} onCambio={setCategoria}
        opciones={[{ v: "", t: "Sin categoría" }, ...cats.map((c) => ({ v: c.id, t: c.nombre }))]} />
      <Text style={e.nota}>Se guarda en {espacio === "compartido" ? "el dinero compartido (se reparte entre los dos)" : "tu dinero personal"}. En cada fecha se registra solo como gasto.</Text>
      <Boton texto="Agregar pago" cargando={enviando} onPress={async () => {
        const m = leerMonto(monto);
        const cta = cuenta ?? cuentas[0]?.account_id;
        if (!descripcion.trim()) return void ejecutar(async () => ({ error: "Escribe qué vas a pagar" }), "");
        if (!m) return void ejecutar(async () => ({ error: "Escribe un valor válido" }), "");
        if (!cta) return void ejecutar(async () => ({ error: "Elige de qué cuenta o tarjeta sale" }), "");
        const cat = categoria || (cats.find((c) => c.nombre === "Suscripciones")?.id ?? "");
        if (await ejecutar(() => servicios.crearPagoProgramado(supabase, ctx, { espacio, descripcion, monto: m, frecuencia, fecha, cuenta: cta, categoria: cat || null }),
          "Pago programado: aparecerá en próximos pagos y se registrará como gasto en su fecha.")) {
          setAbierto(false); setDescripcion(""); setMonto("");
        }
      }} />
    </Tarjeta>
  );
}
