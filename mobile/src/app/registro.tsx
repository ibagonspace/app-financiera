import { useState } from "react";
import { supabase } from "../lib/supabase";
import { Aviso, Boton, Campo, Pantalla } from "../ui/base";

const SITIO = process.env.EXPO_PUBLIC_SITIO_URL ?? "https://app-financiera-flame.vercel.app";

// Mismas reglas de contraseña que la web (src/app/(auth)/acciones.ts).
function validar(nombre: string, email: string, clave: string) {
  if (!nombre.trim()) return "Escribe tu nombre";
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Correo inválido";
  if (clave.length < 10) return "La contraseña debe tener al menos 10 caracteres";
  if (!/[A-Za-z]/.test(clave)) return "La contraseña debe tener letras";
  if (!/\d/.test(clave)) return "La contraseña debe tener números";
  return null;
}

export default function Registro() {
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const crear = async () => {
    const e = validar(nombre, email, clave);
    if (e) return setMsg({ ok: false, t: e });
    setEnviando(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password: clave,
      options: { data: { nombre: nombre.trim() }, emailRedirectTo: SITIO },
    });
    setEnviando(false);
    if (error) return setMsg({ ok: false, t: error.message });
    if (!data.session) setMsg({ ok: true, t: "Revisa tu correo para confirmar la cuenta y luego inicia sesión." });
  };

  return (
    <Pantalla sinBordeSuperior>
      {msg && <Aviso tipo={msg.ok ? "ok" : "error"}>{msg.t}</Aviso>}
      <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} autoComplete="name" />
      <Campo etiqueta="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Campo etiqueta="Contraseña" value={clave} onChangeText={setClave} secureTextEntry ayuda="Mínimo 10 caracteres, con letras y números" textContentType="newPassword" />
      <Boton texto="Crear cuenta" onPress={crear} cargando={enviando} />
    </Pantalla>
  );
}
