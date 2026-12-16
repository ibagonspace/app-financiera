# Pruebas de integración web ↔ iOS

Script: `tests/integracion/web-ios.mjs`. Resultado del 16-12-2026: **12/12 escenarios OK**.

## Cómo se prueba
- Una sola base de datos (Supabase local con todas las migraciones, incluida la 6).
- **Web**: la app Next.js real (`npm run build && npx next start`, puerto 3000).
- **iOS**: el mismo código de la app iOS, exportado para navegador (`cd mobile && EXPO_OFFLINE=1 npx expo export --platform web`) y servido en el puerto 8081, en una ventana de 390×844 (tamaño de iPhone). Cada ventana del navegador es un "dispositivo" distinto.
- Los dos usuarios (Samuel y Laura) se crean en cada corrida con correos nuevos.

```
CHROME=/ruta/a/chrome APP_URL=http://localhost:3000 IOS_URL=http://localhost:8081 \
  node tests/integracion/web-ios.mjs
```

## Escenarios
| # | Escenario | Cómo se comprueba | Resultado |
|---|---|---|---|
| 1 | Usuario creado en la web inicia sesión en iOS | Samuel se registra en la web; entra en iOS con el mismo correo | ✅ |
| 2 | Ingreso registrado en iOS aparece en la web | "Bono iOS" 250.000 desde iOS → lista de movimientos de la web | ✅ |
| 3 | Gasto registrado en la web aparece en iOS | "Almuerzo web" 32.000 en la web → lista de iOS | ✅ |
| 4 | Meta creada en iOS aparece en la web | "Viaje iOS" compartida → la ven Samuel y Laura en la web | ✅ |
| 5 | Meta modificada en la web se refleja en iOS | Aporte de 100.000 desde la web → iOS muestra $ 100.000 de $ 3.000.000 | ✅ |
| 6 | Lo privado no aparece en la cuenta de la pareja | Laura en iOS (Mi dinero) no ve "Bono iOS" ni "Almuerzo web" | ✅ |
| 7 | Lo compartido aparece para los dos | Laura en iOS (Compartido) ve "Arriendo", creado por Samuel en la web | ✅ |
| 8 | Indicadores BI iguales | Saldo disponible, Ingresos y Gastos del mes: web = iOS (2.118.000 / 250.000 / 32.000) | ✅ |
| 9 | Saldos idénticos | Bancolombia: web = iOS = 2.000.000 + 250.000 − 32.000 − 100.000 | ✅ |
| 10 | Los datos persisten tras cerrar sesión y cambiar de dispositivo | Cierre de sesión en iOS; entrada desde otro "iPhone" ve todo | ✅ |
| 11 | Sin internet (extra) | Sin red: se registra "Sin señal", se ve "pendiente de subir", no está en la web; al volver la red aparece en la web | ✅ |
| 12 | Conflicto entre los dos (extra) | Samuel edita "Arriendo" sin red; Laura lo cambia en la web; al reconectar no se pisa el cambio de Laura y Samuel ve el aviso | ✅ |

## Otras pruebas que siguen pasando
- `npm test`: 28 pruebas de cálculos.
- `npm run test:db`: 51 pruebas de base de datos (incluye 8 nuevas de sincronización: reenvío idempotente, privacidad con ids ajenos, meta creada dos veces, aporte repetido, conflicto, edición sobre versión actual, edición de algo borrado).
- Recorridos de la web: `tests/e2e/flujo.mjs`, `deudas.mjs`, `tarjetas.mjs`, `inicio.mjs` sin errores de consola.
- `npx tsc --noEmit` en `mobile/` y lint de la web sin errores.

## Errores encontrados y corregidos durante las pruebas
1. **Caché que se borraba sola**: se guardaba 30 días, pero los temporizadores de JavaScript no aceptan más de ~24,8 días y la caché se descartaba al instante. Sin internet las listas salían vacías. Ahora son 20 días.
2. **Pantalla abierta directamente** (por ejemplo desde un enlace) fallaba antes de cargar el hogar y, al guardar, no tenía a dónde volver. Ahora la app espera el contexto y vuelve al inicio si no hay pantalla anterior.
3. **Dos ediciones al mismo tiempo**: si llegaban con milisegundos de diferencia, la segunda podía pisar a la primera. La migración 6 ahora bloquea la fila durante la comprobación.

## Límites de esta prueba
Corre el código de la app en un navegador, no en un iPhone físico. Lo propio de iOS (teclado, selector de fecha nativo, guardado en el teléfono, aviso al volver a la app) se revisa a mano en el iPhone con Expo Go o TestFlight (ver `IOS_BUILD_GUIDE.md`).
