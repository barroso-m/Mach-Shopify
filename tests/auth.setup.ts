import { test as setup } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { ShopifyLoginPage } from './pages/Commerce/ShopifyLoginPage-Commerce';
import { abrirPanelMachEnPruebas } from './helpers/panelMach';

/**
 * Login automático antes de los tests (proyecto "setup" de playwright.config.ts).
 *
 * 1. Si la sesión guardada sigue viva, no hace nada (no repite el login ni el 2FA).
 * 2. Si venció, se loguea en el admin de Shopify con email + contraseña + código TOTP,
 *    pasa la contraseña de la tienda (si está configurada) e inicia sesión en el Panel Mach.
 * 3. Guarda todo en playwright/.auth/session.json, que usan los tests.
 *
 * Variables: COMMERCE_SHOPIFY_USERNAME, COMMERCE_SHOPIFY_PASSWORD, TOTP_SECRET_SHOPIFY
 * (y opcional COMMERCE_SHOPIFY_STORE_PASSWORD). Ver README, "Login automático con 2FA".
 */
const STORAGE_STATE = path.resolve(__dirname, '..', process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');

setup.use({ storageState: fs.existsSync(STORAGE_STATE) ? STORAGE_STATE : { cookies: [], origins: [] } });

setup('login en Shopify (2FA con TOTP) y Panel Mach', async ({ page }) => {
  setup.setTimeout(180_000);
  const usuario = process.env.COMMERCE_SHOPIFY_USERNAME;
  const password = process.env.COMMERCE_SHOPIFY_PASSWORD;
  const totpSecret = process.env.TOTP_SECRET_SHOPIFY;

  await setup.step('Abrir el admin de Shopify con la sesión guardada', async () => {
    await page.goto(process.env.COMMERCE_SHOPIFY_LOGIN_URL || '');
    await page.waitForLoadState('domcontentloaded');
  });

  const shopifyLogin = new ShopifyLoginPage(page);
  const sesionViva = await page
    .waitForURL((u) => u.hostname === 'admin.shopify.com', { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);

  if (!sesionViva) {
    if (await shopifyLogin.estaEnVerificacionCloudflare()) {
      // Cloudflare a veces deja pasar solo; se le da un margen antes de abortar.
      await page
        .waitForFunction(() => !/verifying your connection|just a moment|verificando/i.test(document.title), null, { timeout: 30_000 })
        .catch(() => {});
      if (await shopifyLogin.estaEnVerificacionCloudflare()) {
        throw new Error(
          'Cloudflare pidió verificación en el login de Shopify y no se puede automatizar. ' +
            'Correr una vez con navegador visible: `npm run auth:setup -- --headed` (y resolverla a mano si aparece), ' +
            'o guardar la sesión con `npm run auth:save`.',
        );
      }
    }
    if (!usuario || !password || !totpSecret) {
      throw new Error(
        'La sesión de Shopify venció y faltan COMMERCE_SHOPIFY_USERNAME, COMMERCE_SHOPIFY_PASSWORD o TOTP_SECRET_SHOPIFY en el .env ' +
          'para loguearse solo. Completarlas (ver README) o guardar la sesión a mano con `npm run auth:save`.',
      );
    }
    await setup.step('Login en Shopify con email, contraseña y código TOTP', async () => {
      await shopifyLogin.usernameInput.waitFor({ state: 'visible' });
      await shopifyLogin.login(usuario, password, totpSecret);
    });
  }

  const storePassword = process.env.COMMERCE_SHOPIFY_STORE_PASSWORD;
  if (storePassword) {
    await setup.step('Pasar la contraseña de la tienda', async () => {
      await page.goto(process.env.COMMERCE_SHOPIFY_CHECKOUT_URL || '');
      if (new URL(page.url()).pathname.startsWith('/password')) {
        await page.locator('input[name="password"]').fill(storePassword);
        await page.locator('form[action*="password"] button[type="submit"]').click();
        await page.waitForURL((u) => !u.pathname.startsWith('/password'));
      }
    });
  }

  await setup.step('Iniciar sesión en el Panel Mach', async () => {
    // Si ya hay token lo reutiliza; si no, se loguea con las credenciales del .env (sin 2FA).
    // No es bloqueante: los tests que usan el panel vuelven a intentar el login con el mismo helper.
    await abrirPanelMachEnPruebas(page).catch((e) => console.warn(`[auth.setup] No se pudo iniciar sesión en el Panel Mach: ${e.message}`));
  });

  await page.context().storageState({ path: STORAGE_STATE });
});
