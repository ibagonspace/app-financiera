import { VistaDinero } from "@/components/VistaDinero";

export default async function Compartido({ searchParams }: PageProps<"/compartido">) {
  return <VistaDinero espacio="compartido" sp={await searchParams} />;
}
