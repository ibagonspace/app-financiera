# IOS_BUILD_GUIDE — Cómo correr e instalar Buckme en el iPhone

App: `mobile/` (Expo SDK 58, React Native 0.88, expo-router). Usa la **misma** base de datos Supabase que la web; no hay servidor propio ni WebView.

## 0. Antes de usarla con datos reales (una sola vez)

1. **Aplicar la migración 6 en Supabase producción** (`supabase/migrations/20261216000006_sincronizacion.sql`).
   - Supabase → proyecto app-financiera → SQL Editor → pegar el archivo → Run.
   - Es compatible con la web: solo reemplaza `guardar_movimiento` agregando dos parámetros opcionales (`p_id`, `p_base_actualizado_en`) con valor por defecto, y la web los ignora.
   - Reversión: volver a ejecutar la definición anterior de `guardar_movimiento` (migración 2) — está en el repo.
2. Sin este paso, la app iOS puede leer pero los movimientos creados sin internet no serían idempotentes ni detectarían conflictos.

## 1. Requisitos

- Un PC (Windows sirve) con Node.js 22+ y Git.
- iPhone con la app **Expo Go** (gratis, App Store).
- PC y iPhone en la **misma red Wi‑Fi** (o usar `--tunnel`).

## 2. Configurar las claves

```bash
cd mobile
copy .env.example .env.local      # en Mac/Linux: cp
```

Pegar en `.env.local`:

| Variable | De dónde sale |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL (la misma que la web) |
| `EXPO_PUBLIC_SUPABASE_KEY` | La clave **publishable** (`sb_publishable_…`), la misma de la web. **Nunca** la `service_role`. |
| `EXPO_PUBLIC_SITIO_URL` | `https://app-financiera-flame.vercel.app` (para links de invitación) |

`.env.local` está en `.gitignore`; no se sube al repo.

## 3. Opción A — Expo Go (gratis, para probar)

```bash
cd mobile
npm install
npx expo start            # si el Wi‑Fi bloquea: npx expo start --tunnel
```

Escanear el QR con la cámara del iPhone → se abre en Expo Go.

- Costo: 0.
- Limitaciones: el PC tiene que estar encendido para abrirla la primera vez de cada sesión; el ícono y la pantalla de inicio propios no se ven (Expo Go muestra los suyos). El modo sin internet sí funciona una vez cargada.

## 3b. Opción elegida (16-dic-2026) — Expo Go + EAS Update, sin depender del PC

- Proyecto Expo: `@smendez94987s-team/buckme` (id `5e912470-78e3-4ad2-97f2-c9d673e3b1bb`), canal y rama `production`.
- `app.json` usa `runtimeVersion: "exposdk:58.0.0"` para que Expo Go acepte la actualización. **Para TestFlight** hay que cambiarlo a un runtime propio (p. ej. `{"policy": "appVersion"}`).
- Enlace para Expo Go: `exp://u.expo.dev/5e912470-78e3-4ad2-97f2-c9d673e3b1bb?channel-name=production` (QR en `/ios/instalar/qr-buckme.png` de los archivos del proyecto).
- Publicar una nueva versión (las claves de producción van por variables de entorno, no en archivos):

```bash
cd mobile
mv .env.local /tmp/env.local.bak   # para no mezclar con la Supabase local
EXPO_PUBLIC_SUPABASE_URL=https://qwvodtoevkvkcyjvraiw.supabase.co \
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_... \
EXPO_PUBLIC_SITIO_URL=https://app-financiera-flame.vercel.app \
eas update --branch production --environment production --platform ios --message "..."
mv /tmp/env.local.bak .env.local
```

- Ícono en la pantalla de inicio: app Atajos → nuevo atajo → acción "Abrir URL" con el enlace de arriba → Compartir → "Añadir a pantalla de inicio", nombre "Buckme" e imagen `icono-buckme.png`.

## 4. Opción B — TestFlight (app instalada de verdad)

Requiere **Apple Developer Program: 99 USD/año** y una cuenta gratuita de Expo (EAS). No hace falta Mac: EAS compila en la nube.

```bash
npm install -g eas-cli
cd mobile
eas login
eas build:configure
eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value ...   # o variables en expo.dev
eas secret:create --name EXPO_PUBLIC_SUPABASE_KEY --value ...
eas build --platform ios --profile production
eas submit --platform ios      # la sube a App Store Connect → TestFlight
```

Luego en App Store Connect → TestFlight se agrega a Samuel y Laura como testers internos y se instala con la app TestFlight. Las compilaciones de TestFlight duran 90 días; se renuevan con otro `eas build`.

- Bundle id: `com.ibagonspace.independencia` (en `app.json`).
- Plan gratis de EAS: ~15 compilaciones iOS al mes, suficiente.

**No usar App Store público**: el nombre "Buckme" y el estilo inspirado en un juego podrían ser rechazados por marca. TestFlight interno es para uso personal.

## 5. Cambiar el logo o el ícono

Todo el branding está en archivos sueltos para poder reemplazarlo:

| Archivo | Uso | Tamaño |
|---|---|---|
| `mobile/assets/logo.png` | Marca "b" dentro de la app (login, barra, patrón de fondo). Blanco sobre transparente; la app la tiñe. | 512×512 PNG |
| `mobile/assets/icon.png` | Ícono de la app (TestFlight). | 1024×1024 PNG sin transparencia |
| `mobile/assets/splash-icon.png` | Pantalla de arranque. Fondo `#4A2EF2` en `app.json`. | 1024×1024 PNG |
| `mobile/src/ui/tema.ts` | Colores. | — |

Reemplazar el archivo con el mismo nombre y volver a correr `npx expo start -c` (o un nuevo `eas build`).

## 6. Verificar que todo sigue bien

```bash
cd mobile && npx tsc --noEmit                 # tipos de la app
cd .. && npm test && npm run test:db          # lógica compartida + base de datos (Supabase local)
node tests/integracion/web-ios.mjs            # 12 escenarios web ↔ iOS (ver INTEGRATION_TESTS.md)
```

## 7. Problemas comunes

- **"Falta configurar la conexión con Supabase"** en el login: falta `.env.local` o se editó sin reiniciar con `npx expo start -c`.
- **El QR no conecta**: usar `--tunnel`.
- **Datos móviles 5G no resuelven `*.vercel.app`**: no afecta a la app iOS, que habla directo con `*.supabase.co`. Solo los links de invitación apuntan a Vercel.
- **Cambios hechos sin internet no aparecen en la web**: abrir la app con conexión; la cola se envía sola. "Pendientes" (ícono de nube) muestra qué falta y los conflictos.
