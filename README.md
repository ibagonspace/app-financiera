# Independencia Financiera

App web para que dos personas manejen sus finanzas personales por separado, su dinero compartido y su plan para independizarse juntas.

- **Mi dinero**: cuentas, ingresos, gastos, flujo de caja y metas personales (privado).
- **Dinero compartido**: gastos comunes con reparto entre los dos, aportes de cada uno y fondo común.
- **Nuestras metas e Independencia**: metas con aportes distintos por persona y simulador con escenarios e indicador de preparación.

Arquitectura: Next.js 16 + TypeScript, Supabase (PostgreSQL, Auth, Row Level Security). Montos en centavos enteros (`BIGINT`). La privacidad la aplica la base de datos (ver `supabase/migrations`).

## Correr en local

Requisitos: Node 22+, Docker.

```bash
npm install
npx supabase start          # levanta Postgres + Auth en Docker y aplica las migraciones
cp .env.example .env.local  # pega el ANON_KEY que muestra `npx supabase status`
npm run dev                 # http://localhost:3000
```

## Pruebas

```bash
npm test          # cálculos financieros (sin base de datos)
# privacidad y saldos contra la base local:
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... npm run test:db
npm run test:e2e  # flujo completo en navegador (con la app corriendo)
```

## Publicar (Supabase + Vercel, planes gratuitos)

1. Crear un proyecto en [supabase.com](https://supabase.com) (región São Paulo, la más cercana a Colombia).
2. Aplicar las migraciones: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
3. En Supabase → Authentication → URL Configuration, poner la URL de Vercel como *Site URL*.
4. En [vercel.com](https://vercel.com), importar este repositorio y definir `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_PUBLIC_SITIO_URL`.

## Decisiones

- `cacheComponents` desactivado: toda la app depende de la sesión y se renderiza por petición.
- Un gasto compartido y su reparto se guardan juntos con la función `guardar_movimiento`; la base rechaza repartos que no sumen el monto.
- Solo el dueño de una cuenta personal puede mover dinero de ella, incluso hacia lo compartido.
- Aportar a una meta es un traspaso: no cuenta como ingreso ni gasto.
- Presupuestos, deudas, informes y alertas llegan en la fase 3.
