import { Page, Locator } from '@playwright/test';

/**
 * Page object de ShopifyOrders (Commerce).
 *
 * Admin de Shopify (admin.shopify.com): usa web components de Polaris con shadow DOM y ids generados
 * por React (:r6b:), asi que se descartan los ids. No hay data-test ni test-id: se usa getByRole, que
 * atraviesa el shadow DOM. Verificado contra la tienda de staging (dic 2026, admin en espanol).
 */
export class ShopifyOrdersPage {
  readonly page: Page;

  /** Tabla o listado de Pedidos en el admin de Shopify */
  readonly ordersTable: Locator;
  /** Enlace a una orden específica dentro del listado de Pedidos */
  readonly orderLink: Locator;
  /** Botón 'Reembolsar' dentro del detalle de la orden */
  readonly reembolsarButton: Locator;
  /** Campo de monto a reembolsar del formulario de reembolso */
  readonly montoReembolsoInput: Locator;
  /** Botón de confirmación del reembolso dentro del formulario */
  readonly confirmarReembolsoButton: Locator;
  /** Texto que muestra el estado de pago de la orden (Pagado, Pago pendiente, Reembolsado, Reembolsado parcialmente, fallido) */
  readonly paymentStatusText: Locator;
  /** Texto que muestra el método de pago utilizado en el detalle de la orden */
  readonly metodoPagoText: Locator;
  /** Mensaje de error de validación del formulario de reembolso */
  readonly reembolsoErrorMessage: Locator;
  /** Mensaje o indicador de que el acceso a la sección de Pedidos o a la acción de reembolso está restringido */
  readonly accesoRestringidoMessage: Locator;

  constructor(page: Page) {
    this.page = page;

    // Tabla del listado de Pedidos (es la unica de la pantalla)
    this.ordersTable = page.getByRole('table');
    // Link del pedido mas reciente: el listado viene ordenado por fecha descendente y los specs siempre abren el ultimo. El nombre es el numero (#1014)
    this.orderLink = page.getByRole('table').getByRole('link', { name: /^#\d+$/ }).first();
    // Boton Reembolsar del encabezado del detalle del pedido
    this.reembolsarButton = page.getByRole('button', { name: 'Reembolsar', exact: true });
    // Importe de reembolso manual (pantalla /orders/<id>/refund)
    this.montoReembolsoInput = page.getByRole('textbox', { name: 'Introduce el importe de reembolso manual' });
    // Boton de confirmar: su nombre lleva el monto (Reembolsar $ 869) y queda deshabilitado con monto 0 o mayor al disponible
    this.confirmarReembolsoButton = page.getByRole('button', { name: /^Reembolsar [$]/ });
    // Primer badge del encabezado (slot accessory): estado de pago. El segundo es el de preparacion (No preparado). Su texto es Pagado, Pago pendiente, Reembolsado...
    this.paymentStatusText = page.locator('[slot="accessory"]').getByRole('img').first();
    // Entrada de la cronologia del pago (Se proceso un pago por 869 $ CLP en Mach stage). Carga ~5 s despues del resto; ademas hay entradas No se pudo procesar de intentos fallidos, por eso se filtra por Se proceso
    this.metodoPagoText = page.getByRole('button', { name: /Se procesó un pago por .* en Mach/ });
    // Error de validacion bajo el campo de importe (No se puede reembolsar mas de $ 869)
    this.reembolsoErrorMessage = page.getByText(/No se puede reembolsar más de/);
    // SIN VERIFICAR: hace falta un usuario de staff sin permiso sobre pedidos (COMMERCE_STAFF_NO_PERMISSION_*, vacios en el .env) para ver la pantalla de acceso restringido y copiar su texto
    this.accesoRestringidoMessage = page.locator('[data-nexus-qa-completar-este-locator]');
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_SHOPIFY_ORDERS_URL || '');
    await this.ordersTable.waitFor({ state: 'visible' });
  }

  /** Numero (#1034) del pedido mas reciente del listado; sirve para comprobar si se creo o no un pedido nuevo. */
  async getUltimoPedidoNumero(): Promise<string> {
    return ((await this.orderLink.textContent()) ?? '').trim();
  }

  async clickOrder() {
    await this.orderLink.click();
  }

  async clickReembolsar() {
    await this.reembolsarButton.click();
  }

  async fillMontoReembolso(monto: string) {
    await this.montoReembolsoInput.fill(monto);
    // Shopify valida el importe al salir del campo.
    await this.montoReembolsoInput.press('Tab');
  }

  /**
   * Con importe vacio, en cero o mayor al disponible Shopify deja el boton deshabilitado y no deja confirmar:
   * ahi no hay nada que clickear (un click esperaria hasta el timeout) y el rechazo lo informa
   * isReembolsoErrorVisible().
   */
  async clickConfirmarReembolso() {
    if (await this.confirmarReembolsoButton.isDisabled()) return;
    await this.confirmarReembolsoButton.click();
    // El reembolso de un medio de pago externo (Mach) lo aplica la app de forma asincrona: Shopify vuelve al pedido
    // todavia como Pagado. Se recarga hasta que cambie el estado (hasta REEMBOLSO_ESPERA_S, 120 s por defecto).
    await this.page.waitForURL((u) => !u.pathname.endsWith('/refund'), { timeout: 30_000 }).catch(() => {});
    const fin = Date.now() + Number(process.env.REEMBOLSO_ESPERA_S || 120) * 1000;
    while (Date.now() < fin) {
      const estado = (await this.paymentStatusText.textContent({ timeout: 5000 }).catch(() => '')) ?? '';
      if (estado && !/^s*Pagados*$/.test(estado)) return;
      await this.page.waitForTimeout(5000);
      await this.page.reload();
    }
  }

  /** Recarga el pedido hasta que el estado de pago contenga el texto esperado (el reembolso de Mach es asincrono). */
  async esperarEstadoPago(texto: string, segundos = Number(process.env.REEMBOLSO_ESPERA_S || 120)): Promise<string> {
    const fin = Date.now() + segundos * 1000;
    let estado = await this.getPaymentStatusText();
    while (!estado.includes(texto) && Date.now() < fin) {
      await this.page.waitForTimeout(5000);
      await this.page.reload();
      estado = await this.getPaymentStatusText();
    }
    return estado;
  }

  async getPaymentStatusText(): Promise<string> {
    return this.paymentStatusText
      .inputValue()
      .catch(async () => (await this.paymentStatusText.textContent()) ?? '');
  }

  async getMetodoPagoText(): Promise<string> {
    return this.metodoPagoText
      .inputValue()
      .catch(async () => (await this.metodoPagoText.textContent()) ?? '');
  }

  async isReembolsarButtonVisible(): Promise<boolean> {
    try {
      await this.reembolsarButton.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Hay error si Shopify muestra el mensaje (No se puede reembolsar mas de $ N) o, cuando no muestra ninguno
   * (importe vacio o en cero), si el boton de confirmar sigue deshabilitado.
   */
  async isReembolsoErrorVisible(): Promise<boolean> {
    try {
      await this.reembolsoErrorMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return this.confirmarReembolsoButton.isDisabled().catch(() => false);
    }
  }

  async isAccesoRestringidoVisible(): Promise<boolean> {
    try {
      await this.accesoRestringidoMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }
}
