import { Page, Locator } from '@playwright/test';

/**
 * Page object de ShopifyApps (Commerce).
 *
 * Apps del admin de Shopify. Hay dos apps de Mach: PagoFacil (publica, mach-2) y mach-stage (la que se
 * reinstala desde el Dev Dashboard). Se usa mach-stage. getByRole; sin data-test ni ids estables.
 * Verificado en dic 2026. El boton Desinstalar del modal queda deshabilitado hasta elegir un motivo.
 */
export class ShopifyAppsPage {
  readonly page: Page;

  /** Enlace a la app de Mach dentro del listado de Apps instaladas del admin de Shopify */
  readonly machAppLink: Locator;
  /** Botón 'Desinstalar' dentro del detalle de la app Mach */
  readonly desinstalarButton: Locator;
  /** Botón de confirmación de la desinstalación dentro del modal de confirmación */
  readonly confirmarDesinstalarButton: Locator;
  /** Desplegable Motivo de desinstalación del modal: hay que elegir al menos uno para habilitar Desinstalar */
  readonly motivoDesinstalacionButton: Locator;
  /** Primer motivo de la lista (Probando varias apps) */
  readonly motivoOption: Locator;
  /** Título de la sección Apps del admin de Shopify */
  readonly pageTitle: Locator;

  constructor(page: Page) {
    this.page = page;

    // Link a la app mach-stage dentro de la tabla de Apps instaladas
    this.machAppLink = page.getByRole('table').getByRole('link', { name: 'mach-stage', exact: true });
    // Boton Desinstalar app del detalle de la app
    // <s-internal-button id="more-actions-uninstall-app">: Shopify lo repite en varios menús responsive con el mismo id
    // (5 elementos el 2026-12-28), así que se toma el visible.
    this.desinstalarButton = page.locator('#more-actions-uninstall-app:visible').first();
    // Confirmar dentro del modal Desinstalar mach-stage (deshabilitado hasta elegir un motivo)
    this.confirmarDesinstalarButton = page.getByRole('dialog', { name: /Desinstalar/ }).getByRole('button', { name: 'Desinstalar', exact: true });
    // Desplegable de motivos del modal de desinstalacion (verificado dic 2026)
    this.motivoDesinstalacionButton = page.getByRole('dialog', { name: /Desinstalar/ }).getByRole('button', { name: 'Selecciona todas las opciones que correspondan' });
    // Los motivos son checkboxes que aparecen en una lista fuera del dialogo
    this.motivoOption = page.getByRole('checkbox', { name: 'Probando varias apps' });
    // Titulo Apps (hay tambien un h2 Apps, por eso level 1)
    this.pageTitle = page.getByRole('heading', { name: 'Apps', level: 1 });
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_SHOPIFY_APPS_URL || '');
    await this.pageTitle.waitFor({ state: 'visible' });
  }

  async clickMachApp() {
    await this.machAppLink.click();
  }

  async clickDesinstalar() {
    await this.desinstalarButton.click();
  }

  /**
   * Desinstalar mach-stage ELIMINA sus datos de la tienda de staging, que es compartida, y reconectarla exige
   * pasar por el onboarding de la app. Por eso no se confirma a menos que se pida con ALLOW_APP_UNINSTALL=1.
   */
  async clickConfirmarDesinstalar() {
    if (process.env.ALLOW_APP_UNINSTALL !== '1') {
      throw new Error(
        'No se desinstala la app: borra los datos de mach-stage en la tienda de staging compartida y, hasta ' +
          'reconectarla con el onboarding, nadie puede pagar con Mach. Si se quiere hacer igual, correr con ALLOW_APP_UNINSTALL=1.',
      );
    }
    // Shopify deja Desinstalar deshabilitado hasta elegir un motivo.
    await this.motivoDesinstalacionButton.click();
    await this.motivoOption.check();
    // Se cierra la lista de motivos clickeando el titulo del modal.
    await this.page.getByRole('dialog', { name: /Desinstalar/ }).getByRole('heading', { name: /Desinstalar/ }).click();
    await this.confirmarDesinstalarButton.click();
  }

  /** true si mach-stage figura en la pestaña Apps desinstaladas (verificado el 2026-12-28). */
  async isMachDesinstalada(): Promise<boolean> {
    const base = new URL(process.env.COMMERCE_SHOPIFY_APPS_URL || 'https://admin.shopify.com/store/mach-stage/settings/apps');
    base.searchParams.set('tab', 'uninstalled');
    await this.page.goto(base.toString());
    await this.pageTitle.waitFor({ state: 'visible' });
    // isVisible() no espera: la tabla carga después del título, así que se espera la fila hasta 15 s.
    return this.page.getByRole('row').filter({ hasText: 'mach-stage' }).first()
      .waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false);
  }

  /**
   * Instala mach-stage desde Apps desinstaladas: Instalar en la fila de la app y, en la pantalla
   * 'Instalar app', el botón Instalar. Shopify redirige después a la bienvenida del onboarding de Mach.
   * Verificado el 2026-12-28.
   */
  async instalarDesdeDesinstaladas() {
    if (!(await this.isMachDesinstalada())) throw new Error('mach-stage no figura en Apps desinstaladas: no se puede instalar.');
    const fila = this.page.getByRole('row').filter({ hasText: 'mach-stage' }).first();
    // "Instalar" (<s-internal-button data-component-name="admin-app-index-install">) vive oculto dentro del menú "…"
    // de la fila: se abre el menú y se toca la opción visible.
    const instalar = this.page.locator('[data-component-name="admin-app-index-install"]:visible').first();
    if (!(await instalar.isVisible().catch(() => false))) {
      await fila.locator('s-internal-button:visible, button:visible').last().click();
    }
    await instalar.click();
    await this.page.waitForURL(/\/app\/grant/, { timeout: 60_000 });
    await this.page.getByRole('button', { name: 'Instalar', exact: true }).click();
    await this.page.waitForURL(/\/shopify\/mach\/onboarding\/welcome/, { timeout: 90_000 });
  }

  /**
   * Deja la tienda en la bienvenida del onboarding: si mach-stage está instalada la desinstala
   * (requiere ALLOW_APP_UNINSTALL=1) y después la instala desde Apps desinstaladas.
   */
  async reinstalarHastaOnboarding() {
    if (!(await this.isMachDesinstalada())) {
      const apps = (process.env.COMMERCE_SHOPIFY_APPS_URL || 'https://admin.shopify.com/store/mach-stage/settings/apps').replace(/\/$/, '');
      await this.page.goto(`${apps}/app_installations/app/mach-stage`);
      await this.clickDesinstalar();
      await this.clickConfirmarDesinstalar();
      await this.page.getByRole('dialog', { name: /Desinstalar/ }).waitFor({ state: 'hidden', timeout: 30_000 });
    }
    await this.instalarDesdeDesinstaladas();
  }

  async isDesinstalarButtonVisible(): Promise<boolean> {
    try {
      await this.desinstalarButton.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }
}
