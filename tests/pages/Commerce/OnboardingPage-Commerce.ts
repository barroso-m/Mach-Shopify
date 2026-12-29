import { Page, Locator } from '@playwright/test';

/**
 * Page object de Onboarding (Commerce).
 *
 * El onboarding NO corre embebido en el admin: después de instalar la app desde
 * Configuración > Apps > Apps desinstaladas, Shopify redirige a una página aparte de Mach:
 *   https://mach-external-ecommerce-staging.soymach.com/shopify/mach/onboarding/welcome/?shop=mach-stage.myshopify.com
 * Abrir la app ya instalada desde el admin no lleva acá (responde 400, flujo no contemplado según desarrollo).
 *
 * Pantallas (verificadas el 2026-12-28):
 *   1. Bienvenida 'Conecta y recibe pagos de Bci y MACHBANK', con 'Crear cuenta' y 'Conectar cuenta'.
 *   2. Formulario 'Ingresa tu API Key' (/onboarding/auth/): dos campos y el botón 'Conectar cuenta',
 *      que queda deshabilitado mientras falte alguno de los dos campos.
 *   3a. Error 'No fue posible conectar tu cuenta', con 'Ir a MACH' y 'Reintentar'. 'Reintentar' vuelve
 *       al formulario con los dos campos vacíos.
 *   3b. Éxito 'Conexión completada' (verificada el 2026-12-28): "Tu cuenta de MACH para Comercios ya está
 *       conectada...", con el botón 'Activar en Shopify'. El medio de pago todavía hay que activarlo en Shopify.
 *
 * Prioridad: data-test -> test-id -> id -> getByRole -> name. La página no tiene data-test ni test-id;
 * los campos tienen id propio.
 */
export class OnboardingPage {
  readonly page: Page;

  /** Título de la bienvenida 'Conecta y recibe pagos de Bci y MACHBANK' */
  readonly bienvenidaTitle: Locator;
  /** Botón 'Conectar cuenta' de la bienvenida (hay dos iguales en la página: arriba y abajo) */
  readonly conectarCuentaBienvenidaButton: Locator;
  /** Título del formulario 'Ingresa tu API Key' */
  readonly formTitle: Locator;
  /** Campo 'API Key - Ambiente de pruebas *' (lleva la Sandbox API Key) */
  readonly sandboxApiKeyInput: Locator;
  /** Campo 'API Key – Ambiente productivo *' (lleva la API Key productiva) */
  readonly apiKeyInput: Locator;
  /** Botón 'Conectar cuenta' (submit) del formulario */
  readonly conectarTiendaButton: Locator;
  /** Título de la pantalla de error 'No fue posible conectar tu cuenta' */
  readonly errorTitle: Locator;
  /** Botón 'Reintentar' de la pantalla de error */
  readonly reintentarButton: Locator;
  /** Título de la pantalla de éxito 'Conexión completada' */
  readonly successTitle: Locator;
  /** 'Activar en Shopify' de la pantalla de éxito (lleva a activar el medio de pago) */
  readonly activarEnShopifyButton: Locator;

  constructor(page: Page) {
    this.page = page;

    this.bienvenidaTitle = page.getByRole('heading', { name: 'Conecta y recibe pagos de Bci y MACHBANK' });
    this.conectarCuentaBienvenidaButton = page.getByRole('button', { name: 'Conectar cuenta' }).first();
    this.formTitle = page.getByRole('heading', { name: 'Ingresa tu API Key' });
    this.sandboxApiKeyInput = page.locator('#sandboxPublicKey');
    this.apiKeyInput = page.locator('#publicKey');
    this.conectarTiendaButton = page.locator('form button[type="submit"]');
    this.errorTitle = page.getByRole('heading', { name: 'No fue posible conectar tu cuenta' });
    this.reintentarButton = page.getByRole('button', { name: 'Reintentar' });
    this.successTitle = page.getByRole('heading', { name: 'Conexión completada' });
    // Se vio como texto 'Activar en Shopify'; no se verificó si es botón o enlace, así que se aceptan los dos.
    this.activarEnShopifyButton = page
      .getByRole('button', { name: 'Activar en Shopify' })
      .or(page.getByRole('link', { name: 'Activar en Shopify' }))
      .first();
  }

  /** Desde la bienvenida (a la que redirige la instalación), abre el formulario de llaves. */
  async abrirFormulario() {
    await this.bienvenidaTitle.waitFor({ state: 'visible', timeout: 90_000 });
    await this.conectarCuentaBienvenidaButton.click();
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

  async clickReintentar() {
    await this.reintentarButton.click();
    await this.formTitle.waitFor({ state: 'visible' });
  }

  /** Carga la llave productiva y la de pruebas del .env, cada una en su campo, y conecta. */
  async conectarConLlavesValidas() {
    await this.fillApiKey(process.env.COMMERCE_VALID_PROD_API_KEY || '');
    await this.fillSandboxApiKey(process.env.COMMERCE_VALID_SANDBOX_API_KEY || '');
    await this.clickConectarTienda();
  }

  async isConectarHabilitado(): Promise<boolean> {
    return this.conectarTiendaButton.isEnabled();
  }

  async isErrorMessageVisible(): Promise<boolean> {
    try {
      await this.errorTitle.waitFor({ state: 'visible', timeout: 15_000 });
      return true;
    } catch {
      return false;
    }
  }

  /** true si aparece la pantalla 'Conexión completada' (hasta 30 s después de enviar las llaves). */
  async isSuccessMessageVisible(): Promise<boolean> {
    try {
      await this.successTitle.waitFor({ state: 'visible', timeout: 30_000 });
      return true;
    } catch {
      return false;
    }
  }

  async isFormTitleVisible(): Promise<boolean> {
    try {
      await this.formTitle.waitFor({ state: 'visible', timeout: 15_000 });
      return true;
    } catch {
      return false;
    }
  }
}
