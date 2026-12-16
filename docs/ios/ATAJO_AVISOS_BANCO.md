# Registro automático desde los avisos del banco (atajo del iPhone)

Cada compra que el banco avisa por **SMS o correo** se guarda sola en Buckme
como gasto de la cuenta elegida. Las notificaciones que salen dentro de la app
de un banco (por ejemplo Nu) **no** se pueden leer: el iPhone solo deja leer
SMS y correos.

## 1. Generar la clave (una vez por cuenta)
Buckme → Más → Configuración → **Registro automático (avisos del banco)** →
elige la cuenta (por ejemplo *davibank*) → **Generar clave** → **Copiar clave**.
La clave solo se muestra una vez. Si la pierdes, bórrala y genera otra.

## 2. Crear la automatización (Atajos)
1. Abre **Atajos** → pestaña **Automatización** → **+** (Nueva automatización).
2. Elige **Mensaje**. En **El mensaje contiene** escribe `Compra` y en
   **Remitente** elige o escribe `899979` (Davibank).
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

## Qué reconoce
- "Compra … en COMERCIO por 12,900 …" (Davibank) y "Tu compra en COMERCIO por
  $23.500,00 …" (formato Nu). Toma la fecha del aviso si viene.
- Ignora devoluciones, dinero recibido y avisos sin "compra".
- El mismo aviso dos veces se guarda una sola vez.
- Sin categoría: puedes asignarla después en Movimientos.
