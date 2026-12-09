import { Page, Locator } from '@playwright/test';

/**
 * Page object de Onboarding (Commerce).
 *
 * La app corre embebida en el admin de Shopify, dentro de iframe[name="app-iframe"] (servido desde
 * mach-external-ecommerce-api-staging.soymach.com), por eso todo pasa por frameLocator.
 * SIN VERIFICAR contra el DOM: el 04/12/2026 el backend de staging respondia 400 a la carga embebida
 * (code 69001, 'admin_theme' is not allowed) y la pantalla no se podia abrir. Los textos salen del handoff.
 */
export class OnboardingPage {
  readonly page: Page;

  /** Título de la pantalla de onboarding 'Ingresa tu API Key de MACH para comercios y conecta tu tienda' */
  readonly formTitle: Locator;
  /** Campo de texto 'API Key' del formulario de onboarding */
  readonly apiKeyInput: Locator;
  /** Campo de texto 'Sandbox API Key' del formulario de onboarding */
  readonly sandboxApiKeyInput: Locator;
  /** Botón 'Conectar tienda' del formulario de onboarding */
  readonly conectarTiendaButton: Locator;
  /** Botón 'Ir a mi tienda' que aparece tras una conexión exitosa */
  readonly irATiendaButton: Locator;
  /** Mensaje de éxito '¡Hemos conectado tu tienda con MACH exitosamente!' */
  readonly successMessage: Locator;
  /** Mensaje de error 'La API Key es incorrecta.' */
  readonly errorMessage: Locator;
  /** Indicador visual de que ambos campos quedaron señalados como obligatorios al intentar enviar el formulario vacío */
  readonly camposObligatoriosMessage: Locator;

  constructor(page: Page) {
    this.page = page;
    const app = page.frameLocator('iframe[name="app-iframe"]');

    // SIN VERIFICAR: titulo de la pantalla de onboarding (texto del handoff)
    this.formTitle = app.getByText('Ingresa tu API Key de MACH para comercios y conecta tu tienda');
    // SIN VERIFICAR: campo API Key
    this.apiKeyInput = app.getByLabel('API Key', { exact: true });
    // SIN VERIFICAR: campo Sandbox API Key
    this.sandboxApiKeyInput = app.getByLabel('Sandbox API Key', { exact: true });
    // SIN VERIFICAR: boton Conectar tienda
    this.conectarTiendaButton = app.getByRole('button', { name: 'Conectar tienda' });
    // SIN VERIFICAR: Ir a mi tienda (boton o link, no se sabe cual)
    this.irATiendaButton = app.getByRole('button', { name: 'Ir a mi tienda' }).or(app.getByRole('link', { name: 'Ir a mi tienda' }));
    // SIN VERIFICAR: mensaje de exito (texto del handoff)
    this.successMessage = app.getByText('¡Hemos conectado tu tienda con MACH exitosamente!');
    // SIN VERIFICAR: mensaje de error (texto del handoff)
    this.errorMessage = app.getByText('La API Key es incorrecta.');
    // SIN VERIFICAR: se desconoce como marca la app los campos obligatorios; enviar el formulario vacio y copiar el outerHTML del campo o del mensaje
    this.camposObligatoriosMessage = page.locator('[data-nexus-qa-completar-este-locator]');
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_ONBOARDING_URL || '');
    await this.formTitle.waitFor({ state: 'visible' });
  }

  async fillApiKey(apiKey: string) {
    await this.apiKeyInput.fill(apiKey);
  }

  async fillSandboxApiKey(sandboxApiKey: string) {
    await this.sandboxApiKeyInput.fill(sandboxApiKey);
  }

  async clickConectarTienda() {
    await this.conectarTiendaButton.click();
  }

  async clickIrATienda() {
    await this.irATiendaButton.click();
  }

  async isSuccessMessageVisible(): Promise<boolean> {
    try {
      await this.successMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  async isErrorMessageVisible(): Promise<boolean> {
    try {
      await this.errorMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  async isCamposObligatoriosVisible(): Promise<boolean> {
    try {
      await this.camposObligatoriosMessage.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  async isFormTitleVisible(): Promise<boolean> {
    try {
      await this.formTitle.waitFor({ state: 'visible', timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }
}
