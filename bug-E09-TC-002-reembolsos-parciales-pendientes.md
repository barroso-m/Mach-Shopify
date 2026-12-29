# Bug: reembolsos parciales sucesivos quedan pendientes en Shopify aunque Mach los completó

| Campo | Valor |
|---|---|
| Componente | Conector Mach-Shopify (app mach-stage) |
| Ambiente | Staging: tienda `mach-stage`, Panel Mach en modo Pruebas (comercio PruebaShopify1) |
| Caso relacionado | E09-TC-002 · Validar reembolsos parciales sucesivos hasta alcanzar el monto total |
| Severidad sugerida | Alta: el comercio ve reembolsos pendientes que Mach ya devolvió al comprador |
| Detectado | 22/12/2026 |
| Estado del caso automatizado | Falla por este bug, no por la automatización |

## Resumen

En una orden pagada con Mach, el comercio hace tres reembolsos parciales seguidos desde Shopify. Mach completa los tres, pero Shopify solo confirma el primero: los otros dos quedan pendientes y el pago sigue en "Parcialmente reembolsado".

## Pasos para reproducir

1. Pagar una orden con Mach en `mach-stage` y completar el pago desde el Panel Mach (modo Pruebas).
2. Esperar más de 5 minutos desde la confirmación del pago.
3. En el admin de Shopify, abrir la orden y reembolsar $300.
4. Volver a tocar Reembolsar sobre la misma orden y reembolsar otros $300.
5. Reembolsar el resto ($531) hasta cubrir el total de la orden ($1.131).
6. Revisar el estado de la orden en Shopify y el historial de devoluciones en el Panel Mach.

## Resultado esperado

Los tres reembolsos quedan completados en Shopify y la orden pasa a "Reembolsado", igual que en el Panel Mach.

## Resultado obtenido

| Reembolso | Monto | Panel Mach | Shopify |
|---|---|---|---|
| 1.º parcial | $300 CLP | Completado (22/12, 14:29) | Completado ("Se reembolsó 300 $ CLP a Mach stage") |
| 2.º parcial | $300 CLP | Completado (22/12, 14:29) | Pendiente, nunca se confirmó |
| Resto | $531 CLP | Completado (22/12, 14:29) | Pendiente, nunca se confirmó |

Shopify muestra "Tienes un reembolso pendiente de 831 $" y el pago queda en "Parcialmente reembolsado".

Como Mach completó las tres devoluciones, el problema parece estar en cómo el conector recibe o aplica la confirmación del segundo reembolso y de los siguientes ("Reembolso completado").

## Datos para investigar

- Orden de Shopify: #1093 (tienda `mach-stage`)
- Pago en el Panel Mach: `bd526972-c5e9-4d85-81c2-9a3114546d90` ($1.131, 22/12/2026 a las 14:17)
- Devoluciones en Mach: `618358a2-8e05-478d-a76b-2a488599bc5f` ($300), `79a7aa9e-57a8-4bab-9550-4882533b617c` ($300) y `eca6d94e-dc30-4926-a782-536faa57e6fc` ($531)
- Webhook del conector: `https://mach-external-ecommerce-api-staging.soymach.com/api/v1/webhooks/mach/status`, con el evento "Reembolso completado" activo
- Desarrollo confirmó que se soportan varios reembolsos parciales sobre un mismo pago y que puede ser un bug (28/12/2026). Los logs del conector están en la infraestructura de Mach.

## Evidencia

- Captura del Panel Mach con las tres devoluciones en "Completado": `C:\Users\marti\AppData\Local\Temp\claude-chrome-screenshots-lrB66p\screenshot-1798488858608-0.jpg` (copiarla a una carpeta propia antes de adjuntarla: está en una carpeta temporal)
- Corrida automatizada: `corrida-2026-12-22-parte3.log` (E09-TC-002 llega al límite de 15 minutos esperando que la orden quede "Reembolsado")
