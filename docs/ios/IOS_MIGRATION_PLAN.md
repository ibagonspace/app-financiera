# Plan de migración a iOS — Independencia Financiera

Base: [WEB_ARCHITECTURE_AUDIT.md](./WEB_ARCHITECTURE_AUDIT.md). Rama: `claude/project-thread-9iogic`. La web sigue funcionando igual durante todo el proceso: nada se publica en `main` sin el OK de Samuel.

## 1. Decisión de tecnología

**React Native + Expo (SDK 58) con TypeScript y Expo Router.**

Por qué, según la auditoría:
- La web es TypeScript y su lógica financiera (`src/lib/finanzas`) es TypeScript puro: con React Native se importa **el mismo archivo**, sin traducirlo a Swift. Un solo lugar para corregir un cálculo.
- Supabase tiene cliente oficial para React Native (`@supabase/supabase-js`), con la misma clave pública y las mismas RPC.
- Samuel no tiene Mac: Expo permite probar en el iPhone con **Expo Go** (gratis) y compilar en la nube con **EAS Build** cuando quiera la app instalada de forma permanente.
- Swift nativo obligaría a reescribir toda la lógica y no se podría compilar sin Mac.

La interfaz es **nativa** (componentes de React Native, navegación por pestañas y pilas, teclados numéricos, hojas modales, gestos), **no** un WebView de la web.

## 2. Organización del repositorio (monorepo ligero)

La web **no se mueve** (Vercel compila desde la raíz y así sigue). Se añade:

```
src/lib/finanzas/      (existe) cálculos puros — compartido web + iOS
src/lib/nucleo/        (nuevo)  compartido web + iOS, sin Next ni React:
  tipos.ts             filas de la base (FilaMovimiento, FilaCuenta, FilaMeta, FilaDeuda…)
  fechas.ts            hoyISO (Bogotá), rangoMes, fechaCorta, nombreMes…
  contexto.ts          usuario, hogar, miembros (a partir de un cliente Supabase)
  consultas.ts         lecturas parametrizadas por cliente Supabase
  servicios.ts         escrituras con sus reglas (antes dentro de las Server Actions)
  indicadores.ts       KPI del inicio, flujo de caja, próximos pagos, aportes
mobile/                (nuevo)  app Expo; importa ../src/lib/finanzas y ../src/lib/nucleo
docs/ios/              documentación de la migración
supabase/migrations/   + 20261216000006_sincronizacion.sql (aditiva, compatible con la web)
```

- La web sigue importando `@/lib/consultas` y `@/lib/datos`; esos archivos pasan a delegar en `nucleo` (mismo resultado, mismo código). Sus Server Actions conservan `redirect`/`revalidatePath` y llaman a `nucleo/servicios`.
- `mobile/` se excluye del `tsconfig` y del ESLint de la web, y de Vercel (`.vercelignore`), para que el build web no cambie.
- Metro (empaquetador de Expo) se configura con `watchFolders` para leer `src/lib`.

## 3. Conexión con la infraestructura existente

| Recurso | Cómo lo usa iOS |
|---|---|
| Supabase (mismo proyecto `qwvodtoevkvkcyjvraiw`) | Directo desde el teléfono con la clave pública, igual que el navegador. No pasa por Vercel (evita el fallo de DNS de `*.vercel.app` con datos móviles) |
| Usuarios | Los mismos: Samuel y Laura entran con su correo y contraseña de siempre |
| Sesión | Guardada en el teléfono (AsyncStorage) y renovada sola; cierre de sesión global igual que en la web |
| Permisos | Los aplica la base (RLS). iOS no recibe ningún permiso extra |
| Recurrentes | `generar_recurrentes` al abrir, igual que la web (idempotente: si web y iOS lo llaman a la vez no se duplica nada) |
| Indicadores | Mismas vistas SQL + mismas funciones de `nucleo/indicadores` → mismos números |

## 4. Modo sin internet (requisito añadido por Samuel)

Objetivo: abrir la app, ver los datos y registrar movimientos sin conexión; al volver la conexión todo se sube solo, sin duplicados y sin pisar cambios de la pareja.

### 4.1 Lectura sin conexión
- Cada consulta se guarda en una caché persistente en el teléfono (TanStack Query + persistencia en AsyncStorage).
- Sin red, la app muestra lo último descargado, con un aviso "Sin conexión · datos de las 8:42 a. m.".
- Los indicadores se recalculan en el teléfono con `nucleo/indicadores` sobre los datos guardados + los cambios pendientes, así el inicio refleja un gasto recién registrado aunque no haya red.

### 4.2 Escritura sin conexión: cola de cambios
- Toda escritura que se permite sin red se guarda primero en una **cola local persistente** (sobrevive a cerrar la app) y se muestra al instante marcada "pendiente de subir".
- Cada operación lleva un **id generado en el teléfono** (UUID). La base lo usa como id del registro: si un envío se repite tras un corte, la base reconoce el id y no crea un duplicado.
- Al detectar conexión (NetInfo) o al volver a la app, la cola se envía en orden, una a una. Si una operación falla por una regla de negocio (p. ej. cuenta archivada por la pareja), se saca de la cola y se muestra para corregirla; si falla por red, se reintenta luego.
- Después de subir la cola se vuelven a pedir los datos al servidor, que es la fuente de verdad (saldos y repartos los calcula siempre la base).

### 4.3 Conflictos entre los dos usuarios
| Caso | Regla |
|---|---|
| Ambos crean movimientos o metas sin red | Nunca chocan: cada uno tiene su id propio |
| Uno edita un movimiento que la pareja cambió mientras tanto | La edición lleva la fecha de la versión que se editó; si la base tiene una más nueva, **no se pisa**: la app avisa "Laura cambió este movimiento" y deja elegir conservar el de ella o volver a aplicar el propio |
| Uno borra algo que la pareja ya borró | Se da por hecho, sin error |
| Uno edita algo que la pareja borró | Se avisa y se descarta la edición |
| Saldos, repartos, progreso de metas y deudas | No se guardan en el teléfono como verdad: siempre se recalculan en la base, así que no hay conflicto posible |
| Recurrentes | Idempotentes por regla y fecha: no se duplican aunque ambos estén sin red |

### 4.4 Qué funciona sin red (primera versión)
- Ver todo lo ya descargado (inicio, movimientos, metas, deudas, plan).
- Registrar, editar y borrar ingresos, gastos y traspasos (personales y compartidos, con reparto).
- Aportar o retirar de una meta y crear metas.
- Simular el plan de independencia (el cálculo es local).

Requieren red (se indica en pantalla): primer inicio de sesión, crear hogar o invitación, crear/pagar deudas y tarjetas, guardar el plan. Se pueden pasar a la cola más adelante añadiendo ids de cliente a esas RPC.

### 4.5 Cambio en la base (migración 6, aditiva)
- `guardar_movimiento`: acepta opcionalmente `id` (alta idempotente) y `base_actualizado_en` (detección de conflicto en ediciones, con `select … for update` para que dos ediciones simultáneas no se pisen). Si no se envían —como hace la web— se comporta exactamente igual que hoy.
- **Cambio respecto al plan inicial:** no hizo falta una RPC `crear_meta`. `servicios.crearMeta` recibe los ids de la cuenta y de la meta generados en el teléfono y trata el error de duplicado (23505) como "ya estaba creada", así que reenviarla es seguro sin tocar la base.
- Reversible: el archivo incluye al final el SQL para volver a las versiones anteriores.

## 5. Adaptación de pantallas

| Web | iOS |
|---|---|
| Barra lateral / barra inferior | Pestañas nativas: Inicio · Movimientos · (+) Registrar · Metas · Más |
| Selector Mi dinero / Compartido (cookie) | Selector segmentado arriba en Inicio y Movimientos (guardado en el teléfono) |
| Formularios HTML | Formularios nativos: teclado numérico, selector de fecha nativo, hojas modales, chips para tipo/categoría |
| Tablas | Listas con secciones por fecha, deslizar para borrar |
| Filtros | Hoja de filtros (tipo, categoría, persona, búsqueda, rango de fechas) |
| Gráficos Recharts | Gráficos dibujados con `react-native-svg` (barras de 6 meses y distribución por categoría) |
| `<details>` para crear | Botones que abren hojas |
| Simulador | Mismo `simularIndependencia`, con secciones plegables y resultados arriba |

## 6. Fases

1. **Auditoría y plan** (este documento). ✔
2. **Núcleo compartido**: extraer consultas, servicios e indicadores a `src/lib/nucleo`; la web pasa a usarlos. Verificación: pruebas de cálculos, base de datos y e2e de la web sin cambios de comportamiento.
3. **App iOS base**: inicio de sesión, Inicio (KPI y gráficos), Registrar, Movimientos, Metas. Primera prueba en el iPhone de Samuel con Expo Go.
4. **Sin internet**: caché persistente, cola de cambios, migración 6, avisos de conflicto.
5. **Resto de pantallas**: Mi dinero/Compartido (flujo de caja), Deudas y tarjetas, Independencia, Configuración (perfil, hogar, invitación, reparto, categorías).
6. **Pruebas de integración web ↔ iOS** (los 10 escenarios) → `INTEGRATION_TESTS.md`.
7. **Compilación e instalación** → `IOS_BUILD_GUIDE.md`.

## 7. Publicación y costos

| Opción | Costo | Qué da |
|---|---|---|
| Expo Go (App Store) | Gratis | Abrir la app escaneando un QR; ideal para probar. Necesita que el proyecto esté publicado en Expo (cuenta gratis) o que el PC lo sirva en la misma red Wi-Fi |
| EAS Build + TestFlight | Apple Developer 99 USD/año (Expo: plan gratis con builds limitados) | App con ícono propio instalada en ambos iPhone, actualizaciones por TestFlight |
| App Store pública | Mismo 99 USD/año + revisión de Apple | No hace falta para dos personas |

Ningún gasto ni cuenta nueva se crea sin el OK de Samuel.

## 8. Protección del proyecto original

- Trabajo en la rama `claude/project-thread-9iogic`; `main` y producción no se tocan hasta el OK.
- Migración 6 aditiva y reversible; se aplica en Supabase antes de publicar cualquier cosa que la use.
- La refactorización web se valida con las pruebas existentes (vitest + e2e) antes de proponer el merge.
