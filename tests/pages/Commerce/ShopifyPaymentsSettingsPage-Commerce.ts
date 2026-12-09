import { Page, Locator } from '@playwright/test';

/**
 * Page object de ShopifyPaymentsSettings (Commerce).
 *
 * Configuracion > Pagos del admin de Shopify (web components con shadow DOM, ids de React). getByRole.
 * Verificado en dic 2026 sobre Mach stage ya activo, y sobre otro proveedor en estado Instalada.
 * En la UI real activar el modo de prueba y activar el medio de pago es UN solo click (boton Activar
 * de la seccion Modo de prueba): modoDePruebaToggle y activarButton apuntan al mismo boton.
 */
export class ShopifyPaymentsSettingsPage {
  readonly page: Page;

  /** Título de la pantalla Configuración → Pagos del admin de Shopify */
  readonly pageTitle: Locator;
  /** Enlace o sección del medio de pago Mach dentro de Configuración → Pagos */
  readonly machPaymentMethodLink: Locator;
  /** Interruptor 'Modo de prueba' (Test mode) del medio de pago Mach */
  readonly modoDePruebaToggle: Locator;
  /** Botón 'Activar' para habilitar el medio de pago Mach */
  readonly activarButton: Locator;
  /** Indicador de que el medio de pago Mach quedó activo */
  readonly machActivoMessage: Locator;

  constructor(page: Page) {
    this.page = page;

    // Titulo Pagos de Configuracion
    this.pageTitle = page.getByRole('heading', { name: 'Pagos', level: 1 });
    // Proveedor Mach stage dentro de Proveedores de pagos adicionales. Es un button, no un link
    this.machPaymentMethodLink = page.getByRole('button', { name: 'Mach stage', exact: true });
    // Boton de la seccion Modo de prueba del proveedor: dice Activar si esta Instalada y Desactivar si ya esta activa (unico en la pantalla)
    this.modoDePruebaToggle = page.getByRole('button', { name: /^(Activar|Desactivar)$/ });
    // Activar: mismo boton que el anterior (ver cabecera); despues de pulsarlo pasa a llamarse Desactivar
    this.activarButton = page.getByRole('button', { name: 'Activar', exact: true });
    // Indicador Activa junto al titulo del proveedor
    this.machActivoMessage = page.getByText('Activa', { exact: true });
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_SHOPIFY_PAYMENTS_SETTINGS_URL || '');
    await this.pageTitle.waitFor({ state: 'visible' });
  }

  async clickMachPaymentMethod() {
    await this.machPaymentMethodLink.click();
  }

  /**
   * En la UI de Shopify activar el modo de prueba y activar el medio de pago son el mismo click del boton
   * Activar de la seccion Modo de prueba. Si el proveedor ya esta activo el boton dice Desactivar y no se
   * toca, para no apagarlo.
   */
  async toggleModoDePrueba() {
    await this.modoDePruebaToggle.waitFor({ state: 'visible' });
    if (await this.activarButton.isVisible()) await this.activarButton.click();
  }

  async clickActivar() {
    // Ya quedo activado con el click anterior; si por algun motivo no, se activa ahora.
    if (await this.activarButton.isVisible()) await this.activarButton.click();
    // Si Shopify dejo cambios sin guardar, se guardan.
    const guardar = this.page.getByRole('button', { name: 'Guardar', exact: true });
    if ((await guardar.isVisible()) && (await guardar.isEnabled())) await guardar.click();
  }

  async isMachActivoVisible(): Promise<boolean> {
    try {
      await this.machActivoMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }
}
