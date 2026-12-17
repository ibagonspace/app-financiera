# Infraestructura compartida web ↔ iOS

Una sola base de datos, un solo sistema de usuarios y una sola lógica de negocio para las dos apps.

```
                 ┌─────────────────────────────────────────┐
                 │  Supabase (São Paulo, ref qwvodtoe…)    │
                 │  Postgres + RLS + RPC + Auth            │
                 └───────────────▲─────────────▲───────────┘
                                 │             │  (HTTPS directo, misma clave pública)
        Server Actions / RSC     │             │
 ┌───────────────────────────────┴──┐   ┌──────┴────────────────────────────┐
 │ Web (Next.js en Vercel, gru1)    │   │ iOS "Buckme" (Expo / React Native) │
 │ src/app, src/components          │   │ mobile/src                         │
 └──────────────▲───────────────────┘   └──────────────▲────────────────────┘
                │        importan el mismo código       │
                └──────────────┬────────────────────────┘
                 ┌─────────────┴──────────────────────────┐
                 │ src/lib/finanzas  (cálculos puros)      │
                 │ src/lib/nucleo    (consultas, servicios,│
                 │                    indicadores, plan)   │
                 └─────────────────────────────────────────┘
```

## 1. Base de datos y permisos
- **Misma base**: no hay una segunda base para iOS. Las dos apps leen y escriben las mismas tablas, vistas y RPC.
- **Mismos permisos**: toda la seguridad vive en las políticas RLS de Postgres. La app iOS usa la clave pública (publishable) y la sesión del usuario, igual que el navegador; no tiene ninguna clave de servicio. Lo privado de cada uno sigue siendo privado (prueba 6) y lo compartido lo ven los dos (prueba 7).
- **Mismo Auth**: los mismos usuarios y contraseñas. La sesión en iOS se guarda en el almacenamiento del teléfono y se renueva sola.
- iOS habla **directo con Supabase**, sin pasar por `*.vercel.app` (evita el problema de DNS del operador 5G de Samuel).

## 2. Código compartido
| Carpeta | Qué tiene | Quién la usa |
|---|---|---|
| `src/lib/finanzas` | Dinero en centavos, flujo, recurrentes, metas, deudas, simulador de independencia | Web e iOS |
| `src/lib/nucleo/tipos.ts` | Tipos de filas (movimiento, cuenta, meta, deuda…) y `Contexto` | Web e iOS |
| `src/lib/nucleo/contexto.ts` | `cargarContexto`: usuario, hogar, miembros, espacio | Web e iOS |
| `src/lib/nucleo/consultas.ts` | Todas las lecturas (reciben el cliente de Supabase como parámetro) | Web e iOS |
| `src/lib/nucleo/indicadores.ts` | Indicadores del inicio y de Mi dinero | Web e iOS |
| `src/lib/nucleo/servicios.ts` | Todas las escrituras con sus validaciones y mensajes de error | Web (Server Actions) e iOS |
| `src/lib/nucleo/plan.ts` | Datos del plan de independencia (plantilla de la hoja de cálculo incluida) | Web e iOS |

Regla: en `src/lib/nucleo` y `src/lib/finanzas` no se importa nada de Next, React ni React Native. La web los importa con `@/lib/...`; iOS con `mobile/src/compartido.ts` (Metro observa `src/lib` mediante `watchFolders`).

La web **no cambió de framework**: sigue en Next.js; sus páginas y acciones ahora llaman al núcleo en vez de tener el código dentro. El comportamiento es el mismo (79 pruebas + 4 recorridos de punta a punta).

## 3. Cambio en la base: migración 6
Archivo: `supabase/migrations/20261216000006_sincronizacion.sql`. Aditiva y reversible (el SQL para volver atrás está al final del archivo).
- `guardar_movimiento(p, p_id, reparto)` conserva su firma. Novedades **opcionales**:
  - `p.id` en un alta → si ya existe, devuelve ese id sin duplicar (reenvíos seguros).
  - `p.base_actualizado_en` en una edición → si el movimiento cambió después (o ya no existe), lanza `CONFLICTO` en vez de pisar el cambio de la pareja. Bloquea la fila (`for update`) para que dos ediciones simultáneas no se crucen.
- La web no envía esos campos, así que para ella todo funciona exactamente igual.
- **Estado**: aplicada en la base local de pruebas. **Falta aplicarla en Supabase producción** (SQL editor) antes de que la app iOS escriba allí.

## 4. Funcionamiento sin internet (solo iOS)
1. **Lecturas**: cada consulta se guarda en el teléfono (TanStack Query + AsyncStorage, 20 días). Sin red se muestran los últimos datos y un aviso "Sin conexión · ves los últimos datos guardados".
2. **Escrituras**: movimientos (crear, editar, borrar), aportes/retiros a metas y metas nuevas van a una **cola** en el teléfono (`mobile/src/lib/cola.ts`), cada una con un id generado en el teléfono.
3. **Mientras tanto** se ven en las listas y saldos marcados como "pendiente de subir".
4. **Al volver la señal** (o al abrir la app, o al registrar algo con red) la cola se sube en orden. Un error de red detiene la subida y se reintenta luego; un rechazo de la base queda marcado para revisar.
5. **Después de subir** se vuelve a leer todo de la nube: la nube es la fuente de verdad.
6. **Conflictos entre los dos**: si Laura cambió en la web un movimiento que Samuel editó sin red, la edición de Samuel no se aplica; en "Cambios por subir" ve el aviso y elige "Dejar la de la nube" o "Aplicar el mío".
7. Lo que necesita red (crear cuentas, deudas, tarjetas, configuración, guardar el plan) lo dice en pantalla.

## 5. Variables de entorno de iOS
En `mobile/.env.local` (no se sube al repositorio):
```
EXPO_PUBLIC_SUPABASE_URL=https://qwvodtoevkvkcyjvraiw.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_…   (la misma clave pública que usa la web)
EXPO_PUBLIC_SITIO_URL=https://app-financiera-flame.vercel.app
```
