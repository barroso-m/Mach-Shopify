# Bug: un reembolso pedido después de los 14 días queda pendiente en Shopify en vez de rechazarse

| Campo | Valor |
|---|---|
| Componente | Conector Mach-Shopify (app mach-stage) |
| Ambiente | Staging: tienda `mach-stage`, Panel Mach en modo Pruebas (comercio PruebaShopify1) |
| Casos relacionados | E08-TC-002 · Validar reembolso rechazado fuera de los 14 días corridos<br>E09-TC-006 · Validar reembolso parcial fuera de la ventana de 14 días |
| Severidad sugerida | Alta: el comercio cree que el reembolso está en curso, pero el comprador no recibe la plata |
| Detectado | 29/12/2026 |
| Estado de los casos automatizados | Fallan por este bug, no por la automatización |

## Resumen

Mach solo permite devolver un pago dentro de los 14 días corridos. Si el comercio reembolsa desde Shopify una orden más vieja, Shopify acepta el pedido y lo deja como "reembolso pendiente", sin avisar que no se puede hacer. En Mach no figura ninguna devolución. Pasa igual con el reembolso total y con el parcial.

## Pasos para reproducir

1. En el admin de Shopify de `mach-stage`, abrir una orden pagada con Mach hace más de 14 días y sin reembolsos.
2. Tocar Reembolsar, ingresar el monto total (o uno menor) y confirmar.
3. Esperar unos minutos y recargar la orden.
4. En el Panel Mach, en modo Pruebas, buscar el pago por su ID y revisar el Historial de devoluciones.

## Resultado esperado

Shopify informa que el reembolso fue rechazado. La orden sigue en "Pagado", sin ningún reembolso pendiente, y el pago sigue en "Confirmado" en Mach.

## Resultado obtenido

| Orden | Pagada | Reembolso pedido | Shopify | Panel Mach |
|---|---|---|---|---|
| #1073 | 07/12/2026 | Total, $1.131 (29/12, cerca de las 12:10) | "Tienes un reembolso pendiente. Se está procesando un reembolso de 1.131 $" | Pago "Confirmado", sin devoluciones |
| #1072 | 07/12/2026 | Parcial, $565 (29/12, cerca de las 14:15) | "Tienes un reembolso pendiente. Se está procesando un reembolso de 565 $" | Pago "Confirmado", sin devoluciones |

- A las 15:32 del mismo día, más de 3 horas después del primer reembolso, las dos órdenes seguían pendientes.
- En ninguna de las dos Shopify muestra un mensaje de error.
- En la #1073 (reembolso total) desapareció el botón Reembolsar, así que el comercio no puede volver a intentarlo.

## Datos para investigar

| Orden | ID de pago en Shopify | Pago en el Panel Mach |
|---|---|---|
| #1073 | `rJ3psczmTjqT6Zk0aJCnO9Y01` | `e0a35fa1-7e24-4747-a932-fc4fe2ed381f` |
| #1072 | `rROWrpc7GI8G0pGKHAyI0j8Kh` | `d7db37bc-3dad-4f8a-972d-07c2f9ff69b2` |

- Desarrollo confirmó el 28/12/2026 que la regla de los 14 días la aplica Mach, no el conector, y anticipó que, si Mach rechaza el reembolso, probablemente en Shopify quede pendiente.
- Falta confirmar en los logs del conector (están en la infraestructura de Mach) qué respondió Mach a estos dos reembolsos y si el conector le informó el rechazo a Shopify.
- No es el mismo caso que `bug-E09-TC-002-reembolsos-parciales-pendientes.md`: ahí Mach sí completa las devoluciones y Shopify no se entera.

## Evidencia

- `shopify-1073-reembolso-pendiente.jpg`: orden #1073 con el reembolso total pendiente.
- `shopify-1072-reembolso-pendiente.jpg`: orden #1072 con el reembolso parcial pendiente.
- `panel-mach-1073-sin-devoluciones.jpg`: pago de la #1073 en el Panel Mach, sin devoluciones.
- Corridas automatizadas en Zephyr: ciclo MS-R1 (E08-TC-002) y ciclo MS-R4 (E09-TC-006).
