# Matriz de paridad web ↔ iOS (Buckme)

Estado al 16-12-2026, rama `claude/project-thread-9iogic`.
Leyenda: ✅ igual que la web · 🟡 parcial / distinto a propósito · ⛔ no disponible · 📴 funciona sin internet

La app iOS usa **la misma base de datos, las mismas consultas, las mismas reglas de escritura y los mismos cálculos** que la web (`src/lib/nucleo` y `src/lib/finanzas`). Las pantallas tienen las mismas secciones, en el mismo orden y con los mismos nombres; solo cambia el estilo visual (tema Buckme).

| Función | Web | iOS | Sin internet en iOS | Notas |
|---|---|---|---|---|
| Crear cuenta / iniciar sesión | ✅ | ✅ | ⛔ (la primera vez) | Mismo Supabase Auth, mismas reglas de contraseña. La sesión queda guardada en el teléfono. |
| Cerrar sesión (todos los dispositivos) | ✅ | ✅ | 🟡 sin red cierra solo en el teléfono | Los cambios sin subir se conservan y suben al volver a entrar. |
| Espacio personal / compartido | ✅ | ✅ | 📴 | Mismo selector "Mi dinero / Compartido". |
| Inicio: saldo, ingresos, gastos, balance, ahorros, deudas, aporté a lo compartido | ✅ | ✅ | 📴 (últimos datos guardados) | Mismas funciones `resumenInicio`. Verificado: cifras idénticas (prueba 8). |
| Inicio: aportes de cada uno (compartido) | ✅ | ✅ | 📴 | |
| Gráficos (6 meses, distribución) | ✅ (Recharts) | ✅ (react-native-svg) | 📴 | Mismos datos; distinta librería de dibujo. |
| Próximos pagos (30 días) | ✅ | ✅ | 📴 | |
| Metas en el inicio | ✅ | ✅ | 📴 | |
| Movimientos: lista por mes, búsqueda, filtros | ✅ | ✅ | 📴 | Filtros por tipo, categoría y quién pagó. |
| Registrar ingreso / gasto / traspaso | ✅ | ✅ | 📴 cola | Reparto personalizado, recurrente, naturaleza, método de pago, notas. |
| Editar / borrar movimiento | ✅ | ✅ | 📴 cola | Con aviso de conflicto si la pareja lo cambió mientras tanto. |
| Mi dinero / Dinero compartido: flujo de caja, proyección | ✅ | ✅ | 📴 lectura | `resumenDinero` compartido. |
| Cuentas: crear / archivar | ✅ | ✅ | ⛔ | Las tarjetas se crean en Deudas, igual que en la web. |
| Recurrentes: ver / detener | ✅ | ✅ | ⛔ | |
| Pagos programados (suscripciones, cuentas por pagar) | ✅ | ✅ | ⛔ | |
| Metas: ver, progreso, aportado por cada uno | ✅ | ✅ | 📴 | |
| Metas: crear | ✅ | ✅ | 📴 cola | Ids generados en el teléfono → reenviar es seguro. |
| Metas: aportar / retirar | ✅ | ✅ | 📴 cola | |
| Metas: archivar | ✅ | ✅ | ⛔ | |
| Plan de independencia: simulador y escenarios | ✅ | ✅ | 📴 simular | Misma `simularIndependencia` y mismos datos (`datosPlan`, ahora compartido). |
| Plan de independencia: guardar | ✅ | ✅ | ⛔ | |
| Deudas: ver, proyección, estrategias (avalancha / bola de nieve) | ✅ | ✅ | 📴 lectura | |
| Deudas: crear, pagar, archivar | ✅ | ✅ | ⛔ | |
| Tarjetas: compra, pago, intereses / cuota de manejo | ✅ | ✅ | ⛔ | |
| Configuración: perfil, crear hogar, reparto, categorías | ✅ | ✅ | ⛔ | |
| Invitar a la pareja | ✅ (enlace) | ✅ (enlace: copiar o compartir) | ⛔ | El enlace abre la web, igual que hoy. |
| Aceptar invitación | ✅ (enlace) | ✅ (pegar enlace o código) | ⛔ | |
| Ver y resolver cambios pendientes / conflictos | — | ✅ | 📴 | Solo existe en iOS (la web siempre está en línea). |
| Presupuestos, alertas, informes | ⛔ | ⛔ | — | Pendientes en ambas (fase 3). |
| Historial de auditoría, permisos finos (sharing_grants) | ⛔ sin pantalla | ⛔ | — | Existen en la base, sin pantalla en ninguna. |

## Diferencias a propósito
- **Estilo visual**: la app iOS usa el tema "Buckme" (violeta, tarjeta negra de saldo, píldoras, pantalla de arranque con patrón). La web conserva su estilo.
- **Navegación**: barra de pestañas (Inicio, Movimientos, +, Deudas, Más) en vez del menú de la web; Metas está en Más y se pueden crear metas directo desde el Inicio (pedido de Samuel, 16-dic-2026). Las secciones son las mismas.
- **Sin internet**: solo existe en iOS (ver `SHARED_INFRASTRUCTURE.md` §4).
