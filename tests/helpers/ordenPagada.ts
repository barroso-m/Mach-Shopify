import { Page, TestInfo, expect } from '@playwright/test';
import { ShopifyCheckoutPage } from '../pages/Commerce/ShopifyCheckoutPage-Commerce';
import { MachHostedCheckoutPage } from '../pages/Commerce/MachHostedCheckoutPage-Commerce';
import { PanelMachTransaccionesPage } from '../pages/Commerce/PanelMachTransaccionesPage-Commerce';
import { ShopifyOrdersPage } from '../pages/Commerce/ShopifyOrdersPage-Commerce';

/**
 * Los specs de reembolso toman "la orden mas reciente" y suponen que esta pagada y sin reembolsos, pero cada
 * reembolso gasta la orden del caso anterior. Antes de cada caso se crea una orden propia: pago con Mach desde
 * el checkout, completado desde el Panel Mach y vuelta a la tienda (el mismo flujo de E2E_03 TC-001).
 */
export async function crearOrdenPagadaConMach(page: Page, panel: PanelMachTransaccionesPage) {
  const checkout = new ShopifyCheckoutPage(page);
  const mach = new MachHostedCheckoutPage(page);
  await checkout.clickMachPaymentOption();
  await checkout.clickPayNow();
  expect(await mach.isPaymentPageVisible(), 'Precondicion: el checkout de Mach debe abrirse').toBe(true);
  await panel.goto();
  await panel.clickCompletarPagosPendientes();
  expect(await panel.getEstadoTransaccion(), 'Precondicion: el pago debe quedar Confirmado en el Panel Mach').toContain('Confirmado');
  await mach.clickVolverATienda();
  expect(await checkout.isThankYouMessageVisible(), 'Precondicion: el comprador debe volver a la tienda con la orden creada').toBe(true);
}

/** Reembolso total desde el admin de Shopify (para los casos que parten de una orden ya reembolsada). */
export async function reembolsarOrdenTotalmente(page: Page) {
  const orders = new ShopifyOrdersPage(page);
  await orders.goto();
  await orders.clickOrder();
  await orders.clickReembolsar();
  await orders.fillMontoReembolso(process.env.ORDER_TOTAL_AMOUNT || '');
  await orders.clickConfirmarReembolso();
}

/**
 * Deja lista la orden que necesita el caso en curso segun su spec y su titulo:
 *  - E2E_07 (reembolso total dentro de 5 min) y E2E_10 (parcial dentro de 5 min): orden recien pagada.
 *  - E2E_08 y E2E_09 (despues de 5 min): se espera REEMBOLSO_ESPERA_5MIN_S (300 s) desde la confirmacion.
 *  - "ya reembolsada" / "nuevamente": ademas se reembolsa por completo.
 *  - Sin orden propia: usuario de staff sin permisos y ventana de 14 dias (hace falta una orden de mas de 14 dias).
 */
export async function prepararOrdenParaReembolso(page: Page, panel: PanelMachTransaccionesPage, testInfo: TestInfo) {
  const spec = testInfo.file;
  const titulo = testInfo.title;
  if (/sin permiso|14 d[ií]as|todav[ií]a no est[aá] CONFIRMED/i.test(titulo)) return;
  await crearOrdenPagadaConMach(page, panel);
  const despuesDe5Min = /E2E_0[89]_/.test(spec);
  if (despuesDe5Min) {
    await page.waitForTimeout(Number(process.env.REEMBOLSO_ESPERA_5MIN_S || 300) * 1000);
  }
  if (/ya reembolsada|nuevamente/i.test(titulo)) await reembolsarOrdenTotalmente(page);
}
