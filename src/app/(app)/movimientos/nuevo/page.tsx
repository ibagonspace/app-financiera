import { FormMovimiento } from "@/components/FormMovimiento";
import { Titulo } from "@/components/ui";
import { datosFormulario } from "@/lib/formulario";

export default async function Nuevo() {
  const d = await datosFormulario();
  return (
    <div className="mx-auto max-w-xl">
      <Titulo>{d.espacio === "compartido" ? "Registrar en lo compartido" : "Registrar en mi dinero"}</Titulo>
      <FormMovimiento {...d} />
    </div>
  );
}
