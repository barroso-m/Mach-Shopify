import { Page, Locator } from '@playwright/test';

/**
 * Page object de ShopifyCheckout (Commerce).
 *
 * Checkout de Shopify (mach-stage.myshopify.com/checkouts/cn/...), en ingles (locale en-cl). Sin data-test
 * ni test-id; los ids son generados (SelectPS33_...). Se usa getByRole. Verificado en dic 2026.
 *
 * COMMERCE_SHOPIFY_CHECKOUT_URL es la portada de la tienda, no un checkout, y los specs no arman el carrito,
 * asi que este page object lo hace solo:
 *  - goto() vacia el carrito, agrega 1 unidad de COMMERCE_CHECKOUT_PRODUCT_HANDLE (permalink /cart/<variante>:1)
 *    y completa el comprador y la direccion de entrega, que Shopify exige antes de pagar.
 *  - Los clicks abren el checkout si todavia no estamos en uno (varios specs arrancan directo en
 *    clickMachPaymentOption()).
 *  - clickCompletarCompra() completa la tarjeta del Test Payment Gateway (numero 1 = aprobada).
 */
const COMPRADOR = {
  nombre: 'QA',
  apellido: 'Automation',
  direccion: 'Av. Siempre Viva 742',
  ciudad: 'Santiago',
  region: 'Santiago Metropolitan',
};
// Test Payment Gateway de Shopify: 1 simula una transaccion aprobada, 2 rechazada y 3 una falla del gateway.
const TARJETA_DE_PRUEBA = { numero: '1', vencimiento: '12/30', cvv: '123', titular: 'QA Automation' };

/** Lo que se lee del objeto global que Shopify deja en la pagina del producto. */
type VentanaDeLaTienda = Window & { ShopifyAnalytics?: { meta?: { product?: { variants?: { id?: number }[] } } } };

export class ShopifyCheckoutPage {
  readonly page: Page;

  /** Opción de medio de pago Mach dentro del checkout de la tienda */
  readonly machPaymentOption: Locator;
  /** Botón 'Pay now' del checkout */
  readonly payNowButton: Locator;
  /** Opción de un medio de pago alternativo distinto a Mach en el checkout */
  readonly alternativePaymentOption: Locator;
  /** Botón para completar la compra con el medio de pago seleccionado */
  readonly completarCompraButton: Locator;
  /** Mensaje o título de la Thank you page tras completar la compra */
  readonly thankYouMessage: Locator;

  /** Email del comprador */
  readonly emailInput: Locator;
  /** Nombre del comprador */
  readonly firstNameInput: Locator;
  /** Apellido del comprador */
  readonly lastNameInput: Locator;
  /** Dirección de entrega */
  readonly addressInput: Locator;
  /** Ciudad de entrega */
  readonly cityInput: Locator;
  /** Región de entrega */
  readonly regionSelect: Locator;
  /** Número de la tarjeta (iframe del Test Payment Gateway) */
  readonly cardNumberInput: Locator;
  /** Vencimiento de la tarjeta (iframe) */
  readonly cardExpiryInput: Locator;
  /** Código de seguridad de la tarjeta (iframe) */
  readonly cardCvvInput: Locator;
  /** Titular de la tarjeta (iframe) */
  readonly cardNameInput: Locator;

  constructor(page: Page) {
    this.page = page;

    this.machPaymentOption = page.getByRole('radio', { name: 'MACHBANK de Bci stage' });
    // El nombre lleva el monto (Pay now $869)
    this.payNowButton = page.getByRole('button', { name: /^Pay now/ });
    this.alternativePaymentOption = page.getByRole('radio', { name: 'Credit card' });
    // Completar la compra es el mismo boton Pay now
    this.completarCompraButton = page.getByRole('button', { name: /^Pay now/ });
    // Thank you page (tarjeta) o, al volver de Mach, el detalle del pedido en la cuenta del comprador (Order #1018 / Confirmed)
    this.thankYouMessage = page.getByRole('heading', { name: /Thank you|Your order is confirmed|^Order #\d+$/i }).first();

    this.emailInput = page.getByRole('textbox', { name: 'Email or mobile phone number' });
    // .first(): con facturacion distinta hay un segundo formulario con los mismos campos; el de entrega va primero
    this.firstNameInput = page.getByRole('textbox', { name: 'First name (optional)' }).first();
    this.lastNameInput = page.getByRole('textbox', { name: 'Last name' }).first();
    this.addressInput = page.getByRole('textbox', { name: 'Address' }).first();
    this.cityInput = page.getByRole('textbox', { name: 'City' }).first();
    // exact: 'Country/Region' tambien contiene la palabra Region
    this.regionSelect = page.getByRole('combobox', { name: 'Region', exact: true }).first();
    // Tarjeta: cada campo es un iframe titulado con su nombre, con un unico textbox adentro
    this.cardNumberInput = page.frameLocator('iframe[title="Card number"]').getByRole('textbox');
    this.cardExpiryInput = page.frameLocator('iframe[title^="Expiration date"]').getByRole('textbox');
    this.cardCvvInput = page.frameLocator('iframe[title="Security code"]').getByRole('textbox');
    this.cardNameInput = page.frameLocator('iframe[title="Name on card"]').getByRole('textbox');
  }

  /** Arma un carrito nuevo con 1 unidad del producto de los tests, abre el checkout y completa el comprador. */
  async goto() {
    const urlTienda = process.env.COMMERCE_SHOPIFY_CHECKOUT_URL || '';
    const handle = process.env.COMMERCE_CHECKOUT_PRODUCT_HANDLE;
    if (!handle) {
      // Sin producto configurado se respeta la URL tal cual (tiene que ser un checkout o un permalink de carrito).
      await this.page.goto(urlTienda);
    } else {
      const base = new URL(urlTienda).origin;
      // Los endpoints JSON de la tienda (/products/x.js, /cart/clear.js) responden 429 cuando se corren muchos checkouts
      // seguidos: el id de la variante se lee de la propia pagina del producto, que no se limita.
      await this.page.goto(`${base}/products/${handle}`);
      await this.pasarContrasenaDeLaTienda();
      // ShopifyAnalytics y el formulario se cargan despues del DOM: se espera a que alguno tenga el id.
      const leerVariante = () =>
        document.querySelector<HTMLInputElement>('form[action*="/cart/add"] [name="id"]')?.value ||
        (window as VentanaDeLaTienda).ShopifyAnalytics?.meta?.product?.variants?.[0]?.id;
      await this.page.waitForFunction(leerVariante, undefined, { timeout: 20_000 }).catch(() => {});
      const variante = await this.page.evaluate(leerVariante);
      if (!variante) throw new Error(`No se encontro la variante del producto ${handle} en su pagina.`);
      // Se vacia el carrito: sin esto, cada goto() sumaria otra unidad y el total dejaria de ser ORDER_TOTAL_AMOUNT.
      await this.page.goto(`${base}/cart/clear`);
      await this.page.goto(`${base}/cart/${variante}:1`);
    }
    await this.payNowButton.waitFor({ state: 'visible', timeout: 45_000 });
    await this.completarDatosDelComprador();
  }

  /** La tienda de staging esta en modo privado: si pide la contrasena, se pasa. */
  private async pasarContrasenaDeLaTienda() {
    if (!new URL(this.page.url()).pathname.startsWith('/password')) return;
    const clave = process.env.COMMERCE_SHOPIFY_STORE_PASSWORD;
    if (!clave) throw new Error('La tienda pide contraseña y falta COMMERCE_SHOPIFY_STORE_PASSWORD en el .env.');
    await this.page.locator('input[name="password"]').fill(clave);
    await this.page.locator('form[action*="password"] button[type="submit"]').click();
    await this.page.waitForURL((u) => !u.pathname.startsWith('/password'));
  }

  /** Shopify no deja pagar sin email ni direccion de entrega. */
  async completarDatosDelComprador() {
    await this.emailInput.fill(process.env.COMMERCE_BUYER_EMAIL || '');
    await this.firstNameInput.fill(COMPRADOR.nombre);
    await this.lastNameInput.fill(COMPRADOR.apellido);
    await this.addressInput.fill(COMPRADOR.direccion);
    // Cierra las sugerencias de direccion que tapan el resto del formulario.
    await this.page.keyboard.press('Escape');
    await this.cityInput.fill(COMPRADOR.ciudad);
    await this.regionSelect.selectOption({ label: COMPRADOR.region });
    // Tras un primer pago Shopify recuerda 'Use a different billing address', que pide otro formulario: se vuelve a la misma.
    const mismaFacturacion = this.page.getByRole('radio', { name: 'Same as shipping address' });
    if ((await mismaFacturacion.count()) && !(await mismaFacturacion.isChecked())) await mismaFacturacion.check();
    // Al completar la direccion Shopify recalcula envio e impuestos.
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  /** Datos de la tarjeta de prueba (solo aparecen con Credit card seleccionado). */
  async completarTarjetaDePrueba() {
    await this.cardNumberInput.fill(TARJETA_DE_PRUEBA.numero);
    await this.cardExpiryInput.fill(TARJETA_DE_PRUEBA.vencimiento);
    await this.cardCvvInput.fill(TARJETA_DE_PRUEBA.cvv);
    await this.cardNameInput.fill(TARJETA_DE_PRUEBA.titular);
  }

  /** Varios specs arrancan directo en el click del medio de pago: si no hay checkout abierto, se abre. */
  private async asegurarCheckout() {
    if (!new URL(this.page.url()).pathname.includes('/checkouts/')) await this.goto();
  }

  async clickMachPaymentOption() {
    await this.asegurarCheckout();
    await this.machPaymentOption.click();
  }

  async clickPayNow() {
    await this.asegurarCheckout();
    await this.payNowButton.click();
  }

  async clickAlternativePaymentOption() {
    await this.asegurarCheckout();
    // Sin Mach, la tarjeta es el único medio: el checkout la muestra elegida, sin opciones para tocar (2026-12-29).
    if (await this.esTarjetaElUnicoMedio()) return;
    await this.alternativePaymentOption.click();
  }

  /** true si el checkout muestra los campos de tarjeta sin el radio "Credit card" (no hay otro medio para elegir). */
  private async esTarjetaElUnicoMedio(): Promise<boolean> {
    const fin = Date.now() + 20_000;
    while (Date.now() < fin) {
      if (await this.alternativePaymentOption.isVisible()) return false;
      if (await this.cardNumberInput.isVisible().catch(() => false)) return true;
      await this.page.waitForTimeout(500);
    }
    return false;
  }

  async clickCompletarCompra() {
    await this.asegurarCheckout();
    // Con Credit card elegida hay que cargar la tarjeta; sus iframes tardan unos segundos en aparecer.
    if ((await this.esTarjetaElUnicoMedio()) || (await this.alternativePaymentOption.isChecked())) {
      await this.cardNumberInput.waitFor({ state: 'visible', timeout: 15_000 });
      await this.completarTarjetaDePrueba();
    }
    await this.completarCompraButton.click();
  }

  async isMachPaymentOptionVisible(): Promise<boolean> {
    try {
      await this.machPaymentOption.waitFor({ state: 'visible', timeout: 20_000 });
      return true;
    } catch {
      return false;
    }
  }

  async isThankYouMessageVisible(): Promise<boolean> {
    try {
      // La Thank you page tarda unos segundos en cargar despues de pagar o de volver desde Mach.
      await this.thankYouMessage.waitFor({ state: 'visible', timeout: 20_000 });
      return true;
    } catch {
      return false;
    }
  }
}
