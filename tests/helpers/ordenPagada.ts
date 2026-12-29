import { Page, TestInfo, expect } from '@playwright/test';
import { ShopifyCheckoutPage } from '../pages/Commerce/ShopifyCheckoutPage-Commerce';
import { MachHostedCheckoutPage } from '../pages/Commerce/MachHostedCheckoutPage-Commerce';
import { PanelMachTransaccionesPage } from '../pages/Commerce/PanelMachTransaccionesPage-Commerce';
import { ShopifyOrdersPage, fechaHaceHoras } from '../pages/Commerce/ShopifyOrdersPage-Commerce';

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

/**
 * Orden recien pagada, para los casos de "dentro de los 5 minutos" (E07 y E10). Mach muestra "Confirmado" unos 5 minutos
 * despues de completar el pago, y ahi la anulacion ya no corresponde: en vez de esperarlo, se espera a que Shopify cree la
 * orden (llega con el webhook de Pago completado, sin que el comprador vuelva a la tienda). La orden y su pago quedan fijados.
 */
async function crearOrdenRecienPagadaConMach(orders: ShopifyOrdersPage, panel: PanelMachTransaccionesPage): Promise<string> {
  const page = orders.page;
  const checkout = new ShopifyCheckoutPage(page);
  const mach = new MachHostedCheckoutPage(page);
  const admin = new ShopifyOrdersPage(await page.context().newPage());
  try {
    await admin.goto();
    const anterior = await admin.getUltimoPedidoNumero();
    await checkout.clickMachPaymentOption();
    await checkout.clickPayNow();
    expect(await mach.isPaymentPageVisible(), 'Precondicion: el checkout de Mach debe abrirse').toBe(true);
    await panel.goto();
    await panel.clickCompletarPagosPendientes();
    const fin = Date.now() + 180_000;
    let numero = anterior;
    while (numero === anterior && Date.now() < fin) {
      await page.waitForTimeout(5000);
      await admin.goto();
      numero = await admin.getUltimoPedidoNumero();
    }
    expect(numero, 'Precondicion: Shopify debe crear la orden al completar el pago').not.toBe(anterior);
    await admin.clickOrder();
    await admin.page.waitForURL(/\/orders\/\d+/);
    orders.fijarOrden({ numero, url: admin.page.url() });
    panel.fijarPago(await admin.getIdDePago());
    return numero;
  } finally {
    await admin.page.close();
  }
}

/** Reembolso total desde el admin de Shopify (para los casos que parten de una orden ya reembolsada). */
export async function reembolsarOrdenTotalmente(orders: ShopifyOrdersPage) {
  await orders.goto();
  await orders.clickOrder();
  await orders.clickReembolsar();
  await orders.fillMontoReembolso(process.env.ORDER_TOTAL_AMOUNT || '');
  await orders.clickConfirmarReembolso();
}

/** Casos que solo prueban que Shopify no deje confirmar un importe invalido: no reembolsan ni gastan la orden. */
const SOLO_VALIDA_IMPORTE = /no puede superar el total pagado|monto mayor al total|monto en cero|monto vac[ií]o o en cero/i;

/**
 * Deja lista la orden que necesita el caso en curso segun su spec y su titulo:
 *  - Validaciones de importe (E07-TC-003, E09-TC-003/004, E10-TC-003/004): una orden pagada en dias anteriores, la mas
 *    reciente. No la modifican, asi que varios casos usan la misma.
 *  - E2E_08 y E2E_09 (despues de 5 min): una orden pagada en dias anteriores, la mas vieja de las que siguen dentro de
 *    los 14 dias. Ya paso la ventana de 5 minutos, asi que no hace falta pagar ni esperar. Cada caso gasta la suya.
 *  - E2E_07 y E2E_10 (dentro de 5 min): orden recien pagada, sin esperar el "Confirmado" de Mach.
 *  - "ya reembolsada" / "nuevamente": ademas se reembolsa por completo.
 *  - Ventana de 14 dias: la busca el propio caso (una orden de mas de 15 dias).
 * Si no quedan ordenes de dias anteriores se crea una, y para E2E_08 y E2E_09 se espera REEMBOLSO_ESPERA_5MIN_S (300 s).
 */
export async function prepararOrdenParaReembolso(orders: ShopifyOrdersPage, panel: PanelMachTransaccionesPage, testInfo: TestInfo) {
  const page = orders.page;
  const titulo = testInfo.title;
  if (/14 d[ií]as/i.test(titulo)) return;
  const soloValida = SOLO_VALIDA_IMPORTE.test(titulo);
  const despuesDe5Min = /E2E_0[89]_/.test(testInfo.file);

  if (soloValida || despuesDe5Min) {
    const orden = await orders.buscarOrdenPagadaConMach({
      // 12 dias: margen sobre los 14 de Mach. Hasta hace 12 horas: margen de sobra sobre los 5 minutos, con cualquier huso.
      desde: fechaHaceHoras(12 * 24),
      antesDe: fechaHaceHoras(12),
      monto: process.env.ORDER_TOTAL_AMOUNT || undefined,
      masViejaPrimero: !soloValida,
    });
    if (orden) {
      orders.fijarOrden(orden);
      panel.fijarPago(await orders.getIdDePago());
      testInfo.annotations.push({ type: 'orden', description: orden.numero });
      if (/ya reembolsada|nuevamente/i.test(titulo)) await reembolsarOrdenTotalmente(orders);
      return;
    }
    console.log('[ordenes] No quedan ordenes pagadas de dias anteriores: se crea una nueva.');
  }

  if (!soloValida && !despuesDe5Min) {
    testInfo.annotations.push({ type: 'orden', description: await crearOrdenRecienPagadaConMach(orders, panel) });
    if (/ya reembolsada|nuevamente/i.test(titulo)) await reembolsarOrdenTotalmente(orders);
    return;
  }

  await crearOrdenPagadaConMach(page, panel);
  if (despuesDe5Min && !soloValida) {
    await page.waitForTimeout(Number(process.env.REEMBOLSO_ESPERA_5MIN_S || 300) * 1000);
  }
  if (/ya reembolsada|nuevamente/i.test(titulo)) await reembolsarOrdenTotalmente(orders);
}
