import { VistaDinero } from "@/components/VistaDinero";

export default async function MiDinero({ searchParams }: PageProps<"/mi-dinero">) {
  return <VistaDinero espacio="personal" sp={await searchParams} />;
}
