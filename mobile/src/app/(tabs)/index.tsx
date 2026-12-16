import { useState } from "react";
import { Link, router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { fechaCorta, nombreMes, progresoMeta, rangoMes, salidasDelMes, sumarSeries } from "../../compartido";
import { useInicio, useSerieHogar } from "../../lib/datos";
import { useSesion } from "../../lib/sesion";
import { Aviso, Cargando, Cifra, Fila, Indicador, Pantalla, Progreso, Rejilla, Separador, Subtitulo, Tarjeta, Titulo, Vacio, e } from "../../ui/base";
import { BarraSuperior, TarjetaSaldo } from "../../ui/marca";
import { BarraConexion } from "../../ui/conexion";
import { SelectorEspacio } from "../../ui/espacio";
import { DistribucionGastos, IngresosVsGastos } from "../../ui/graficos";
import { C } from "../../ui/tema";
import { NuevaMeta } from "../metas";
import { DetalleTarjetaHogar, usePresupuestoHogar } from "../../ui/presupuesto";

export default function Inicio() {
  const { ctx } = useSesion();
  if (!ctx) return <Pantalla><BarraConexion /><Cargando /></Pantalla>;
  return <Contenido />;
}

function Contenido() {
  const { ctx, sincronizar } = useSesion();
  const { vista, hoy, isFetching, error } = useInicio();
  const [avisoMeta, setAvisoMeta] = useState<string | null>(null);
  // En Compartido la tarjeta negra muestra el total de los dos (solo totales y %).
  const mes = rangoMes(hoy);
  const hogarTotal = usePresupuestoHogar(vista
    ? { disponible: vista.resumen.disponible, ingresos: vista.resumen.ingresos, gastos: salidasDelMes(vista.movs, vista.ctas, mes.desde, mes.hasta) }
    : { disponible: 0, ingresos: 0, gastos: 0 });
  const hogar = ctx!.espacio === "compartido" && vista ? hogarTotal : null;
  const compartido = ctx!.espacio === "compartido";
  const serieDosQ = useSerieHogar(compartido);
  // En Compartido, ingresos, gastos y balance del mes son los de los dos
  // (cuentas personales de cada uno + cuentas compartidas).
  const ing = hogar ? hogar.ingresosTotal : vista?.resumen.ingresos ?? 0;
  const gas = hogar ? hogar.gastosTotal : vista?.resumen.gastos ?? 0;
  const bal = hogar ? hogar.balanceTotal : vista?.resumen.balance ?? 0;
  const tasa = hogar ? (ing > 0 ? Math.round((bal / ing) * 1000) / 10 : null) : vista?.resumen.tasa ?? null;
  const titulo = compartido ? `Nuestro dinero · ${nombreMes(hoy)}` : `Hola, ${ctx!.nombre || "de nuevo"} · ${nombreMes(hoy)}`;

  return (
    <Pantalla refrescando={isFetching && !!vista} alRefrescar={sincronizar}>
      <BarraSuperior nombres={ctx!.miembros.length ? ctx!.miembros.map((m) => m.nombre) : [ctx!.nombre]} />
      <Titulo>{titulo}</Titulo>
      <SelectorEspacio />
      <BarraConexion />
      {error && !vista && <Aviso>No se pudieron cargar los datos. Desliza hacia abajo para reintentar.</Aviso>}
      {!ctx!.hogar && (
        <Pressable onPress={() => router.push("/configuracion")}>
          <Aviso tipo="ok">Crea el espacio compartido e invita a tu pareja para registrar gastos comunes y metas conjuntas →</Aviso>
        </Pressable>
      )}
      {!vista ? <Cargando /> : (
        <>
          {/* Mismo orden que la web: el saldo disponible va primero (como tarjeta Buckme). */}
          <TarjetaSaldo
            valor={hogar ? hogar.disponibleTotal : vista.resumen.disponible}
            etiqueta={hogar ? "Disponible de los dos" : "Saldo disponible"}
            extra={hogar ? <DetalleTarjetaHogar p={hogar} /> : undefined}
            onPress={() => router.push({ pathname: "/dinero", params: { espacio: ctx!.espacio } })} />
          <Rejilla>
            <Indicador titulo="Ingresos del mes" valor={ing} tono="bueno" nota={hogar ? "De los dos" : undefined} />
            <Indicador titulo="Gastos del mes" valor={gas} tono="malo" nota={hogar ? "De los dos" : undefined} />
            <Indicador
              titulo="Balance del mes" valor={bal} tono={bal < 0 ? "malo" : "bueno"}
              nota={tasa === null ? "Sin ingresos registrados" : `Ahorro: ${String(tasa).replace(".", ",")} % de los ingresos`}
            />
            <Indicador titulo={compartido ? "Ahorro conjunto" : "Ahorros"} valor={vista.resumen.ahorros} tono="ahorro" nota="Cuentas de ahorro y metas" />
            <Indicador
              titulo="Deudas pendientes" valor={vista.resumen.totalDeuda} tono={vista.resumen.totalDeuda > 0 ? "malo" : "neutro"}
              nota={vista.resumen.totalDeuda > 0 ? <Text>Cuotas: <Cifra c={vista.resumen.cuotasDeuda} estilo={e.nota} />/mes</Text> : "Sin deudas registradas"}
            />
            {!compartido && ctx!.hogar && <Indicador titulo="Aporté a lo compartido" valor={vista.resumen.aportadoAlHogar} nota="Traspasos este mes" />}
          </Rejilla>

          {compartido && (
            <Tarjeta>
              <Subtitulo>Aportes de cada uno este mes</Subtitulo>
              <View style={{ gap: 10 }}>
                {vista.resumen.aportes.map((a) => {
                  const dif = a.pagado - a.corresponde;
                  return (
                    <View key={a.user_id} style={{ backgroundColor: C.fondo, borderRadius: 12, padding: 10, gap: 2 }}>
                      <Text style={{ fontWeight: "700" }}>{a.nombre}</Text>
                      <Text style={e.nota}>Pagó en gastos comunes: <Cifra c={a.pagado} estilo={e.nota} /></Text>
                      <Text style={e.nota}>Le corresponde según el reparto: <Cifra c={a.corresponde} estilo={e.nota} /></Text>
                      <Text style={e.nota}>Puso en el fondo común o metas: <Cifra c={a.traspasos} estilo={e.nota} /></Text>
                      <Text style={{ fontWeight: "700", color: dif >= 0 ? C.ingreso : C.gasto, marginTop: 2 }}>
                        {dif === 0 ? "Está al día" : dif > 0 ? <>Ha pagado <Cifra c={dif} estilo={{ color: C.ingreso }} /> de más</> : <>Debe <Cifra c={-dif} estilo={{ color: C.gasto }} /></>}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Tarjeta>
          )}

          <Tarjeta>
            <Subtitulo>Ingresos y gastos, últimos 6 meses</Subtitulo>
            {vista.movs.length || serieDosQ.data ? <IngresosVsGastos datos={compartido ? sumarSeries(vista.resumen.serie, serieDosQ.data) : vista.resumen.serie} /> : <Vacio>Aún no hay movimientos registrados.</Vacio>}
          </Tarjeta>
          <Tarjeta>
            <Subtitulo>¿En qué se va el dinero este mes?</Subtitulo>
            {vista.resumen.distribucion.length ? <DistribucionGastos datos={vista.resumen.distribucion} /> : <Vacio>Sin gastos este mes.</Vacio>}
          </Tarjeta>

          <Tarjeta>
            <Subtitulo>Próximos pagos (30 días)</Subtitulo>
            {vista.resumen.proximos.length ? vista.resumen.proximos.map((p, i) => (
              <View key={i}>
                {i > 0 && <Separador />}
                <Fila izquierda={p.descripcion} sub={fechaCorta(p.fecha)} derecha={<Cifra c={p.monto} estilo={{ color: C.gasto }} />} />
              </View>
            )) : <Vacio>Agrega tus suscripciones o cuentas por pagar en {compartido ? "Dinero compartido" : "Mi dinero"}.</Vacio>}
            <Link href={{ pathname: "/dinero", params: { espacio: ctx!.espacio, pago: "1" } }} style={{ color: C.marino, fontWeight: "700", marginTop: 8 }}>+ Agregar pago programado</Link>
          </Tarjeta>

          <Tarjeta>
            <Subtitulo>{compartido ? "Nuestras metas" : "Metas"}</Subtitulo>
            {vista.ms.length ? vista.ms.map((m) => {
              const p = progresoMeta(m.monto_objetivo, m.acumulado, hoy, m.fecha_limite);
              return (
                <Pressable key={m.id} onPress={() => router.push("/metas")} style={{ marginBottom: 10, gap: 4 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontWeight: "600" }}>{m.nombre}{!compartido && m.household_id ? <Text style={e.nota}> · compartida</Text> : null}</Text>
                    <Text style={e.nota}>{String(p.porcentaje).replace(".", ",")} %</Text>
                  </View>
                  <Progreso pct={p.porcentaje} />
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={[e.nota, { flex: 1 }]}>
                      <Cifra c={m.acumulado} estilo={e.nota} /> de <Cifra c={m.monto_objetivo} estilo={e.nota} />
                      {p.aporteMensual ? <> · ahorrar <Cifra c={p.aporteMensual} estilo={e.nota} />/mes</> : null}
                    </Text>
                    <Pressable onPress={() => router.push({ pathname: "/metas", params: { abrir: m.id } })} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Aportar a ${m.nombre}`}>
                      <Text style={{ color: C.violeta, fontWeight: "700" }}>+ Aportar</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            }) : <Vacio>Aún no hay metas.</Vacio>}
            <NuevaMeta alCrear={(t) => setAvisoMeta(t)} />
            {avisoMeta && <Aviso tipo="ok">{avisoMeta}</Aviso>}
            {compartido && <Link href="/independencia" style={{ color: C.marino, fontWeight: "700" }}>Ver plan de independencia →</Link>}
          </Tarjeta>
        </>
      )}
    </Pantalla>
  );
}

