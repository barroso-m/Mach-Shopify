import { prepararOrdenParaReembolso } from '../../helpers/ordenPagada';
import { abrirPanelMachEnPruebas } from '../../helpers/panelMach';
import { test, expect } from '@playwright/test';
import { ShopifyOrdersPage } from '../../pages/Commerce/ShopifyOrdersPage-Commerce';
import { PanelMachTransaccionesPage } from '../../pages/Commerce/PanelMachTransaccionesPage-Commerce';

/**
 * MA-06 · Reembolso total dentro de los 5 minutos (anulación)
 *
 * 3 caso(s) del modulo Reembolsos.
 *
 * Generado por Nexus QA a partir de los casos aprobados. Los locators de
 * los page objects estan como placeholder y hay que completarlos.
 */
test.describe('MA-06 · Reembolso total dentro de los 5 minutos (anulación)', () => {
  let shopifyOrdersPage: ShopifyOrdersPage;
  let panelMachTransaccionesPage: PanelMachTransaccionesPage;

  test.beforeEach(async ({ page, context }, testInfo) => {
    shopifyOrdersPage = new ShopifyOrdersPage(page);
    panelMachTransaccionesPage = await abrirPanelMachEnPruebas(await context.newPage());
    await prepararOrdenParaReembolso(shopifyOrdersPage, panelMachTransaccionesPage, testInfo);
  });

  /**
   * Objetivo: Verificar que un reembolso total solicitado antes de que pasen 5 minutos desde la confirmación del pago se registra en Mach como una anulación (reversa) y la orden queda reembolsada en Shopify.
   * Precondicion: Existe una orden con un pago aprobado (confirmado en el Panel Mach) hace menos de 5 minutos, sin reembolsos previos.
   */
  test(
    '[TC-001]: [Reembolsos] - [Camino Feliz] - Validar reembolso total dentro de los 5 minutos se procesa como anulación',
    { tag: ['@reembolsos', '@E2E'], annotation: { type: 'nexus-qa-caso', description: '6c2b959f-97c4-48e4-904d-c7178b8418f1' } },
    async () => {
      await test.step('En el admin de Shopify, ir a Pedidos y abrir la orden con el pago recién aprobado', async () => {
        await shopifyOrdersPage.goto();
        await shopifyOrdersPage.clickOrder();
      });
      await test.step('Tocar el botón Reembolsar', async () => {
        await shopifyOrdersPage.clickReembolsar();
      });
      await test.step('Ingresar en el campo de monto el total pagado de la orden', async () => {
        await shopifyOrdersPage.fillMontoReembolso(process.env.ORDER_TOTAL_AMOUNT || '');
      });
      await test.step('Confirmar el reembolso', async () => {
        await shopifyOrdersPage.clickConfirmarReembolso();
        expect(await shopifyOrdersPage.getPaymentStatusText(), 'Confirmar el reembolso').toContain('Reembolsado');
      });
      await test.step('Ir al Panel Mach, con el switch en Pruebas, a Historial de transacciones, y ubicar la transacción correspondiente a la orden', async () => {
        await panelMachTransaccionesPage.goto();
        await panelMachTransaccionesPage.clickPruebasSwitch();
        // Una anulación deja el pago "Reversado"; una devolución común lo deja "Confirmado", con una fila en el Historial de devoluciones.
        await panelMachTransaccionesPage.esperarEstadoTransaccion('Reversado', 120_000).catch(() => {});
        expect(
          await panelMachTransaccionesPage.leerEstadoTransaccion(),
          'Ir al Panel Mach, con el switch en Pruebas, a Historial de transacciones, y ubicar la transacción correspondiente a la orden',
        ).toContain('Reversado');
      });
    },
  );

  /**
   * Objetivo: Comprobar que, luego de aplicar un reembolso total por anulación, Shopify no permite iniciar un segundo reembolso sobre la misma orden.
   * Precondicion: Existe una orden con un reembolso total ya aplicado mediante una anulación (dentro de los 5 minutos de confirmado el pago).
   */
  test(
    '[TC-002]: [Reembolsos] - [Camino Alterno] - Validar que no se puede reembolsar nuevamente una orden ya reembolsada totalmente dentro de los 5 minutos',
    { tag: ['@reembolsos', '@E2E'], annotation: { type: 'nexus-qa-caso', description: '24535921-a31e-474f-91b0-59c4ade81a01' } },
    async () => {
      await test.step('En el admin de Shopify, ir a Pedidos y abrir la orden ya reembolsada totalmente', async () => {
        await shopifyOrdersPage.goto();
        await shopifyOrdersPage.clickOrder();
      });
      await test.step('Intentar iniciar un nuevo reembolso sobre la orden', async () => {
        // Con la orden reembolsada por completo Shopify no ofrece reembolsar de nuevo: el boton no debe aparecer.
        expect(await shopifyOrdersPage.isReembolsarButtonVisible(), 'Intentar iniciar un nuevo reembolso sobre la orden').toBe(false);
      });
    },
  );

  /**
   * Objetivo: Verificar que el formulario de reembolso de Shopify impide confirmar un reembolso por un monto mayor al total cobrado en la orden.
   * Precondicion: Existe una orden con un pago aprobado hace menos de 5 minutos, sin reembolsos previos.
   */
  test(
    '[TC-003]: [Reembolsos] - [Camino de Error] - Validar que el monto a reembolsar no puede superar el total pagado',
    { tag: ['@reembolsos', '@E2E'], annotation: { type: 'nexus-qa-caso', description: 'bfed9026-128a-423e-9098-6fc39adb70ed' } },
    async () => {
      // Diferencia con el caso de Nexus QA: la orden es de un día anterior, no de hace menos de 5 minutos. El límite de
      // importe lo valida el formulario de Shopify, sin llamar a Mach ni al conector.
      await test.step('En el admin de Shopify, ir a Pedidos y abrir la orden con el pago aprobado', async () => {
        await shopifyOrdersPage.goto();
        await shopifyOrdersPage.clickOrder();
      });
      await test.step('Tocar el botón Reembolsar', async () => {
        await shopifyOrdersPage.clickReembolsar();
      });
      await test.step('Ingresar en el campo de monto un valor mayor al total pagado de la orden', async () => {
        await shopifyOrdersPage.fillMontoReembolso(process.env.EXCESS_REFUND_AMOUNT || '');
      });
      await test.step('Intentar confirmar el reembolso', async () => {
        await shopifyOrdersPage.clickConfirmarReembolso();
        expect(await shopifyOrdersPage.isReembolsoErrorVisible(), 'Intentar confirmar el reembolso').toBe(true);
      });
    },
  );
});
