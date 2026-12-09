import { Page, Locator } from '@playwright/test';

/** Estados finales de una transaccion en el Historial: mientras no llegue a uno, sigue pendiente. */
const ESTADOS_FINALES = /Confirmado|Expirado|Fallido|COMPLETED|Rechazado|Cancelado/i;

/**
 * Page object de PanelMachTransacciones (Commerce).
 * URL: https://pay-staging.somosmach.com/payments (Historial de transacciones)
 *
 * Prioridad: data-test -> test-id -> id -> getByRole -> name
 * - La app (Angular Material) no expone data-test ni test-id.
 * - Ids descartados: mat-input-N, mat-select-N, mat-tab-link-N los genera Angular Material
 *   en runtime según el orden de render.
 * - Sin role="heading" en el título y sin role="switch" en el selector de ambiente: se anclan
 *   a los componentes propios de la app (<app-payments-list-container>, <app-test-mode-slider>),
 *   que son estables (nombres de componentes, no hashes).
 * - La tabla es un mat-table con roles row/cell, así que las filas se toman por getByRole('row').
 *
 * Verificado contra el panel staging en modo Pruebas el 2026-11-26.
 * Los botones "Completar/Fallar pagos pendientes" solo se renderizan cuando hay al menos una
 * transacción Pendiente; al resolverse, desaparecen (no hay diálogo de confirmación).
 */
export class PanelMachTransaccionesPage {
  readonly page: Page;

  /** Título de la pantalla 'Historial de transacciones' del Panel Mach */
  readonly pageTitle: Locator;
  /** Switch para cambiar el Panel Mach a modo Pruebas */
  readonly pruebasSwitch: Locator;
  /** Botón 'Actualizar' del Historial de transacciones */
  readonly actualizarButton: Locator;
  /** Botón 'Completar pagos pendientes' del Panel Mach */
  readonly completarPagosPendientesButton: Locator;
  /** Botón 'Fallar pagos pendientes' del Panel Mach */
  readonly fallarPagosPendientesButton: Locator;
  /** Botón para reenviar manualmente el webhook de una transacción */
  readonly reenviarWebhookButton: Locator;
  /** Texto que muestra el estado de la transacción (Pendiente, Confirmado, Expirado, fallido) en el Historial */
  readonly estadoTransaccionText: Locator;
  /** Texto que muestra el historial de devolución (reembolso o reversa) asociado a una transacción */
  readonly historialDevolucionText: Locator;
  /** Fila de la transacción 'Compra desde Shopify' listada en el Historial de transacciones */
  readonly transaccionRow: Locator;
  /** Botón 'Ver detalle' de la fila de la transacción (solo visible con hover) */
  readonly verDetalleButton: Locator;
  /** Título 'Historial de devoluciones' en el detalle de pago */
  readonly historialDevolucionTitle: Locator;

  constructor(page: Page) {
    this.page = page;

    // Sin heading: el <span class="text-2xl"> del contenedor de la lista. El mismo texto
    // aparece en el menú lateral y en el breadcrumb, por eso se ancla al componente.
    this.pageTitle = page.locator('app-payments-list-container').getByText('Historial de transacciones', { exact: true });
    // <app-test-mode-slider>: dos <span> "Productivo" / "Pruebas" sin rol; se clickea el texto.
    this.pruebasSwitch = page.locator('app-test-mode-slider').getByText('Pruebas', { exact: true });
    // getByRole: el mat-icon "autorenew" es aria-hidden, el nombre accesible queda "Actualizar".
    this.actualizarButton = page.getByRole('button', { name: 'Actualizar', exact: true });
    this.completarPagosPendientesButton = page.getByRole('button', { name: 'Completar pagos pendientes', exact: true });
    this.fallarPagosPendientesButton = page.getByRole('button', { name: 'Fallar pagos pendientes', exact: true });
    // ATENCIÓN: al 2026-11-26 el Panel Mach staging NO ofrece reenvío manual de webhooks
    // (ni en Historial, ni en el detalle de pago, ni en Configuraciones > Para desarrolladores > Webhooks).
    // Se deja el locator por nombre para cuando exista; el caso que lo usa (MA-02 TC-004) está en fixme.
    this.reenviarWebhookButton = page.getByRole('button', { name: /reenviar/i });
    // Última "Compra desde Shopify" (la lista está ordenada por fecha descendente).
    // El panel de staging es compartido: puede haber compras de otras personas arriba de la lista. Por eso se busca la
    // ultima compra con el monto de los tests (ORDER_TOTAL_AMOUNT, que el panel muestra como $1.131).
    const monto = Number(process.env.ORDER_TOTAL_AMOUNT);
    const filas = page.getByRole('row').filter({ hasText: 'Compra desde Shopify' });
    this.transaccionRow = (monto ? filas.filter({ hasText: '$' + monto.toLocaleString('es-CL') }) : filas).first();
    // <app-payment-status> renderiza el estado: Pendiente / Confirmado / Expirado / Fallido / Cancelado.
    this.estadoTransaccionText = this.transaccionRow.locator('app-payment-status');
    this.verDetalleButton = this.transaccionRow.getByRole('button', { name: 'Ver detalle' });
    // Detalle de pago (/payments/<id>): sección "Historial de devoluciones" (h4, sin rol heading accesible propio).
    this.historialDevolucionTitle = page.locator('app-payment-detail-container h4', { hasText: 'Historial de devoluciones' });
    // Contenido que sigue al título. PENDIENTE de verificar con una devolución real: al 2026-11-26
    // no había ninguna devolución en el sandbox, así que solo se pudo ver la sección vacía.
    this.historialDevolucionText = page.locator('app-payment-detail-container h4:has-text("Historial de devoluciones") ~ *');
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_PANEL_MACH_TRANSACCIONES_URL || '');
    await this.pageTitle.waitFor({ state: 'visible' });
  }

  /**
   * Deja el panel en modo Pruebas. Es idempotente: el slider es un toggle y un clic con Pruebas ya activo lo pasaria
   * a Productivo, donde no estan las transacciones de los tests.
   */
  async clickPruebasSwitch() {
    await this.asegurarModoPruebas();
    // Al cambiar de ambiente la lista se recarga: hasta que lo haga se ve la de Productivo y una lectura inmediata
    // devolveria transacciones que no son de las pruebas.
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.clickActualizar();
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  /** El ambiente activo es el <span> en negrita del slider. Solo togglea si hace falta. */
  async asegurarModoPruebas() {
    const activo = await this.pruebasSwitch.locator('xpath=..').getAttribute('class');
    if (!activo?.includes('font-bold')) {
      await this.pruebasSwitch.click();
      await this.page.waitForTimeout(2000);
      await this.pageTitle.waitFor({ state: 'visible' });
    }
  }

  async clickActualizar() {
    await this.actualizarButton.click();
  }

  /** El panel solo actua sobre lo que ya cargo: se actualiza la lista para incluir los pagos recien creados. */
  async clickCompletarPagosPendientes() {
    await this.clickActualizar();
    await this.completarPagosPendientesButton.click();
  }

  async clickFallarPagosPendientes() {
    await this.clickActualizar();
    await this.fallarPagosPendientesButton.click();
  }

  /** El boton Reenviar vive en el detalle de la transaccion: si no esta a la vista, se abre el detalle. */
  async clickReenviarWebhook() {
    if (!(await this.reenviarWebhookButton.first().isVisible())) await this.abrirDetalleTransaccion();
    await this.reenviarWebhookButton.first().click();
  }

  /** Lee el estado de la ultima transaccion tal cual esta ahora (el texto trae el nombre del icono: "watch_later Expirado"). */
  async leerEstadoTransaccion(): Promise<string> {
    return this.estadoTransaccionText
      .inputValue()
      .catch(async () => (await this.estadoTransaccionText.textContent()) ?? '');
  }

  /**
   * Estado de la ultima transaccion, esperando a que sea uno final. Mach aplica los cambios (completar, fallar,
   * expirar) de forma asincrona, y los specs leen el estado justo despues de la accion: se refresca con
   * "Actualizar" hasta que deje de estar pendiente. Si no llega, devuelve el ultimo estado leido para que falle
   * el expect con un mensaje util. Espera como maximo PANEL_MACH_ESTADO_TIMEOUT_S segundos (por defecto 600:
   * el vencimiento de un pago sin resolver tarda varios minutos).
   */
  async getEstadoTransaccion(): Promise<string> {
    // Con MACH_EXPIRACION_MIN (minutos que tarda Mach en expirar un pago) se espera ese tiempo mas un margen.
    const porExpiracion = process.env.MACH_EXPIRACION_MIN ? Number(process.env.MACH_EXPIRACION_MIN) * 60 + 120 : 0;
    const fin = Date.now() + Number(process.env.PANEL_MACH_ESTADO_TIMEOUT_S || porExpiracion || 600) * 1000;
    let estado = await this.leerEstadoTransaccion();
    while (!ESTADOS_FINALES.test(estado) && Date.now() < fin) {
      await this.page.waitForTimeout(3000);
      await this.clickActualizar();
      estado = await this.leerEstadoTransaccion();
    }
    return estado;
  }

  /** El Historial de devoluciones esta en el detalle de la transaccion: si no esta abierto, se abre el de la ultima compra. */
  async getHistorialDevolucion(): Promise<string> {
    if (!(await this.page.getByRole('heading', { name: 'Historial de devoluciones' }).isVisible())) {
      await this.abrirDetalleTransaccion();
      await this.page.getByRole('heading', { name: 'Historial de devoluciones' }).waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
    }
    // Las devoluciones cargan un instante despues del encabezado: se espera a que la tabla traiga alguna fila.
    const leer = () => this.historialDevolucionText.allInnerTexts().then((t) => t.join('\n')).catch(() => '');
    let texto = await leer();
    // Mach registra el reembolso con algo de retraso respecto de Shopify ("No tienes devoluciones por ahora"):
    // se recarga el detalle cada tanto, hasta ~90 s.
    for (let i = 0; i < 18 && !/Completado|Fallido|Pendiente/i.test(texto); i++) {
      await this.page.waitForTimeout(5000);
      if (i % 2 === 1) {
        await this.page.reload().catch(() => {});
        await this.page.getByRole('heading', { name: 'Historial de devoluciones' }).waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
      }
      texto = await leer();
    }
    return texto;
  }

  async isTransaccionVisible(): Promise<boolean> {
    try {
      await this.transaccionRow.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Espera (refrescando con "Actualizar") hasta que la última "Compra desde Shopify" tenga el estado dado.
   * Los cambios de estado los aplica el backend de Mach en forma asíncrona.
   */
  async esperarEstadoTransaccion(estado: string, timeoutMs = 60_000) {
    const fin = Date.now() + timeoutMs;
    while (Date.now() < fin) {
      if ((await this.getEstadoTransaccion().catch(() => '')).includes(estado)) return;
      await this.clickActualizar();
      await this.page.waitForTimeout(3000);
    }
    throw new Error(`La transacción no llegó al estado "${estado}" en ${timeoutMs / 1000}s`);
  }

  /** Abre el detalle de la última "Compra desde Shopify" (el botón solo aparece con hover). */
  async abrirDetalleTransaccion() {
    await this.transaccionRow.hover();
    await this.verDetalleButton.click();
    await this.historialDevolucionTitle.waitFor({ state: 'visible' });
  }
}
