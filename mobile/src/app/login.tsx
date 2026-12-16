import { Link } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { configurado, supabase } from "../lib/supabase";
import { Aviso, Boton, Campo } from "../ui/base";
import { FondoPatron, MarcaB, Palabra } from "../ui/marca";
import { C } from "../ui/tema";

export default function Login() {
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entrar = async () => {
    setEnviando(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave });
    setEnviando(false);
    if (error) setError(/fetch|network/i.test(error.message) ? "Sin conexión: la primera vez necesitas internet para entrar." : "Correo o contraseña incorrectos");
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FondoPatron>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, gap: 22 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 10 }}>
            <MarcaB tam={96} />
            <Palabra tam={44} />
          </View>
          <View style={{ backgroundColor: C.blanco, borderRadius: 26, padding: 18, gap: 12 }}>
            {!configurado && <Aviso>Falta configurar la conexión con Supabase (EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_KEY).</Aviso>}
            {error && <Aviso>{error}</Aviso>}
            <Campo etiqueta="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="username" />
            <Campo etiqueta="Contraseña" value={clave} onChangeText={setClave} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={entrar} />
            <Boton texto="Entrar" onPress={entrar} cargando={enviando} deshabilitado={!email || !clave} />
            <Link href="/registro" style={{ textAlign: "center", color: C.violeta, fontWeight: "700", padding: 6 }}>¿No tienes cuenta? Créala</Link>
          </View>
          <Text style={{ color: C.blanco, textAlign: "center", opacity: 0.85 }}>Las mismas cuentas que en la web</Text>
        </ScrollView>
      </FondoPatron>
    </KeyboardAvoidingView>
  );
}
