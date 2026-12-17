// Pestaña central: abre el registro rápido (ver _layout).
import { Redirect } from "expo-router";
export default function Nuevo() {
  return <Redirect href="/registrar" />;
}
