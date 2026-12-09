import { Page, Locator } from '@playwright/test';

/**
 * Page object de MachHostedCheckout (Commerce).
 *
 * Checkout hospedado de Mach (checkout-v2-sandbox.somosmach.com/payment/<id>/qr), Angular Material sin
 * data-test ni ids. Se usa texto y rol. Verificado en dic 2026.
 */
export class MachHostedCheckoutPage {
  readonly page: Page;

  /** Elemento identificativo de la página de pago hospedada de Mach (checkout.somosmach.com) */
  readonly paymentPageTitle: Locator;
  /** Botón para volver a la tienda desde el checkout hospedado de Mach */
  readonly volverATiendaButton: Locator;

  constructor(page: Page) {
    this.page = page;

    // Leyenda de la pagina de pago por QR
    this.paymentPageTitle = page.getByText('Abre tu app y escanea el código QR');
    // Boton Salir y volver a <comercio>: el nombre del comercio es dinamico, por eso regex. Tambien tiene el atributo appbacktocommerce
    this.volverATiendaButton = page.getByRole('button', { name: /Salir y volver a/ });
  }

  async isPaymentPageVisible(): Promise<boolean> {
    try {
      await this.paymentPageTitle.waitFor({ state: 'visible', timeout: 30_000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Tras confirmarse el pago, Mach redirige solo a la tienda (cuenta del comprador > pedido); el boton Salir y volver
   * se ofrece si esa redireccion no ocurre. Si la pestana no se actualizo (estuvo en segundo plano) se recarga cada 10 s.
   */
  async clickVolverATienda() {
    await this.page.bringToFront();
    // El checkout vive en somosmach.com y la pantalla de pago fallido en soymach.com: ambos son Mach.
    const salio = () => !/somosmach|soymach/.test(new URL(this.page.url()).hostname);
    const fin = Date.now() + 90_000;
    while (Date.now() < fin && !salio()) {
      if (await this.volverATiendaButton.isVisible()) {
        await this.volverATiendaButton.click();
        return;
      }
      // Con el pago fallido Mach no ofrece Salir y volver sino Reintentar pago, que lleva de vuelta al checkout.
      const reintentar = this.page.getByRole('link', { name: 'Reintentar pago' });
      if (await reintentar.isVisible()) {
        await reintentar.click();
        // continue-checkout (backend de Mach) redirige de vuelta al checkout de Shopify.
        await this.page.waitForURL((u) => !/somosmach|soymach/.test(u.hostname), { timeout: 30_000 }).catch(() => {});
        return;
      }
      // La pagina no se entera sola del pago cuando estuvo en segundo plano: recargarla la lleva a la tienda.
      await this.page.waitForTimeout(10_000);
      if (!salio() && !(await this.volverATiendaButton.isVisible())) {
        await this.page.reload().catch(() => {});
        // Hay que dejar que la pagina dibuje el boton o el link antes de volver a mirar, o se recarga sin ver nada.
        await this.page.waitForTimeout(4000);
      }
    }
  }
}
