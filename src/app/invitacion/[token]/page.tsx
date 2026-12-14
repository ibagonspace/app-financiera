import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { supabaseServidor } from "@/lib/supabase/server";

async function aceptar(form: FormData) {
  "use server";
  const token = String(form.get("token") ?? "");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("aceptar_invitacion", { p_token: token });
  if (error) redirect(`/invitacion/${token}?error=${encodeURIComponent(error.message)}`);
  (await cookies()).set("espacio", "compartido", { path: "/", sameSite: "lax", httpOnly: true });
  redirect("/");
}

export default async function Invitacion({ params, searchParams }: PageProps<"/invitacion/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data } = await sb.auth.getUser();
  const aqui = `/invitacion/${token}`;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="tarjeta w-full max-w-sm space-y-4 text-center">
        <h1 className="text-xl font-semibold">Te invitaron a un espacio compartido</h1>
        <p className="text-sm text-suave">
          Al unirte, ambos verán y administrarán el dinero compartido y las metas conjuntas. Tus movimientos personales siguen siendo privados.
        </p>
        {sp.error && <p className="rounded-lg bg-gasto-claro p-3 text-sm text-gasto">{String(sp.error)}</p>}
        {data.user ? (
          <form action={aceptar}>
            <input type="hidden" name="token" value={token} />
            <p className="mb-3 text-sm">Entraste como <b>{data.user.email}</b></p>
            <button className="boton w-full">Unirme</button>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <Link className="boton" href={`/registro?siguiente=${encodeURIComponent(aqui)}`}>Crear mi cuenta</Link>
            <Link className="boton-sec" href={`/login?siguiente=${encodeURIComponent(aqui)}`}>Ya tengo cuenta</Link>
          </div>
        )}
      </div>
    </main>
  );
}
