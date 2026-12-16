// Registro automático desde los avisos del banco (SMS o correo) con la app
// Atajos del iPhone. Aquí se genera la clave personal de cada cuenta; el
// atajo la envía junto con el texto del aviso (función registrar_desde_aviso).
import * as Clipboard from "expo-clipboard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { onlineManager } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { cuentas } from "../compartido";
import { useCtx } from "../lib/sesion";
import { supabase } from "../lib/supabase";
import { Aviso, Boton, Fichas, Subtitulo, Tarjeta, e } from "./base";
import { C } from "./tema";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
// Clave pública (publicable) de Supabase: la misma que ya va dentro de la app.
const CLAVE_PUBLICA = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";

export function AvisosBanco() {
  const ctx = useCtx();
  const qc = useQueryClient();
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [clave, setClave] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const q = useQuery({
    queryKey: ["clavesAviso", ctx.userId],
    queryFn: async () => {
      const [ctas, { data, error }] = await Promise.all([
        cuentas(supabase, ctx, "personal"),
        supabase.from("claves_aviso").select("id, account_id, creada_en, usada_en").order("creada_en"),
      ]);
      if (error) throw error;
      return { ctas: ctas.filter((c) => !c.archivada && c.tipo !== "meta"), claves: data ?? [] };
    },
  });
  const nombre = (id: string) => q.data?.ctas.find((c) => c.account_id === id)?.nombre ?? "cuenta archivada";

  const generar = async () => {
    if (!cuenta) return setAviso({ ok: false, t: "Elige la cuenta a la que van los avisos." });
    if (!onlineManager.isOnline()) return setAviso({ ok: false, t: "Esto necesita conexión." });
    setEnviando(true);
    const { data, error } = await supabase.rpc("crear_clave_aviso", { p_cuenta: cuenta });
    setEnviando(false);
    if (error) return setAviso({ ok: false, t: error.message });
    setClave(data as string);
    setAviso({ ok: true, t: "Clave creada. Cópiala ahora: por seguridad no se vuelve a mostrar." });
    qc.invalidateQueries({ queryKey: ["clavesAviso"] });
  };
  const borrar = async (id: string) => {
    const { error } = await supabase.from("claves_aviso").delete().eq("id", id);
    setAviso(error ? { ok: false, t: error.message } : { ok: true, t: "Clave borrada: el atajo que la usaba deja de funcionar." });
    qc.invalidateQueries({ queryKey: ["clavesAviso"] });
  };

  return (
    <Tarjeta estilo={{ gap: 10 }}>
      <Subtitulo>Registro automático (avisos del banco)</Subtitulo>
      <Text style={e.nota}>
        Genera una clave para la cuenta del banco que te avisa por SMS o correo. El atajo del iPhone usa esa clave para
        guardar cada compra como gasto de esa cuenta, sin que escribas nada.
      </Text>
      <Fichas etiqueta="¿A qué cuenta van los avisos?" valor={cuenta} onCambio={setCuenta}
        opciones={(q.data?.ctas ?? []).map((c) => ({ v: c.account_id, t: c.nombre }))} />
      <Boton texto="Generar clave" onPress={generar} cargando={enviando} />
      {clave && (
        <View style={{ gap: 8, backgroundColor: C.fondo, borderRadius: 12, padding: 10 }}>
          <Text selectable style={{ fontFamily: "Courier", fontSize: 13, color: C.tinta }}>{clave}</Text>
          <Boton texto="Copiar clave" tipo="secundario" onPress={() => Clipboard.setStringAsync(clave)} />
          <Text style={e.nota}>Dirección para el atajo (también puedes copiarla):</Text>
          <Text selectable style={{ fontFamily: "Courier", fontSize: 12, color: C.tinta }}>{SUPABASE_URL}/rest/v1/rpc/registrar_desde_aviso</Text>
          <Boton texto="Copiar dirección" tipo="secundario" onPress={() => Clipboard.setStringAsync(`${SUPABASE_URL}/rest/v1/rpc/registrar_desde_aviso`)} />
          <Text style={e.nota}>Encabezado "apikey" del atajo (clave pública de Buckme, no es secreta):</Text>
          <Boton texto="Copiar apikey" tipo="secundario" onPress={() => Clipboard.setStringAsync(CLAVE_PUBLICA)} />
        </View>
      )}
      {aviso && <Aviso tipo={aviso.ok ? "ok" : "error"}>{aviso.t}</Aviso>}
      {(q.data?.claves ?? []).length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={e.etiqueta}>Claves activas</Text>
          {q.data!.claves.map((k) => (
            <View key={k.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: C.tinta, flex: 1 }}>
                {nombre(k.account_id)} <Text style={e.nota}>· {k.usada_en ? "usada" : "sin usar aún"}</Text>
              </Text>
              <Boton texto="Borrar" tipo="texto" onPress={() => borrar(k.id)} />
            </View>
          ))}
        </View>
      )}
    </Tarjeta>
  );
}
