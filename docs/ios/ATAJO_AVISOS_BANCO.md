# Registro automático desde los avisos del banco (atajo del iPhone)

Cada movimiento que el banco avisa por **SMS o correo** se guarda solo en
Buckme en la cuenta elegida: compras, pagos PSE y transferencias enviadas como
gasto; dinero recibido, nómina y devoluciones como ingreso; y lo enviado a una
cuenta tuya (sección "Mis cuentas en los avisos") como traspaso. Las notificaciones que salen dentro de la app
de un banco (por ejemplo Nu) **no** se pueden leer: el iPhone solo deja leer
SMS y correos.

## 1. Generar la clave (una vez por cuenta)
Buckme → Más → Configuración → **Registro automático (avisos del banco)** →
elige la cuenta (por ejemplo *davibank*) → **Generar clave** → **Copiar clave**.
La clave solo se muestra una vez. Si la pierdes, bórrala y genera otra.

## 2. Crear la automatización (Atajos)
1. Abre **Atajos** → pestaña **Automatización** → **+** (Nueva automatización).
2. Elige **Mensaje**. En **Remitente** elige o escribe `899979` (Davibank) y
   deja vacío **El mensaje contiene** (si Atajos pide una palabra, escribe
   `DAVIbank`). Así se activa con todos los avisos, no solo con las compras.
3. Marca **Ejecutar inmediatamente** (y desactiva "Notificar al ejecutar" si no
   quieres aviso). Toca **Siguiente** → **Nuevo atajo en blanco**.
4. Agrega la acción **Obtener contenido de URL**:
   - **URL:** `https://qwvodtoevkvkcyjvraiw.supabase.co/rest/v1/rpc/registrar_desde_aviso`
   - Toca la flecha (**>**) para ver más opciones:
   - **Método:** `POST`
   - **Encabezados:** agrega `apikey` = la clave pública de Buckme
     (botón **Copiar apikey** en la misma sección de Buckme) y
     `Content-Type` = `application/json`.
   - **Cuerpo de la solicitud:** `JSON`, con dos campos de texto:
     - `p_clave` = la clave que copiaste (`bk_…`)
     - `p_texto` = la variable **Entrada del atajo** → *Contenido* del mensaje
       (tócala y elige "Mensaje").
5. Guarda. Prueba: cuando llegue el próximo SMS de compra de Davibank, el gasto
   aparece en Movimientos (con la nota "Registrado automáticamente desde un
   aviso del banco").

Para correos (si un banco avisa por email): igual, pero en el paso 2 elige
**Correo electrónico**, el remitente del banco y "Asunto contiene: compra"; en
`p_texto` usa el *Cuerpo* del correo.

## Mis cuentas en los avisos
En la misma pantalla de Buckme, sección **Mis cuentas en los avisos**, agrega
las llaves o comercios que son tuyos. Ejemplos: `@3185605146` → nequi, y
`RAPPIPAY` → Tarjeta rappi card. Lo enviado ahí queda como traspaso (el pago a
una tarjeta sigue contando como egreso del mes).

## Qué reconoce
- Compras y "Realizaste transacción en … por …", pagos PSE, retiros (van a tu
  cuenta de efectivo si tienes una) y "Enviaste … a la llave …": gasto o traspaso.
- "Recibiste …", abono de nómina, devoluciones: ingreso.
- Toma la fecha del aviso (2026/12/14 o 15-12-2026).
- Ignora códigos de seguridad, rechazos y avisos sin valor.
- El mismo aviso dos veces se guarda una sola vez, y si ya lo habías escrito a
  mano (misma cuenta, valor y fecha) tampoco lo repite.
- Sin categoría: puedes asignarla después en Movimientos.
