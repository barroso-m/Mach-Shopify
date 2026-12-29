import { test as setup } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { abrirPanelMachEnPruebas, restaurarWebhookConector } from './helpers/panelMach';

/**
 * Chequeo de sesión antes de los tests (proyecto "setup" de playwright.config.ts).
 *
 * Acá NO se hace el login de Shopify. El hCaptcha de accounts.shopify.com detecta al navegador
 * que lanza Playwright (navigator.webdriver = true) y deja la pantalla del email en loop, así que
 * el login vive en `npm run auth:login` (utils/login-shopify-cdp.ts), que maneja un Chrome de
 * verdad por CDP y guarda playwright/.auth/session.json.
 *
 * Este setup solo verifica que esa sesión siga viva y deja listo el Panel Mach.
 */
const STORAGE_STATE = path.resolve(__dirname, '..', process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');

const COMO_GENERARLA =
  'Generar la sesión con `npm run auth:login` (abre Chrome, se loguea con el 2FA por TOTP y guarda el archivo). ' +
  'En CI: correr ese comando antes de los tests, o inyectar session.json desde un secret.';

setup.use({ storageState: fs.existsSync(STORAGE_STATE) ? STORAGE_STATE : { cookies: [], origins: [] } });

setup('la sesión de Shopify está viva', async ({ page }) => {
  setup.setTimeout(120_000);

  if (!fs.existsSync(STORAGE_STATE)) {
    throw new Error(`No existe ${STORAGE_STATE}. ${COMO_GENERARLA}`);
  }

  await setup.step('Abrir el admin de Shopify con la sesión guardada', async () => {
    await page.goto(process.env.COMMERCE_SHOPIFY_LOGIN_URL || '');
    await page.waitForLoadState('domcontentloaded');
  });

  const viva = await page
    .waitForURL((u) => u.hostname === 'admin.shopify.com', { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);

  if (!viva) {
    throw new Error(`La sesión de Shopify venció (quedó en ${page.url()}). ${COMO_GENERARLA}`);
  }

  await setup.step('Iniciar sesión en el Panel Mach', async () => {
    // Si ya hay token lo reutiliza; si no, se loguea con las credenciales del .env (sin 2FA).
    // No es bloqueante: los tests que usan el panel reintentan el login con el mismo helper.
    await abrirPanelMachEnPruebas(page).catch((e: Error) =>
      console.warn(`[auth.setup] No se pudo iniciar sesión en el Panel Mach: ${e.message}`),
    );
  });

  await setup.step('Restaurar el webhook del conector si una corrida anterior lo dejó editado', async () => {
    // Solo actúa si existe playwright/.auth/webhook-original.json (un test lo editó y la corrida se cortó antes de restaurarlo).
    await restaurarWebhookConector(page);
  });

  await page.context().storageState({ path: STORAGE_STATE });
});
