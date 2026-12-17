// Configuración: perfil, espacio compartido, invitación, reparto y categorías.
// Mismas reglas que la web (servicios del núcleo). Necesita conexión.
import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useState } from "react";
import { Share, Switch, Text, View } from "react-native";
import { servicios } from "../compartido";
import { useFormulario } from "../lib/datos";
import { useCtx, useSesion } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { useAccion } from "../ui/accion";
import { Aviso, Boton, Campo, Fichas, Pantalla, Subtitulo, Tarjeta, e } from "../ui/base";
import { AvisosBanco, DestinosAviso } from "../ui/avisos";
import { BarraConexion } from "../ui/conexion";
import { C } from "../ui/tema";

const SITIO = process.env.EXPO_PUBLIC_SITIO_URL ?? "https://app-financiera-flame.vercel.app";

/** Acepta el enlace completo (…/invitacion/TOKEN) o solo el código. */
const tokenDe = (t: string) => t.trim().split("/invitacion/").pop()!.split(/[?#]/)[0].trim();

export default function Configuracion() {
  const ctx = useCtx();
  const { espacio } = useSesion();
  const { data: f } = useFormulario(espacio);
  const { ejecutar, aviso, enviando } = useAccion();
  const [nombre, setNombre] = useState(ctx.nombre);
  const [hogar, setHogar] = useState("");
  const [correo, setCorreo] = useState("");
  const [enlace, setEnlace] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const [pct, setPct] = useState(String(ctx.miembros[0]?.porcentaje_aporte ?? 50));
  const [cat, setCat] = useState({ nombre: "", tipo: "gasto" as "gasto" | "ingreso", esencial: false });

  return (
    <Pantalla sinBordeSuperior>
      <Stack.Screen options={{ title: "Configuración" }} />
      <BarraConexion />
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}

      <Tarjeta estilo={{ gap: 8 }}>
        <Subtitulo>Mi perfil</Subtitulo>
        <Text style={e.suave}>{ctx.email} · Moneda COP · Fechas dd/mm/aaaa · Hora de Bogotá</Text>
        <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} maxLength={60} />
        <Boton texto="Guardar" tipo="secundario" cargando={enviando} onPress={() => ejecutar(() => servicios.guardarPerfil(supabase, ctx, nombre), "Perfil guardado.")} />
      </Tarjeta>

      <Tarjeta estilo={{ gap: 8 }}>
        <Subtitulo>Espacio compartido</Subtitulo>
        {!ctx.hogar ? (
          <>
            <Text style={e.suave}>Créalo y luego invita a tu pareja. Lo personal de cada uno seguirá siendo privado.</Text>
            <Campo etiqueta="Nombre" value={hogar} onChangeText={setHogar} placeholder="Nuestro hogar" maxLength={80} />
            <Boton texto="Crear" cargando={enviando} onPress={() => ejecutar(() => servicios.crearHogar(supabase, hogar), "Espacio compartido creado.")} />
            <Text style={[e.etiqueta, { marginTop: 8 }]}>¿Te invitaron? Pega el enlace o el código</Text>
            <Campo value={codigo} onChangeText={setCodigo} autoCapitalize="none" autoCorrect={false} placeholder="https://…/invitacion/…" />
            <Boton texto="Unirme" tipo="secundario" cargando={enviando} onPress={() =>
              ejecutar(() => servicios.aceptarInvitacion(supabase, tokenDe(codigo)), "Te uniste al espacio compartido.")} />
          </>
        ) : (
          <>
            <Text style={{ color: C.tinta }}><Text style={{ fontWeight: "700" }}>{ctx.hogar.nombre}</Text> · {ctx.miembros.map((m) => m.nombre).join(" y ")}</Text>
            {ctx.miembros.length < 2 && (
              <>
                <Campo etiqueta="Invitar por correo" value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" placeholder="correo@ejemplo.com" />
                <Boton texto="Crear enlace" cargando={enviando} onPress={async () => {
                  let token: string | undefined;
                  const ok = await ejecutar(async () => { const r = await servicios.crearInvitacion(supabase, correo); token = r.token; return r; },
                    "Envíale este enlace: sirve una sola vez, solo para ese correo y vence en 72 horas.");
                  if (ok && token) setEnlace(`${SITIO}/invitacion/${token}`);
                }} />
                {enlace && (
                  <View style={{ gap: 6 }}>
                    <Text selectable style={{ backgroundColor: C.fondo, padding: 8, borderRadius: 8, fontSize: 12, color: C.tinta }}>{enlace}</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1 }}><Boton texto="Copiar" tipo="secundario" onPress={() => Clipboard.setStringAsync(enlace)} /></View>
                      <View style={{ flex: 1 }}><Boton texto="Compartir" tipo="secundario" onPress={() => Share.share({ message: enlace })} /></View>
                    </View>
                  </View>
                )}
              </>
            )}
            {ctx.miembros.length === 2 && (
              <>
                <Campo etiqueta={`Reparto de gastos compartidos: % de ${ctx.miembros[0].nombre}`} value={pct} onChangeText={setPct} keyboardType="decimal-pad"
                  ayuda={`${ctx.miembros[1].nombre} asume el resto. Ej.: si uno gana el 60 % del total, puede asumir el 60 % de los gastos. Se puede cambiar en cada gasto.`} />
                <Boton texto="Guardar reparto" tipo="secundario" cargando={enviando} onPress={() =>
                  ejecutar(() => servicios.guardarReparto(supabase, ctx, Number(pct.replace(",", "."))), "Reparto guardado.")} />
              </>
            )}
          </>
        )}
      </Tarjeta>

      <Tarjeta estilo={{ gap: 8 }}>
        <Subtitulo>Categorías ({espacio === "compartido" ? "compartidas" : "personales"})</Subtitulo>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {(f?.cats ?? []).map((c) => (
            <Text key={c.id} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, overflow: "hidden", fontSize: 12,
              backgroundColor: c.tipo === "ingreso" ? C.ahorroClaro : C.fondo, color: c.tipo === "ingreso" ? C.ahorro : C.tinta }}>
              {c.nombre}{c.esencial ? " · esencial" : ""}
            </Text>
          ))}
        </View>
        <Campo etiqueta="Nueva categoría" value={cat.nombre} onChangeText={(t) => setCat((x) => ({ ...x, nombre: t }))} maxLength={60} />
        <Fichas valor={cat.tipo} onCambio={(t) => setCat((x) => ({ ...x, tipo: t }))} opciones={[{ v: "gasto", t: "Gasto" }, { v: "ingreso", t: "Ingreso" }]} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Switch value={cat.esencial} onValueChange={(v) => setCat((x) => ({ ...x, esencial: v }))} /><Text style={{ color: C.tinta }}>Esencial</Text>
        </View>
        <Boton texto="Agregar" tipo="secundario" cargando={enviando} onPress={async () => {
          if (await ejecutar(() => servicios.crearCategoria(supabase, ctx, { ...cat, espacio }), "Categoría creada.")) setCat({ nombre: "", tipo: "gasto", esencial: false });
        }} />
      </Tarjeta>
      <AvisosBanco />
      <DestinosAviso />
    </Pantalla>
  );
}
