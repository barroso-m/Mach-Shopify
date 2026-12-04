import { Page, Locator } from '@playwright/test';
import { secureFill } from '../../../utils/secureFill';
import { generarTotpConMargen } from '../../../utils/totp';

/**
 * Page object del login del admin de Shopify (accounts.shopify.com).
 *
 * El flujo tiene tres pantallas: email -> contraseña -> código de 2FA (app autenticadora).
 * El código de 2FA se genera con el secret TOTP del .env (ver utils/totp.ts y el README).
 *
 * Prioridad: data-test -> test-id -> id -> getByRole -> name
 * - accounts.shopify.com no expone data-test ni test-id.
 * - Se usa el atributo name de los inputs del form de Rails (account[email], etc.), que es
 *   estable entre idiomas; el id (#account_email...) queda como alternativa con .or().
 * - Verificados contra accounts.shopify.com (dic 2026): form#account_lookup con input
 *   name=account[email], input name=account[password] (oculto, para autocompletado) y
 *   button[name=commit] "Continue with email". El campo del código 2FA todavía no se pudo ver.
 */
export class ShopifyLoginPage {
  readonly page: Page;

  /** Campo de email */
  readonly usernameInput: Locator;
  /** Campo de contraseña */
  readonly passwordInput: Locator;
  /** Campo del código de la app autenticadora (2FA) */
  readonly totpInput: Locator;
  /** Botón de envío del paso actual ("Continuar con correo electrónico", "Iniciar sesión", "Verificar"...) */
  readonly loginButton: Locator;
  /** Pantalla de verificación de Cloudflare ("Verifying your connection...") */
  readonly cloudflareChallenge: Locator;

  constructor(page: Page) {
    this.page = page;

    this.usernameInput = page.locator('input[name="account[email]"]').or(page.locator('#account_email'));
    this.passwordInput = page.locator('input[name="account[password]"]').or(page.locator('#account_password'));
    this.totpInput = page.locator('input[name="account[tfa_code]"]').or(page.locator('#account_tfa_code'));
    // Cada paso es un form con un único submit visible.
    this.loginButton = page.locator('form button[type="submit"]:visible').first();
    this.cloudflareChallenge = page.locator('#challenge-form, #challenge-stage, iframe[src*="challenges.cloudflare.com"]');
  }

  async goto() {
    await this.page.goto(process.env.COMMERCE_SHOPIFY_LOGIN_URL || '');
    await this.usernameInput.waitFor({ state: 'visible' });
  }

  async fillUsername(usuario: string) {
    await this.usernameInput.fill(usuario);
    // El email y la contraseña están en pantallas distintas: se avanza al paso siguiente.
    // Ojo: la pantalla de email (/lookup) también tiene un input de contraseña para el autocompletado
    // del navegador, así que hay que esperar a salir de /lookup antes de completar la contraseña.
    await this.loginButton.click();
    await this.page
      .waitForURL((u) => !u.pathname.startsWith('/lookup'), { timeout: 90_000 })
      .catch(() => {
        throw new Error(
          'Shopify no avanzó del paso del email (/lookup). Suele ser su verificación anti-bots (hCaptcha): ' +
            'si aparece en la ventana de Chrome, resolverla a mano dentro de los 90 segundos.',
        );
      });
  }

  async fillPassword(password: string) {
    await this.passwordInput.waitFor({ state: 'visible' });
    await secureFill(this.passwordInput, password);
  }

  async clickLogin() {
    await this.loginButton.click();
  }

  /** Completa la pantalla de 2FA con el código generado a partir del secret TOTP. */
  async fillTotp(totpSecret: string) {
    await this.totpInput.waitFor({ state: 'visible' });
    const codigo = await generarTotpConMargen(totpSecret);
    await secureFill(this.totpInput, codigo);
    await this.loginButton.click();
  }

  /**
   * Login completo. Si la cuenta tiene 2FA y se pasa el secret, completa el código solo.
   * Termina cuando se sale de accounts.shopify.com (admin cargado).
   */
  async login(usuario: string, password: string, totpSecret?: string) {
    await this.fillUsername(usuario);
    await this.fillPassword(password);
    await this.clickLogin();

    const siguiente = await Promise.race([
      this.totpInput.waitFor({ state: 'visible', timeout: 30_000 }).then(() => '2fa' as const),
      this.page.waitForURL((u) => u.hostname === 'admin.shopify.com', { timeout: 30_000 }).then(() => 'admin' as const),
    ]);
    if (siguiente === '2fa') {
      if (!totpSecret) throw new Error('Shopify pidió el código de 2FA pero no hay secret TOTP configurado en el .env.');
      await this.fillTotp(totpSecret);
      await this.page.waitForURL((u) => u.hostname === 'admin.shopify.com', { timeout: 60_000 });
    }
  }

  /** true si Cloudflare frenó la navegación con su verificación. */
  async estaEnVerificacionCloudflare(): Promise<boolean> {
    if (await this.cloudflareChallenge.count()) return true;
    return /verifying your connection|just a moment|verificando/i.test(await this.page.title());
  }
}
