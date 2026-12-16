// Cambios guardados en el teléfono que aún no están en la nube.
import { router } from "expo-router";
import { volver } from "../lib/navegacion";
import { Text, View } from "react-native";
import { fechaCorta, formatear } from "../compartido";
import { descartar, reintentar, type EnCola } from "../lib/cola";
import { useSesion } from "../lib/sesion";
import { Aviso, Boton, Pantalla, Tarjeta, Vacio, e } from "../ui/base";
import { C } from "../ui/tema";

function describir(i: EnCola) {
  const op = i.op;
  switch (op.tipo) {
    case "movimiento": return `${op.edicion ? "Edición" : op.datos.tipo === "ingreso" ? "Ingreso" : op.datos.tipo === "gasto" ? "Gasto" : "Traspaso"}: ${op.datos.descripcion} · ${formatear(op.datos.monto)} · ${fechaCorta(op.datos.fecha)}`;
    case "borrar": return "Borrar un movimiento";
    case "aporte": return `${op.datos.retiro ? "Retiro de" : "Aporte a"} ${op.vista.nombre} · ${formatear(op.datos.monto)}`;
    case "meta": return `Nueva meta: ${op.datos.nombre}`;
  }
}

export default function Pendientes() {
  const { cola, enLinea, sincronizar, ultimaSincronizacion } = useSesion();
  return (
    <Pantalla sinBordeSuperior>
      <Text style={e.suave}>
        {enLinea ? "Con conexión: los cambios se suben solos." : "Sin conexión: los cambios se subirán solos cuando vuelva la señal."}
        {ultimaSincronizacion ? ` Última sincronización: ${new Date(ultimaSincronizacion).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}` : ""}
      </Text>
      {cola.length === 0 && <Vacio>No hay nada pendiente: todo está en la nube.</Vacio>}
      {cola.map((i) => (
        <Tarjeta key={i.clave} estilo={{ gap: 8 }}>
          <Text style={{ fontWeight: "600" }}>{describir(i)}</Text>
          <Text style={e.nota}>Hecho el {new Date(i.creado).toLocaleString("es-CO")}</Text>
          {i.error ? (
            <>
              <Aviso tipo={i.conflicto ? "alerta" : "error"}>
                {i.conflicto ? "Tu pareja cambió o borró este movimiento mientras tanto. Puedes dejar la versión de la nube o aplicar tu cambio encima." : i.error}
              </Aviso>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Boton texto={i.conflicto ? "Dejar la de la nube" : "Descartar"} tipo="peligro" onPress={() => descartar(i.clave)} /></View>
                {i.conflicto && i.op.tipo === "movimiento" ? (
                  <View style={{ flex: 1 }}><Boton texto="Aplicar el mío" tipo="secundario" onPress={() => reintentar(i.clave, { base: undefined })} /></View>
                ) : (
                  <View style={{ flex: 1 }}><Boton texto="Reintentar" tipo="secundario" onPress={() => reintentar(i.clave)} /></View>
                )}
              </View>
            </>
          ) : <Text style={{ color: C.alerta, fontSize: 13 }}>Pendiente de subir</Text>}
        </Tarjeta>
      ))}
      {enLinea && cola.some((c) => !c.error) && <Boton texto="Subir ahora" onPress={sincronizar} />}
      <Boton texto="Cerrar" tipo="texto" onPress={() => router.back()} />
    </Pantalla>
  );
}
