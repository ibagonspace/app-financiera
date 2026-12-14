"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

export async function cambiarEspacio(form: FormData) {
  const valor = form.get("espacio") === "compartido" ? "compartido" : "personal";
  (await cookies()).set("espacio", valor, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}
