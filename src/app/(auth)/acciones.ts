"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServidor } from "@/lib/supabase/server";

const destinoSeguro = (s: FormDataEntryValue | null) => {
  const v = typeof s === "string" ? s : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/";
};

export async function iniciarSesion(form: FormData) {
  const sb = await supabaseServidor();
  const siguiente = destinoSeguro(form.get("siguiente"));
  const { error } = await sb.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
  });
  if (error) redirect(`/login?error=${encodeURIComponent("Correo o contraseña incorrectos")}&siguiente=${encodeURIComponent(siguiente)}`);
  redirect(siguiente);
}

const Registro = z.object({
  nombre: z.string().trim().min(1, "Escribe tu nombre").max(60),
  email: z.email("Correo inválido"),
  password: z
    .string()
    .min(10, "La contraseña debe tener al menos 10 caracteres")
    .regex(/[A-Za-z]/, "La contraseña debe tener letras")
    .regex(/\d/, "La contraseña debe tener números"),
});

export async function registrarse(form: FormData) {
  const siguiente = destinoSeguro(form.get("siguiente"));
  const r = Registro.safeParse(Object.fromEntries(form));
  if (!r.success) redirect(`/registro?error=${encodeURIComponent(r.error.issues[0].message)}&siguiente=${encodeURIComponent(siguiente)}`);
  const sb = await supabaseServidor();
  const { data, error } = await sb.auth.signUp({
    email: r.data.email,
    password: r.data.password,
    options: {
      data: { nombre: r.data.nombre },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITIO_URL}${siguiente}`,
    },
  });
  if (error) redirect(`/registro?error=${encodeURIComponent(error.message)}&siguiente=${encodeURIComponent(siguiente)}`);
  if (!data.session) redirect(`/login?aviso=${encodeURIComponent("Revisa tu correo para confirmar la cuenta y luego inicia sesión.")}&siguiente=${encodeURIComponent(siguiente)}`);
  redirect(siguiente);
}

export async function cerrarSesion() {
  const sb = await supabaseServidor();
  await sb.auth.signOut({ scope: "global" });
  redirect("/login");
}
