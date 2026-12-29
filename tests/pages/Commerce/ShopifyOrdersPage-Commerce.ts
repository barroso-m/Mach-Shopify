import { Page, Locator } from '@playwright/test';

/** Orden del admin: numero visible (#1099) y URL de su detalle. */
export type OrdenShopify = { numero: string; url: string };

/** Fecha AAAA-MM-DD (UTC) de hace tantas horas. */
export const fechaHaceHoras = (horas: number): string => new Date(Date.now() - horas * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Page object de ShopifyOrders (Commerce).
 *
 * Admin de Shopify (admin.shopify.com): usa web components de Polaris con shadow DOM y ids generados
 * por React (:r6b:), asi que se descartan los ids. No hay data-test ni test-id: se usa getByRole, que
 * atraviesa el shadow DOM. Verificado contra la tienda de staging (dic 2026, admin en espanol).
 */
export class ShopifyOrdersPage {
  readonly page: Page;
  private ordenFijada?: OrdenShopify;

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

  constructor(page: Page) {
    this.page = page;

    // Tabla del listado de Pedidos (es la unica de la pantalla)
    this.ordersTable = page.getByRole('table');
    // Link del pedido mas reciente: el listado viene ordenado por fecha descendente y los specs siempre abren el ultimo. El nombre es el numero (#1014)
    this.orderLink = page
      .getByRole('table')
      .getByRole('link', { name: /^#\d+$/ })
      .first();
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
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_SHOPIFY_ORDERS_URL || '');
    await this.ordersTable.waitFor({ state: 'visible' });
  }

  /** Numero (#1034) del pedido mas reciente del listado; sirve para comprobar si se creo o no un pedido nuevo. */
  async getUltimoPedidoNumero(): Promise<string> {
    return ((await this.orderLink.textContent()) ?? '').trim();
  }

  /** Abre la orden del caso: la fijada con fijarOrden() si hay una; si no, la mas reciente del listado. */
  async clickOrder() {
    if (this.ordenFijada) {
      await this.page.goto(this.ordenFijada.url);
      await this.paymentStatusText.waitFor({ state: 'visible' });
      return;
    }
    await this.orderLink.click();
  }

  /** Desde aca, clickOrder() abre siempre esta orden en vez de la mas reciente. */
  fijarOrden(orden: OrdenShopify) {
    this.ordenFijada = orden;
  }

  /**
   * Abre la orden pagada con Mach mas reciente de las creadas hace mas de `dias` dias corridos (por defecto 15, para
   * quedar fuera de la ventana de reembolso de 14 dias). Devuelve su numero (#1073).
   */
  async abrirOrdenPagadaConMachDeHaceMasDe(dias = 15): Promise<string> {
    const orden = await this.buscarOrdenPagadaConMach({ antesDe: fechaHaceHoras(dias * 24) });
    if (!orden) throw new Error(`No hay ordenes pagadas con Mach, sin reembolsos, de hace mas de ${dias} dias.`);
    return orden.numero;
  }

  /**
   * Busca una orden pagada con Mach, sin reembolsos, creada en un rango de fechas, y la deja abierta. Usa la busqueda
   * del listado: financial_status:"paid" created_at:>=AAAA-MM-DD created_at:<AAAA-MM-DD (verificada el 2026-12-29).
   * Saltea las que no se pagaron con Mach, las que ya tienen un reembolso (aplicado o pendiente: con uno pendiente
   * Shopify la sigue mostrando "Pagado") y las que no son de `monto`. Devuelve null si ninguna sirve.
   */
  async buscarOrdenPagadaConMach(filtro: {
    /** Fecha AAAA-MM-DD: creadas antes de ese dia. */
    antesDe: string;
    /** Fecha AAAA-MM-DD: creadas desde ese dia. */
    desde?: string;
    /** Monto pagado exacto, sin separadores ("1131"). */
    monto?: string;
    /** true: empieza por la mas vieja del rango. */
    masViejaPrimero?: boolean;
    maxOrdenes?: number;
  }): Promise<OrdenShopify | null> {
    const url = new URL(process.env.COMMERCE_SHOPIFY_ORDERS_URL || 'https://admin.shopify.com/store/mach-stage/orders');
    url.searchParams.set(
      'query',
      `financial_status:"paid"${filtro.desde ? ` created_at:>=${filtro.desde}` : ''} created_at:<${filtro.antesDe}`,
    );
    await this.page.goto(url.toString());
    const enlaces = this.page.getByRole('table').getByRole('link', { name: /^#\d+$/ });
    // Sin resultados Shopify no dibuja la tabla.
    if (
      !(await enlaces
        .first()
        .waitFor({ state: 'visible', timeout: 20_000 })
        .then(
          () => true,
          () => false,
        ))
    ) {
      const { hostname } = new URL(this.page.url());
      if (hostname !== 'admin.shopify.com')
        throw new Error(`La sesión de Shopify venció (la búsqueda de pedidos terminó en ${hostname}). Renovarla con "npm run auth:login".`);
      console.log('[ordenes] La búsqueda de pedidos pagados no devolvió ninguno.');
      return null;
    }
    const candidatas: OrdenShopify[] = [];
    for (const enlace of await enlaces.all()) {
      candidatas.push({
        numero: ((await enlace.textContent()) ?? '').trim(),
        url: new URL((await enlace.getAttribute('href')) ?? '', 'https://admin.shopify.com').toString(),
      });
    }
    if (filtro.masViejaPrimero) candidatas.reverse();
    const descartadas: string[] = [];
    for (const orden of candidatas.slice(0, filtro.maxOrdenes ?? 10)) {
      await this.page.goto(orden.url);
      const motivo = await this.motivoDeDescarte(filtro.monto);
      if (!motivo) return orden;
      descartadas.push(`${orden.numero} (${motivo})`);
    }
    console.log(`[ordenes] Ninguna orden pagada del rango sirve: ${descartadas.join(', ')}.`);
    return null;
  }

  /** Por que la orden abierta no sirve para un caso de reembolso; undefined si sirve. */
  private async motivoDeDescarte(monto?: string): Promise<string | undefined> {
    // La cronologia (donde esta el pago) carga unos segundos despues que el resto del pedido.
    const conMach = await this.metodoPagoText
      .first()
      .waitFor({ state: 'visible', timeout: 20_000 })
      .then(
        () => true,
        () => false,
      );
    if (!conMach) return 'no se pago con Mach';
    // La busqueda de Shopify se actualiza con demora: puede listar como pagada una orden recien reembolsada.
    if (/reembolsado/i.test(await this.getPaymentStatusText())) return 'ya reembolsada';
    // El aviso de reembolso pendiente tarda en cargar. Sin el botón Reembolsar no queda nada por reembolsar.
    if (
      !(await this.reembolsarButton.waitFor({ state: 'visible', timeout: 10_000 }).then(
        () => true,
        () => false,
      ))
    )
      return 'sin botón Reembolsar';
    if (await this.hasReembolsoPendiente()) return 'reembolso pendiente';
    if (monto && (await this.getMontoPagado()) !== monto) return 'otro monto';
    return undefined;
  }

  /**
   * ID de pago de la orden abierta (25 caracteres), de la entrada "Se proceso un pago..." de la cronologia. Es el mismo
   * que guarda Mach en el pago, y el buscador del Panel Mach lo acepta (verificado el 2026-12-29 con #1099 y #1073).
   */
  async getIdDePago(): Promise<string> {
    const id = this.page
      .locator('dd')
      .filter({ hasText: /^\s*[A-Za-z0-9]{20,30}\s*$/ })
      .first();
    if (!(await id.isVisible())) await this.metodoPagoText.first().click();
    await id.waitFor({ state: 'visible', timeout: 15_000 });
    return ((await id.textContent()) ?? '').trim();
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
    return this.paymentStatusText.inputValue().catch(async () => (await this.paymentStatusText.textContent()) ?? '');
  }

  async getMetodoPagoText(): Promise<string> {
    return this.metodoPagoText.inputValue().catch(async () => (await this.metodoPagoText.textContent()) ?? '');
  }

  /** Monto cobrado con Mach, sin separadores ("1131"), leído de "Se procesó un pago por 1.131 $ CLP en Mach stage." */
  async getMontoPagado(): Promise<string> {
    const texto = await this.getMetodoPagoText();
    const monto = texto.match(/pago por ([\d.]+)/)?.[1]?.replace(/\./g, '');
    if (!monto) throw new Error(`No se pudo leer el monto pagado de "${texto.trim()}".`);
    return monto;
  }

  /** true si el pedido muestra un reembolso pendiente ("Tienes un reembolso pendiente de 831 $"). */
  async hasReembolsoPendiente(): Promise<boolean> {
    return this.page
      .getByText(/reembolso pendiente/i)
      .first()
      .isVisible()
      .catch(() => false);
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
}
