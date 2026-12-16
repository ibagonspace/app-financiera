// Deudas y tarjetas de crédito: mismos cálculos que la web (proyección, intereses,
// estrategias de pago). Las escrituras necesitan conexión (van directo a las RPC).
import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  fechaCorta, hoyISO, interesDelMes, leerMonto, planDePago, proximoPago, proyectarDeuda, servicios, sumar, sumarMeses, tasaMensual,
  type DeudaPlan, type Espacio, type FilaCategoria, type FilaCuenta, type FilaDeuda, type PlanDeudas,
} from "../compartido";
import { useDeudas } from "../lib/datos";
import { useCtx } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { useAccion } from "../ui/accion";
import { Aviso, Boton, Campo, CampoFecha, Cargando, Cifra, Fichas, Indicador, Pantalla, Progreso, Rejilla, Separador, Subtitulo, Tarjeta, Vacio, e } from "../ui/base";
import { BarraConexion } from "../ui/conexion";
import { C } from "../ui/tema";

const pct = (x: number, dec = 1) => x.toFixed(dec).replace(".", ",");
const enMeses = (n: number) => {
  const a = Math.floor(n / 12), m = n % 12;
  return [a && `${a} año${a > 1 ? "s" : ""}`, m && `${m} mes${m > 1 ? "es" : ""}`].filter(Boolean).join(" y ") || "0 meses";
};
const sinDecimales = (c: number) => `${Math.floor(c / 100)}${c % 100 ? `,${String(c % 100).padStart(2, "0")}` : ""}`;
const NOMBRE_ESTRATEGIA = { minimo: "Solo las cuotas", avalancha: "Avalancha (mayor interés primero)", bola_de_nieve: "Bola de nieve (la más pequeña primero)" };

type Ejecutar = ReturnType<typeof useAccion>["ejecutar"];
type Pago = { id: string; debt_id: string; fecha: string; capital: number; interes: number; pagado_por: string };

export default function Deudas() {
  const ctx = useCtx();
  const { data, refetch, isFetching } = useDeudas();
  const { ejecutar, aviso, enviando } = useAccion();
  const [extraTxt, setExtraTxt] = useState("");
  const hoy = hoyISO();

  if (!data) return <Pantalla sinBordeSuperior><Stack.Screen options={{ title: "Deudas" }} /><Cargando /></Pantalla>;
  const { todas, mias, comunes, catsMias, catsComunes } = data;
  const ids = new Set(todas.map((d) => d.id));
  const pagos = (data.pagos as Pago[]).filter((p) => ids.has(p.debt_id));
  const nombre = new Map(ctx.miembros.map((m) => [m.user_id, m.nombre]));
  nombre.set(ctx.userId, ctx.nombre);
  const conPlata = (c: FilaCuenta) => !["meta", "tarjeta"].includes(c.tipo) && !c.archivada;
  const pagables = (compartida: boolean, tarjeta = false) =>
    (compartida ? (tarjeta ? [...comunes, ...mias] : comunes) : mias).filter(conPlata);
  const gastosDe = (compartida: boolean) => (compartida ? catsComunes : catsMias).filter((c) => c.tipo === "gasto");

  const vivas = todas.filter((d) => d.saldo_pendiente > 0);
  const plan: DeudaPlan[] = vivas.map((d) => ({ id: d.id, nombre: d.nombre, saldo: d.saldo_pendiente, tasaEA: d.tasa_ea, cuota: d.cuota_mensual }));
  const extra = leerMonto(extraTxt) ?? 0;
  const minimo = planDePago(plan, 0, "minimo");
  const estrategias: PlanDeudas[] = plan.length ? [minimo, planDePago(plan, extra, "avalancha"), planDePago(plan, extra, "bola_de_nieve")] : [];

  return (
    <Pantalla sinBordeSuperior refrescando={isFetching} alRefrescar={refetch}>
      <Stack.Screen options={{ title: "Deudas" }} />
      <BarraConexion />
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}
      <Rejilla>
        <Indicador titulo="Total pendiente" valor={sumar(vivas.map((d) => d.saldo_pendiente))} tono="malo" nota={ctx.hogar ? "Tuyas y compartidas" : undefined} />
        <Indicador titulo="Cuotas al mes" valor={sumar(vivas.map((d) => d.cuota_mensual))} nota="Se restan de la capacidad de ahorro" />
        <Indicador titulo="Intereses pagados" valor={sumar(todas.map((d) => d.intereses_pagados))} nota="Incluye los de tarjetas" />
      </Rejilla>
      <Tarjeta>
        <Text style={e.etiquetaMayus}>Libres de deudas</Text>
        <Text style={{ fontSize: 22, fontWeight: "700", color: C.tinta }}>
          {plan.length === 0 ? "Ya" : minimo.meses === null ? "—" : fechaCorta(sumarMeses(hoy, minimo.meses))}
        </Text>
        <Text style={e.nota}>{plan.length === 0 ? "No hay deudas pendientes" : minimo.meses === null ? "Las cuotas no alcanzan a pagarlas" : `Pagando solo las cuotas (${enMeses(minimo.meses)})`}</Text>
      </Tarjeta>

      {todas.length === 0 && <Vacio>No hay deudas registradas. Si tienen alguna (tarjeta, crédito, préstamo), regístrenla abajo para que cuente en el plan.</Vacio>}

      {todas.map((d) => (
        <TarjetaDeuda key={d.id} d={d} hoy={hoy} nombre={nombre} pagos={pagos.filter((p) => p.debt_id === d.id).slice(0, 6)}
          ctasPago={pagables(!!d.household_id, d.es_tarjeta)} cats={gastosDe(!!d.household_id)} ejecutar={ejecutar} enviando={enviando} />
      ))}

      {plan.length > 0 && (
        <Tarjeta estilo={{ gap: 8 }}>
          <Subtitulo>¿Cómo salir más rápido?</Subtitulo>
          <Campo etiqueta="Dinero extra al mes para deudas" value={extraTxt} onChangeText={setExtraTxt} keyboardType="decimal-pad" placeholder="200.000" />
          {estrategias.map((s) => (
            <View key={s.estrategia} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.borde }}>
              <Text style={{ fontWeight: "600", color: C.tinta }}>{NOMBRE_ESTRATEGIA[s.estrategia]}</Text>
              <Text style={e.suave}>
                {s.meses === null ? "No se terminan" : enMeses(s.meses)} · intereses {s.intereses === null ? "—" : ""}
                {s.intereses !== null && <Cifra c={s.intereses} estilo={e.suave} />}
              </Text>
              <Text style={e.nota}>{s.orden.map((o) => o.nombre).join(" → ")}</Text>
            </View>
          ))}
          <Text style={e.nota}>Proyección, no datos reales: supone la misma cuota cada mes, tasa fija y sin compras nuevas.{extra === 0 ? " Escribe un dinero extra para comparar estrategias." : ""}</Text>
        </Tarjeta>
      )}

      <NuevaDeuda ejecutar={ejecutar} enviando={enviando} />
    </Pantalla>
  );
}

function TarjetaDeuda({ d, hoy, nombre, pagos, ctasPago, cats, ejecutar, enviando }: {
  d: FilaDeuda; hoy: string; nombre: Map<string, string>; pagos: Pago[]; ctasPago: FilaCuenta[]; cats: FilaCategoria[]; ejecutar: Ejecutar; enviando: boolean;
}) {
  const [verHist, setVerHist] = useState(false);
  const compartida = !!d.household_id;
  const tarjeta = d.es_tarjeta;
  const pagada = d.saldo_pendiente === 0;
  const proy = proyectarDeuda(d.saldo_pendiente, d.tasa_ea, d.cuota_mensual, hoy);
  const avance = d.saldo_inicial > 0 ? (d.capital_pagado / d.saldo_inicial) * 100 : 0;
  const proxima = d.dia_pago ? proximoPago(hoy, d.dia_pago) : null;
  const tarde = d.fecha_vencimiento && proy.fechaFin && proy.fechaFin > d.fecha_vencimiento;
  return (
    <Tarjeta estilo={{ gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={e.etiquetaMayus}>
            {tarjeta ? "Tarjeta de crédito · " : ""}{compartida ? `compartida · responsable: ${nombre.get(d.responsable) ?? "—"}` : "personal"}
          </Text>
          <Text style={{ fontSize: 18, fontWeight: "700", color: C.tinta }}>{d.nombre}</Text>
          {!!d.acreedor && <Text style={e.suave}>{d.acreedor}</Text>}
        </View>
        <Pressable onPress={() => ejecutar(() => servicios.archivarDeuda(supabase, d.id), "Deuda archivada.")}>
          <Text style={{ color: C.gasto, fontWeight: "600" }}>Archivar</Text>
        </Pressable>
      </View>

      {tarjeta ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: C.tinta }}>Debe <Cifra c={d.saldo_pendiente} estilo={{ fontWeight: "700" }} />{d.cupo ? <> de un cupo de <Cifra c={d.cupo} /></> : null}</Text>
          {d.cupo_disponible !== null && <Text style={e.suave}>Disponible <Cifra c={d.cupo_disponible} estilo={{ fontWeight: "700" }} /></Text>}
          {d.cupo ? <Progreso pct={(d.saldo_pendiente / d.cupo) * 100} color={C.gasto} /> : null}
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Text style={{ color: C.tinta }}>Debe <Cifra c={d.saldo_pendiente} estilo={{ fontWeight: "700" }} /> de <Cifra c={d.saldo_inicial} /> · {pct(avance, 0)} % pagado</Text>
          <Progreso pct={avance} />
        </View>
      )}

      <Text style={{ color: C.tinta }}>
        <Text style={e.suave}>Interés: </Text>{d.tasa_ea > 0 ? `${pct(d.tasa_ea, 2)} % E.A. (${pct(tasaMensual(d.tasa_ea) * 100, 2)} % mes)` : "Sin intereses"}
      </Text>
      <Text style={{ color: C.tinta }}>
        <Text style={e.suave}>{tarjeta ? "Pago mínimo: " : "Cuota: "}</Text><Cifra c={d.cuota_mensual} />{proxima ? ` · próxima ${fechaCorta(proxima)}` : ""}
      </Text>
      {!pagada && (
        <Text style={{ color: proy.meses === null ? C.gasto : C.tinta }}>
          {proy.meses === null
            ? "⚠️ La cuota no alcanza a cubrir los intereses: la deuda no baja."
            : <>Terminan en <Text style={{ fontWeight: "700" }}>{enMeses(proy.meses)}</Text> ({fechaCorta(proy.fechaFin!)}){proy.interesesFuturos ? <>, pagando <Cifra c={proy.interesesFuturos} /> más en intereses</> : null}.</>}
          {tarde ? `\nCon esta cuota terminan después del vencimiento (${fechaCorta(d.fecha_vencimiento!)}).` : ""}
        </Text>
      )}
      {(d.plazo_meses || d.fecha_vencimiento) && (
        <Text style={e.nota}>
          {d.plazo_meses ? `Plazo: ${d.plazo_meses} meses desde ${fechaCorta(d.fecha_inicio)}` : ""}
          {d.plazo_meses && d.fecha_vencimiento ? " · " : ""}
          {d.fecha_vencimiento ? `Vence: ${fechaCorta(d.fecha_vencimiento)}` : ""}
        </Text>
      )}
      {d.intereses_pagados > 0 && <Text style={e.nota}>{tarjeta ? "Intereses y cargos cobrados" : "Intereses pagados"} hasta hoy: <Cifra c={d.intereses_pagados} estilo={e.nota} /></Text>}

      {pagos.length > 0 && (
        <View>
          <Pressable onPress={() => setVerHist((x) => !x)}><Text style={{ color: C.marino }}>{verHist ? "▾" : "▸"} {tarjeta ? "Pagos y cargos" : "Historial de pagos"} ({d.numero_pagos})</Text></Pressable>
          {verHist && pagos.map((p) => (
            <View key={p.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
              <Text style={e.suave}>{fechaCorta(p.fecha)}{compartida ? ` · ${nombre.get(p.pagado_por) ?? ""}` : ""}</Text>
              {tarjeta
                ? (p.capital > 0 ? <Text>Pago <Cifra c={p.capital} /></Text> : <Text style={{ color: C.gasto }}>Cargo <Cifra c={p.interes} estilo={{ color: C.gasto }} /></Text>)
                : <Text><Cifra c={p.capital + p.interes} /> <Text style={e.nota}>(interés <Cifra c={p.interes} estilo={e.nota} />)</Text></Text>}
            </View>
          ))}
        </View>
      )}

      <Separador />
      {tarjeta ? (
        <>
          {cats.length > 0 && <CompraTarjeta d={d} cats={cats} ejecutar={ejecutar} enviando={enviando} />}
          {pagada ? <Aviso tipo="ok">Al día: no debes nada en esta tarjeta.</Aviso>
            : ctasPago.length === 0 ? <Text style={e.nota}>Para pagarla hace falta una cuenta con plata (banco o efectivo).</Text>
            : <PagarTarjeta d={d} ctas={ctasPago} compartida={compartida} ejecutar={ejecutar} enviando={enviando} />}
          <CargoTarjeta d={d} ejecutar={ejecutar} enviando={enviando} />
        </>
      ) : pagada ? <Aviso tipo="ok">¡Pagada! Pueden archivarla.</Aviso>
        : ctasPago.length === 0 ? <Text style={e.nota}>Para registrar pagos hace falta una cuenta {compartida ? "compartida" : "personal"}.</Text>
        : <PagarDeuda d={d} ctas={ctasPago} compartida={compartida} ejecutar={ejecutar} enviando={enviando} />}
    </Tarjeta>
  );
}

function Desplegable({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setAbierto((x) => !x)}><Text style={{ color: C.marino, fontWeight: "600" }}>{abierto ? "▾" : "▸"} {titulo}</Text></Pressable>
      {abierto && children}
    </View>
  );
}

function CompraTarjeta({ d, cats, ejecutar, enviando }: { d: FilaDeuda; cats: FilaCategoria[]; ejecutar: Ejecutar; enviando: boolean }) {
  const [monto, setMonto] = useState("");
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  return (
    <Desplegable titulo="Registrar compra">
      <Campo etiqueta="Valor" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" placeholder="85.000" />
      <Campo etiqueta="Qué fue" value={desc} onChangeText={setDesc} placeholder="Mercado" maxLength={120} />
      <Fichas etiqueta="Categoría" valor={cat} onCambio={setCat} opciones={cats.map((c) => ({ v: c.id, t: c.nombre }))} />
      <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} />
      <Text style={e.nota}>Cuenta como gasto del mes y sube la deuda de la tarjeta.</Text>
      <Boton texto="Registrar compra" tipo="secundario" cargando={enviando} onPress={async () => {
        if (!cat) return void ejecutar(async () => ({ error: "Elige la categoría" }), "");
        if (await ejecutar(() => servicios.comprarConTarjeta(supabase, { deuda: d.id, monto: leerMonto(monto), descripcion: desc, categoria: cat, fecha }),
          "Compra registrada: cuenta como gasto del mes y subió la deuda de la tarjeta.")) { setMonto(""); setDesc(""); }
      }} />
    </Desplegable>
  );
}

function PagarTarjeta({ d, ctas, compartida, ejecutar, enviando }: { d: FilaDeuda; ctas: FilaCuenta[]; compartida: boolean; ejecutar: Ejecutar; enviando: boolean }) {
  const [monto, setMonto] = useState(sinDecimales(Math.min(d.cuota_mensual || d.saldo_pendiente, d.saldo_pendiente)));
  const [cuenta, setCuenta] = useState(ctas[0].account_id);
  const [fecha, setFecha] = useState(hoyISO());
  return (
    <Desplegable titulo="Pagar tarjeta">
      <Campo etiqueta="Pago" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      <Fichas etiqueta="Sale de" valor={cuenta} onCambio={setCuenta} opciones={ctas.map((c) => ({ v: c.account_id, t: `${c.nombre}${compartida && c.owner_user_id ? " (personal)" : ""}` }))} />
      <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} />
      <Text style={e.nota}>La plata pasa de tu cuenta a la tarjeta: baja la deuda y no cuenta como gasto, porque cada compra ya se contó.</Text>
      <Boton texto="Pagar tarjeta" cargando={enviando} onPress={() =>
        ejecutar(() => servicios.pagarTarjeta(supabase, { deuda: d.id, cuenta, monto: leerMonto(monto), fecha }),
          "Pago de tarjeta registrado: bajó la deuda. No cuenta como gasto nuevo.")} />
    </Desplegable>
  );
}

function CargoTarjeta({ d, ejecutar, enviando }: { d: FilaDeuda; ejecutar: Ejecutar; enviando: boolean }) {
  const [concepto, setConcepto] = useState<"Intereses" | "Cuota de manejo">("Intereses");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  return (
    <Desplegable titulo="El banco cobró intereses o cuota de manejo">
      <Fichas etiqueta="Concepto" valor={concepto} onCambio={setConcepto} opciones={[{ v: "Intereses", t: "Intereses" }, { v: "Cuota de manejo", t: "Cuota de manejo" }]} />
      <Campo etiqueta="Valor (del extracto)" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} />
      <Boton texto="Registrar cargo" tipo="secundario" cargando={enviando} onPress={async () => {
        if (await ejecutar(() => servicios.cargarInteresTarjeta(supabase, { deuda: d.id, monto: leerMonto(monto), concepto, fecha }),
          "Cargo registrado: quedó como gasto en Deudas y subió la deuda de la tarjeta.")) setMonto("");
      }} />
    </Desplegable>
  );
}

function PagarDeuda({ d, ctas, compartida, ejecutar, enviando }: { d: FilaDeuda; ctas: FilaCuenta[]; compartida: boolean; ejecutar: Ejecutar; enviando: boolean }) {
  const interesSugerido = Math.min(interesDelMes(d.saldo_pendiente, d.tasa_ea), d.cuota_mensual || Infinity);
  const montoSugerido = Math.min(d.cuota_mensual || d.saldo_pendiente, d.saldo_pendiente + interesSugerido);
  const [monto, setMonto] = useState(sinDecimales(montoSugerido));
  const [interes, setInteres] = useState(sinDecimales(interesSugerido));
  const [cuenta, setCuenta] = useState(ctas[0].account_id);
  const [fecha, setFecha] = useState(hoyISO());
  return (
    <Desplegable titulo="Registrar pago">
      <Campo etiqueta="Pago" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
      <Campo etiqueta="De eso, intereses" value={interes} onChangeText={setInteres} keyboardType="decimal-pad" />
      <Fichas etiqueta="Sale de" valor={cuenta} onCambio={setCuenta} opciones={ctas.map((c) => ({ v: c.account_id, t: c.nombre }))} />
      <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} />
      <Text style={e.nota}>Los intereses vienen calculados sobre el saldo; cámbialos si el extracto dice otra cosa. El pago queda como gasto en Deudas{compartida ? " y se reparte como los demás gastos compartidos" : ""}.</Text>
      <Boton texto="Registrar pago" cargando={enviando} onPress={() =>
        ejecutar(() => servicios.pagarDeuda(supabase, { deuda: d.id, cuenta, monto: leerMonto(monto), interes: leerMonto(interes, true), fecha }),
          "Pago registrado: quedó como gasto y bajó el saldo de la deuda.")} />
    </Desplegable>
  );
}

function NuevaDeuda({ ejecutar, enviando }: { ejecutar: Ejecutar; enviando: boolean }) {
  const ctx = useCtx();
  const [abierto, setAbierto] = useState(false);
  const [clase, setClase] = useState<"deuda" | "tarjeta">("deuda");
  const [espacio, setEspacio] = useState<Espacio>("personal");
  const [f, setF] = useState({ nombre: "", acreedor: "", saldo: "", cupo: "", tasa: "", cuota: "", dia: "", plazo: "", notas: "" });
  const [venc, setVenc] = useState("");
  const [responsable, setResponsable] = useState(ctx.userId);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChangeText: (t: string) => setF((x) => ({ ...x, [k]: t })) });
  const entero = (t: string, min: number, max: number) => {
    if (!t.trim()) return null;
    const n = Number(t);
    return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
  };
  if (!abierto) return <Boton texto="+ Nueva deuda o tarjeta" tipo="secundario" onPress={() => setAbierto(true)} />;
  const tarjeta = clase === "tarjeta";
  return (
    <Tarjeta estilo={{ gap: 10 }}>
      <Subtitulo>Nueva deuda o tarjeta</Subtitulo>
      <Fichas etiqueta="¿Qué es?" valor={clase} onCambio={setClase} opciones={[{ v: "deuda", t: "Crédito o préstamo" }, { v: "tarjeta", t: "Tarjeta de crédito" }]} />
      {ctx.hogar && <Fichas etiqueta="¿De quién?" valor={espacio} onCambio={setEspacio} opciones={[{ v: "personal", t: "Personal (solo mía)" }, { v: "compartido", t: "Compartida (de los dos)" }]} />}
      <Campo etiqueta="Nombre" {...campo("nombre")} placeholder={tarjeta ? "Nu" : "Crédito de libre inversión"} maxLength={80} />
      <Campo etiqueta="Acreedor (opcional)" {...campo("acreedor")} placeholder="Banco, almacén, persona…" maxLength={80} />
      <Campo etiqueta={tarjeta ? "Cuánto se debe hoy (0 si nada)" : "Cuánto se debe hoy"} {...campo("saldo")} keyboardType="decimal-pad" placeholder="2.000.000" />
      {tarjeta && <Campo etiqueta="Cupo total (opcional)" {...campo("cupo")} keyboardType="decimal-pad" placeholder="5.000.000" />}
      <Campo etiqueta="Interés % E.A. (0 si no cobra)" {...campo("tasa")} keyboardType="decimal-pad" placeholder="28,5" />
      <Campo etiqueta={tarjeta ? "Lo que planeas pagar al mes" : "Cuota mensual"} {...campo("cuota")} keyboardType="decimal-pad" placeholder="250.000" />
      <Campo etiqueta="Día de pago (opcional)" {...campo("dia")} keyboardType="number-pad" placeholder="15" />
      {!tarjeta && <Campo etiqueta="Plazo en meses (opcional)" {...campo("plazo")} keyboardType="number-pad" placeholder="24" />}
      {!tarjeta && (venc
        ? <View style={{ gap: 4 }}><CampoFecha etiqueta="Fecha de vencimiento" valor={venc} onCambio={setVenc} /><Pressable onPress={() => setVenc("")}><Text style={e.nota}>Quitar fecha</Text></Pressable></View>
        : <Boton texto="+ Fecha de vencimiento (opcional)" tipo="secundario" onPress={() => setVenc(hoyISO())} />)}
      {espacio === "compartido" && ctx.miembros.length === 2 && (
        <Fichas etiqueta="¿Quién se encarga de pagarla?" valor={responsable} onCambio={setResponsable} opciones={ctx.miembros.map((m) => ({ v: m.user_id, t: m.nombre }))} />
      )}
      <Campo etiqueta="Notas (opcional)" {...campo("notas")} maxLength={300} />
      {tarjeta && <Text style={e.nota}>Una tarjeta crea también su cuenta (“Tarjeta …”): las compras salen de ella y suben la deuda; los pagos la bajan.</Text>}
      <Boton texto="Registrar" cargando={enviando} onPress={async () => {
        if (!f.nombre.trim()) return void ejecutar(async () => ({ error: "Escribe el nombre de la deuda" }), "");
        const ok = await ejecutar(() => servicios.crearDeuda(supabase, ctx, {
          clase, espacio, nombre: f.nombre.trim(), acreedor: f.acreedor.trim() || undefined,
          saldo: leerMonto(f.saldo, tarjeta), cupo: tarjeta && f.cupo.trim() ? leerMonto(f.cupo) : undefined,
          cuota: leerMonto(f.cuota, true), tasa: f.tasa.trim() ? Number(f.tasa.replace(",", ".")) : 0,
          dia_pago: entero(f.dia, 1, 31), plazo: tarjeta ? null : entero(f.plazo, 1, 600), vencimiento: tarjeta ? null : venc || null,
          responsable, notas: f.notas.trim() || undefined,
        }), tarjeta ? "Tarjeta creada. Registra cada compra con ella y, al pagar, usa “Pagar tarjeta”." : "Deuda registrada.");
        if (ok) { setAbierto(false); setF({ nombre: "", acreedor: "", saldo: "", cupo: "", tasa: "", cuota: "", dia: "", plazo: "", notas: "" }); setVenc(""); }
      }} />
    </Tarjeta>
  );
}
