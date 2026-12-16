// Escrituras que necesitan conexión (las que no van por la cola).
import { useQueryClient } from "@tanstack/react-query";
import { onlineManager } from "@tanstack/react-query";
import { useState } from "react";
import type { servicios } from "../compartido";

export function useAccion() {
  const qc = useQueryClient();
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const ejecutar = async (f: () => Promise<servicios.Resultado>, ok: string) => {
    if (!onlineManager.isOnline()) {
      setAviso({ ok: false, t: "Esto necesita conexión. Sin internet puedes registrar movimientos, aportes y metas." });
      return false;
    }
    setEnviando(true);
    try {
      const r = await f();
      if (r.error) { setAviso({ ok: false, t: r.error }); return false; }
      setAviso({ ok: true, t: ok });
      await qc.invalidateQueries();
      return true;
    } finally {
      setEnviando(false);
    }
  };
  return { ejecutar, aviso, setAviso, enviando };
}
