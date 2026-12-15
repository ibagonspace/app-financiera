# Auditoría de la arquitectura web — Independencia Financiera

Fecha: 15-12-2026 · Rama de trabajo: `claude/project-thread-9iogic` · Base auditada: `main` @ `ecbe9c2`

Este documento describe la versión web **tal como existe hoy** (no como se supuso en el pedido) y señala qué piezas reutiliza la app iOS.

## 1. Ubicación

| Copia | Dónde |
|---|---|
| Código fuente | GitHub `ibagonspace/app-financiera` (privado), rama `main` |
| Copia local | PC de Samuel: `C:\Users\samue\OneDrive\Escritorio\app financiera` |
| Producción | https://app-financiera-flame.vercel.app (Vercel Hobby, región `gru1` São Paulo) |
| Base de datos | Supabase, proyecto `qwvodtoevkvkcyjvraiw`, región São Paulo, plan gratis |

Despliegue: Vercel publica solo al hacer merge/push a `main`. Las migraciones SQL se aplican a mano en el editor SQL de Supabase, **antes** del push que las necesita.

## 2. Tecnologías

| Capa | Tecnología real |
|---|---|
| Framework | Next.js 16.5 (App Router, Server Components, Server Actions, `proxy.ts`), React 19.3 |
| Lenguaje | TypeScript estricto |
| Estilos | Tailwind CSS 4 (clases propias: `tarjeta`, `campo`, `boton`…) |
| Gráficos | Recharts 3 (cargado diferido) |
| Validación | Zod 4 (en las Server Actions) |
| Backend | No hay API propia: las Server Actions hablan con Supabase con la sesión del usuario |
| Base de datos | PostgreSQL (Supabase) con RLS, vistas `security_invoker`, funciones `plpgsql` |
| Autenticación | Supabase Auth (correo + contraseña, confirmación por correo), sesión en cookies vía `@supabase/ssr` |
| Pruebas | Vitest (cálculos y base de datos contra Supabase local), Playwright (e2e en `tests/e2e`) |
| Hosting | Vercel Hobby (funciones en `gru1`) |

**No se usa**: Supabase Storage (no hay archivos ni adjuntos), Realtime, Edge Functions, cron, integraciones bancarias, analítica externa ni servicios de BI externos.

## 3. Estructura de directorios

```
src/
  app/
    (auth)/            login, registro y sus acciones (signIn, signUp, signOut)
    (app)/             páginas con sesión
      page.tsx         Inicio (dashboard)
      mi-dinero/       VistaDinero personal
      compartido/      VistaDinero compartida
      movimientos/     lista con filtros, nuevo, [id] (editar/borrar)
      metas/           metas, aportes, retiros, archivar
      independencia/   simulador (componente cliente Simulador)
      deudas/          deudas y tarjetas de crédito
      configuracion/   perfil, hogar, invitación, reparto, categorías
      mas/             menú del celular
      acciones-*.ts    Server Actions (escrituras)
    invitacion/[token] aceptar invitación de la pareja
  components/          UI web (FormMovimiento, Simulador, VistaDinero, Graficos, Navegacion, ui)
  lib/
    finanzas/          LÓGICA FINANCIERA PURA (sin React, sin Next, sin red)
    datos.ts           contexto de sesión (usuario, hogar, miembros, espacio activo) + fechas
    consultas.ts       lecturas a Supabase (cuentas, movimientos, metas, deudas…)
    formulario.ts      datos para el formulario de movimientos
    supabase/server.ts cliente Supabase por petición (cookies)
  proxy.ts             refresco de sesión y redirección a /login
supabase/migrations/   5 migraciones (esquema, plan, deudas, tarjetas, rendimiento)
tests/                 calculos/ (vitest), db/ (vitest + Supabase local), e2e/ (Playwright)
```

## 4. Frontend

- Server Components leen datos con la sesión de la persona y renderizan HTML; los únicos componentes cliente son `FormMovimiento`, `Simulador`, `Graficos`, `Navegacion` y `EnvioFormularios`.
- Escrituras por Server Actions (`"use server"`) que validan con Zod, llaman a Supabase y hacen `redirect` + `revalidatePath`.
- El **espacio activo** (personal / compartido) se guarda en una cookie `espacio`.
- Diseño adaptable: barra lateral en escritorio, barra inferior con botón "+" en el celular.

## 5. Backend y servicios

No existe un backend separado. La lógica de negocio está repartida en tres lugares:

1. **Base de datos (la fuente de verdad)**: triggers de validación, RLS, vistas de saldos y funciones RPC (ver §6). Toda regla crítica (privacidad, repartos que suman el monto, saldos, tarjetas) vive aquí, así que **cualquier cliente que use la sesión del usuario obtiene exactamente las mismas reglas**.
2. **`src/lib/finanzas` (TypeScript puro)**: dinero en centavos, flujo de caja, metas, recurrentes, deudas, simulador de independencia. Sin dependencias de Next ni de red → **reutilizable tal cual en iOS**.
3. **Server Actions y páginas**: armado de los datos que se envían a las RPC (p. ej. crear meta = cuenta tipo meta + meta + reparto), y cálculo de indicadores del inicio. Esta parte está atada a Next (`redirect`, `cookies`, `server-only`) y **hay que extraerla a un núcleo común** para no duplicarla.

## 6. Base de datos

### Tablas
| Tabla | Uso |
|---|---|
| `profiles` | nombre de cada usuario (se crea con trigger `al_crear_usuario`) |
| `households`, `household_members` (máx. 2), `invitations` | hogar compartido, % de aporte de cada miembro, invitaciones con hash |
| `accounts` | cuentas: efectivo, banco, ahorro, tarjeta, meta, otra. Personal (`owner_user_id`) o compartida (`household_id`) |
| `categories` | categorías por ámbito (sembradas con `sembrar_categorias`) |
| `transactions` | ingresos, gastos y traspasos; `pagado_por`, `naturaleza`, recurrente de origen |
| `transaction_splits` | reparto de cada gasto compartido entre los dos |
| `recurring_rules` | reglas recurrentes y pagos programados |
| `goals`, `goal_members` | metas y % de aporte por persona |
| `independence_plans`, `plan_items` | plan de independencia (supuestos JSON + ítems) |
| `debts`, `debt_payments` | deudas, tarjetas (con `account_id` y `cupo`) y pagos capital/interés |
| `sharing_grants` | información personal que cada uno decide compartir (aún sin UI) |
| `audit_log` | historial de cambios (trigger `registrar_cambio`) |

### Vistas (con permisos de quien consulta)
`v_movimientos_cuenta`, `v_saldos_cuenta`, `v_metas` (acumulado = saldo de su cuenta), `v_aportes_meta`, `v_deudas` (capital/intereses pagados, saldo pendiente, cupo disponible).

### Funciones (RPC)
`crear_hogar`, `crear_invitacion`, `aceptar_invitacion`, `guardar_movimiento` (movimiento + reparto atómico), `generar_recurrentes` (idempotente), `guardar_plan`, `registrar_pago_deuda`, `crear_tarjeta`, `pagar_tarjeta`, `cargar_interes_tarjeta`, `es_miembro`, `mi_hogar`, `fecha_ocurrencia`, `sembrar_categorias`.

### Triggers de integridad
`validar_movimiento` (cuentas del mismo ámbito, traspasos válidos), `proteger_cuentas_personales` (solo el dueño mueve plata de su cuenta), `verificar_reparto` (el reparto suma el monto), `ambito_inmutable` (no se cambia lo personal a compartido), `limitar_miembros`, `validar_deuda`, auditoría en todas las tablas de negocio.

## 7. Autenticación, seguridad y permisos

- Supabase Auth con correo y contraseña (mín. 10 caracteres, letras y números), confirmación por correo.
- Web: sesión en cookies, refrescada en `proxy.ts` con `getClaims()`.
- **RLS en todas las tablas**: lo personal solo lo ve su dueño; lo compartido lo ven los miembros del hogar; el nombre de la pareja es visible. Los traspasos de una cuenta personal a lo compartido solo los puede hacer el dueño de esa cuenta.
- Clave pública (publishable/anon) en el cliente; **no se usa la service role en la app**. Esto permite que la app iOS use la misma clave pública sin abrir ningún permiso nuevo.

## 8. Integraciones y almacenamiento en la nube

| Recurso | Estado |
|---|---|
| Supabase Postgres + Auth | En uso |
| Supabase Storage | No se usa (no hay archivos) |
| Correo | SMTP integrado de Supabase (confirmación de cuenta) |
| Vercel | Hosting de la web |
| Otras integraciones | Ninguna |

## 9. Recolección y procesamiento de datos

- Entrada manual (formularios) → Server Action → RPC/tabla → triggers validan y auditan.
- Recurrentes: `generar_recurrentes(hoy)` se llama al abrir Inicio, Mi dinero y Movimientos; crea los movimientos que tocan sin duplicar (índice único por regla y fecha).
- Saldos y progreso de metas/deudas se calculan **en vistas SQL**, no se guardan.

## 10. Dashboards, indicadores y BI

No hay herramienta BI externa: los indicadores se calculan en el servidor al pedir cada página.

| Indicador | Dónde se calcula |
|---|---|
| Saldo disponible, ahorros, deudas pendientes, cuotas | `(app)/page.tsx` sumando `v_saldos_cuenta` y `v_deudas` |
| Ingresos, gastos, balance y tasa de ahorro del mes | `page.tsx` + `capacidadDeAhorro`, `tasaDeAhorro` |
| Serie de 6 meses y distribución por categoría | `page.tsx` (gráficos Recharts) |
| Próximos pagos (30 días) | `page.tsx` + `ocurrencias`, `proximoPago` |
| Aportes de cada persona en lo compartido | `page.tsx` + `transaction_splits` |
| Flujo de caja del mes y proyección 3 meses | `VistaDinero.tsx` + `flujoDeCaja`, `ocurrencias` |
| Progreso de metas y aporte mensual por persona | `v_metas` + `progresoMeta` |
| Proyección de deudas, estrategias avalancha/bola de nieve | `v_deudas` + `proyectarDeuda`, `planDePago` |
| Simulador de independencia e índice de preparación | `simularIndependencia` |

Para que iOS y web den **exactamente** los mismos números, estos cálculos se extraen del `page.tsx` a funciones puras compartidas (`src/lib/nucleo/indicadores.ts`).

## 11. Estado de funcionalidades

| Funcionalidad | Estado web |
|---|---|
| Registro, inicio de sesión, cierre global | Completa |
| Hogar compartido, invitación por enlace, % de aporte | Completa |
| Cuentas personales y compartidas | Completa |
| Movimientos (ingreso, gasto, traspaso), reparto, filtros, edición, borrado | Completa |
| Recurrentes y pagos programados | Completa |
| Mi dinero / Compartido: flujo de caja y proyección | Completa |
| Metas: crear, aportar, retirar, archivar, historial | Completa (sin edición de meta) |
| Plan de independencia con escenarios | Completo |
| Deudas y tarjetas de crédito | Completas |
| Categorías personalizadas | Completa (crear; sin editar/borrar) |
| Historial de cambios (`audit_log`) | Se registra; **sin pantalla** |
| Compartir información personal (`sharing_grants`) | Tabla lista; **sin pantalla** |
| Presupuestos y alertas | **Pendiente** (marcado "pronto") |
| Informes / inteligencia financiera | **Pendiente** (marcado "pronto") |
| Funcionamiento sin internet | **No existe** en web |

## 12. Qué se reutiliza en iOS

| Pieza | Reutilización |
|---|---|
| Proyecto Supabase, tablas, vistas, RPC, RLS, triggers, auditoría | **100 %**, misma base y mismos usuarios |
| Supabase Auth y usuarios existentes | **100 %** (misma clave pública; sesión guardada en el Llavero del iPhone) |
| `src/lib/finanzas` | **100 %**, importado tal cual |
| Consultas (`consultas.ts`, `datos.ts`) | Se extraen a `src/lib/nucleo` parametrizadas por cliente Supabase; la web las sigue usando |
| Server Actions (reglas de armado) | Se extraen a `src/lib/nucleo/servicios.ts`; la web las llama desde sus acciones, iOS directamente |
| Indicadores del inicio | Se extraen a `src/lib/nucleo/indicadores.ts` |
| Componentes visuales (Tailwind/HTML) | **No** se reutilizan: iOS tiene su propia UI nativa (React Native) |
| Vercel | No lo usa iOS (la app habla directo con Supabase; evita el problema de DNS de `*.vercel.app` con datos móviles) |

## 13. Riesgos detectados

- Crear una meta son 3 escrituras sueltas (cuenta, meta, reparto); si falla a mitad se intenta deshacer. Para iOS sin internet se propone una RPC atómica `crear_meta` (migración 6, aditiva).
- `guardar_movimiento` genera el id en el servidor: si un envío se repite tras un corte, podría duplicarse. La migración 6 permite que el cliente mande su propio id (idempotente). La web no cambia.
- `registrar_cambio` y los triggers dependen de `auth.uid()`: cualquier cliente debe usar la sesión del usuario, nunca la service role.
