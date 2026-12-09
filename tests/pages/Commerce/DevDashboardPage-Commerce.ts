import { Page, Locator } from '@playwright/test';

/**
 * Page object de DevDashboard (Commerce).
 *
 * Dev Dashboard (dev.shopify.com). COMMERCE_DEV_DASHBOARD_URL apunta al panel de la app mach-stage.
 * Sin data-test ni ids estables: getByRole. Verificado en dic 2026 (interfaz en espanol).
 */
export class DevDashboardPage {
  readonly page: Page;

  /** Enlace a la app Mach stage dentro del listado del Dev Dashboard */
  readonly appToInstallLink: Locator;
  /** Botón 'Install' para aceptar permisos e instalar la app */
  readonly installButton: Locator;
  /** Título de la pantalla del Dev Dashboard */
  readonly pageTitle: Locator;

  constructor(page: Page) {
    this.page = page;

    // Link App de prueba de la seccion Instalaciones: abre /oauth/redirect_from_developer_dashboard?client_id=... , es decir, la instalacion de la app en la tienda
    this.appToInstallLink = page.getByRole('link', { name: 'App de prueba', exact: true });
    // SIN VERIFICAR: Install de la pantalla de permisos (no se pudo ver: la app ya esta instalada)
    this.installButton = page.getByRole('button', { name: /^(Install|Instalar)( app)?$/i });
    // Titulo del panel: nombre de la app
    this.pageTitle = page.getByRole('heading', { name: 'mach-stage', level: 1 });
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_DEV_DASHBOARD_URL || '');
    await this.pageTitle.waitFor({ state: 'visible' });
  }

  async clickAppToInstall() {
    await this.appToInstallLink.click();
  }

  async clickInstall() {
    await this.installButton.click();
  }
}
