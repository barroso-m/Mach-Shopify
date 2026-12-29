import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

/**
 * Reconecta la app mach-stage a Mach en la tienda de staging (`npm run onboarding:conectar`).
 *
 * Hace el flujo de instalación verificado el 2026-12-28:
 *   1. Si mach-stage está instalada, la desinstala (Configuración > Apps > mach-stage > Desinstalar app).
 *      Hace falta porque abrir la app ya instalada no lleva al onboarding (responde 400, flujo no contemplado).
 *   2. Configuración > Apps > Apps desinstaladas > mach-stage > Instalar > "Instalar app" > Instalar.
 *   3. Bienvenida de Mach (página aparte en mach-external-ecommerce-staging.soymach.com) > Conectar cuenta.
 *   4. "Ingresa tu API Key": carga la llave de pruebas y la productiva desde el .env y toca Conectar cuenta.
 *   5. Configuración > Pagos > Mach stage > Activar (queda en Modo de prueba).
 *
 * Las llaves no se imprimen. Antes de cargarlas se verifica que sean las del Panel Mach de STAGING
 * (pay-staging.somosmach.com, comercio PruebaShopify1): si no coinciden, no se carga nada.
 *
 * ATENCIÓN: mach-stage es una tienda compartida. Mientras la app está desinstalada o sin conectar,
 * nadie puede pagar con Mach en esa tienda.
 */
const STORAGE_STATE = path.resolve(process.cwd(), process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');
const TIENDA = 'https://admin.shopify.com/store/mach-stage';
const APP = 'mach-stage';
const CAPTURA = path.resolve(process.cwd(), 'test-results/onboarding-conectar.png');

/**
 * businessSecretId de las llaves de staging, tal como figuran en pay-staging.somosmach.com >
 * Configuración > Para desarrolladores > API Keys (verificado el 2026-12-28).
 */
const LLAVES_STAGING = {
  COMMERCE_VALID_SANDBOX_API_KEY: { campo: '#sandboxPublicKey', ambiente: 'Pruebas', secretId: 'e707c5d0-018f-4fd9-83c9-96c696ab8011' },
  COMMERCE_VALID_PROD_API_KEY: {
    campo: '#publicKey',
    ambiente: 'Productivo del panel staging',
    secretId: 'a0e487a4-aaff-4dff-bd97-d5dd30ba0849',
  },
} as const;

function paso(texto: string) {
  console.log(`[onboarding] ${texto}`);
}

/** Devuelve la llave del .env si es la de staging esperada; si no, corta sin cargar nada. */
function llaveVerificada(variable: keyof typeof LLAVES_STAGING): string {
  const valor = (process.env[variable] || '').trim();
  if (!valor) throw new Error(`Falta ${variable} en el .env.`);
  let secretId: string | undefined;
  try {
    secretId = (JSON.parse(Buffer.from(valor.split('.')[1], 'base64url').toString()) as { businessSecretId?: string }).businessSecretId;
  } catch {
    throw new Error(`${variable} no tiene el formato de una API Key de Mach.`);
  }
  const esperada = LLAVES_STAGING[variable];
  if (secretId !== esperada.secretId) {
    throw new Error(`${variable} no es la llave de staging esperada (ambiente ${esperada.ambiente}). No se carga nada.`);
  }
  return valor;
}

async function sesionViva(page: Page) {
  await page.goto(`${TIENDA}/settings/apps`);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(3000);
  if (page.url().includes('accounts.shopify.com')) {
    throw new Error(
      'La sesión de Shopify venció: no se tocó nada. Renovarla con `npm run auth:login` (necesita el 2FA) y volver a correr.',
    );
  }
}

async function estaDesinstalada(page: Page): Promise<boolean> {
  // Se mira la pestaña de instaladas: si no hay ninguna desinstalada, Shopify redirige ahí desde la otra y mach-stage
  // aparece igual (verificado el 2026-12-29). Siempre hay otras apps instaladas: se espera a que la tabla cargue.
  await page.goto(`${TIENDA}/settings/apps?tab=installed`);
  await page
    .getByRole('row')
    .filter({ hasText: /mach-stage|PagoFácil|Flow/ })
    .first()
    .waitFor({ state: 'visible' });
  return (await page.getByRole('row').filter({ hasText: APP }).count()) === 0;
}

async function desinstalar(page: Page) {
  paso('mach-stage está instalada: se desinstala para poder reinstalarla.');
  await page.goto(`${TIENDA}/settings/apps/app_installations/app/${APP}`);
  // Shopify repite el botón en varios menús responsive (mismo id): se toma el visible.
  await page.locator('#more-actions-uninstall-app:visible').first().click();
  const modal = page.getByRole('dialog', { name: /Desinstalar/ });
  await modal.waitFor({ state: 'visible' });
  // Shopify deja Desinstalar deshabilitado hasta elegir un motivo.
  await modal.getByRole('button', { name: 'Selecciona todas las opciones que correspondan' }).click();
  await page.getByRole('checkbox', { name: /Probando varias apps/ }).check();
  await modal.getByRole('heading', { name: /Desinstalar/ }).click();
  await modal.getByRole('button', { name: 'Desinstalar', exact: true }).click();
  await modal.waitFor({ state: 'hidden', timeout: 30_000 });
}

async function instalar(page: Page) {
  paso('Se instala mach-stage desde Apps desinstaladas.');
  await page.goto(`${TIENDA}/settings/apps?tab=uninstalled`);
  const fila = page.getByRole('row').filter({ hasText: APP }).first();
  await fila.waitFor({ state: 'visible' });
  // "Instalar" vive oculto dentro del menú "…" de la fila: se abre el menú y se toca la opción visible.
  const instalar = page.locator('[data-component-name="admin-app-index-install"]:visible').first();
  if (!(await instalar.isVisible().catch(() => false))) {
    await fila.locator('s-internal-button:visible, button:visible').last().click();
  }
  await instalar.click();
  await page.waitForURL(/\/app\/grant/, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Instalar', exact: true }).click();
  await page.waitForURL(/\/shopify\/mach\/onboarding\/welcome/, { timeout: 90_000 });
}

async function conectar(page: Page) {
  const llavePruebas = llaveVerificada('COMMERCE_VALID_SANDBOX_API_KEY');
  const llaveProductiva = llaveVerificada('COMMERCE_VALID_PROD_API_KEY');
  paso('Llaves verificadas: las dos son del Panel Mach de staging.');

  await page.getByRole('button', { name: 'Conectar cuenta' }).first().click();
  await page.getByRole('heading', { name: 'Ingresa tu API Key' }).waitFor({ state: 'visible', timeout: 60_000 });

  await page.locator(LLAVES_STAGING.COMMERCE_VALID_SANDBOX_API_KEY.campo).fill(llavePruebas);
  await page.locator(LLAVES_STAGING.COMMERCE_VALID_PROD_API_KEY.campo).fill(llaveProductiva);
  paso('Llave de pruebas en "API Key - Ambiente de pruebas" y llave productiva de staging en "API Key – Ambiente productivo".');
  await page.locator('form button[type="submit"]').click();

  // La pantalla cambia de título: "No fue posible conectar tu cuenta" si falla, otro texto si conecta.
  await page.getByRole('heading', { name: 'Ingresa tu API Key' }).waitFor({ state: 'hidden', timeout: 60_000 });
  await page.waitForTimeout(2000);
}

/**
 * Al reinstalar, el medio de pago "Mach stage" queda Inactivo, con Modo de prueba ya encendido (verificado el
 * 2026-12-28): se toca Activar sin tocar el interruptor y se comprueba que quede "Activa" en modo de prueba.
 */
async function activarMedioDePago(page: Page) {
  await page.goto(`${TIENDA}/settings/payments`);
  await page.getByRole('button', { name: 'Mach stage', exact: true }).click();
  const activar = page.getByRole('button', { name: 'Activar', exact: true });
  await page.getByRole('button', { name: /^(Activar|Desactivar)$/ }).waitFor({ state: 'visible' });
  if (await activar.isVisible()) await activar.click();
  await page.getByText('Activa', { exact: true }).waitFor({ state: 'visible', timeout: 30_000 });
  await page.getByText('El modo de prueba está activado').waitFor({ state: 'visible', timeout: 10_000 });
  paso('Medio de pago "Mach stage" activo en Modo de prueba.');
}

async function main() {
  if (!fs.existsSync(STORAGE_STATE)) throw new Error(`No existe ${STORAGE_STATE}. Generar la sesión con \`npm run auth:login\`.`);
  // Se verifican las llaves antes de tocar la tienda, para no desinstalar si después no se pueden cargar.
  llaveVerificada('COMMERCE_VALID_SANDBOX_API_KEY');
  llaveVerificada('COMMERCE_VALID_PROD_API_KEY');

  const browser = await chromium.launch({
    channel: process.env.PW_CHROMIUM_PATH ? undefined : process.env.PW_CHANNEL || 'chrome',
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
    headless: process.env.HEADLESS === '1',
  });
  const context = await browser.newContext({ storageState: STORAGE_STATE, viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  try {
    await sesionViva(page);
    paso('Sesión de Shopify viva.');
    if (!(await estaDesinstalada(page))) await desinstalar(page);
    await instalar(page);
    paso('App instalada: llegó a la bienvenida de Mach.');
    await conectar(page);

    const titulo = (
      await page
        .getByRole('heading')
        .first()
        .innerText()
        .catch(() => '')
    ).trim();
    const texto = (
      await page
        .locator('main, body')
        .first()
        .innerText()
        .catch(() => '')
    )
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6);
    fs.mkdirSync(path.dirname(CAPTURA), { recursive: true });
    await page.screenshot({ path: CAPTURA, fullPage: true });
    paso(`Resultado: "${titulo}"`);
    paso(`Textos de la pantalla: ${texto.join(' | ')}`);
    paso(`Captura: ${CAPTURA}`);
    if (/No fue posible conectar/i.test(titulo)) {
      process.exitCode = 1;
    } else {
      await activarMedioDePago(page);
    }
  } catch (e) {
    await page.screenshot({ path: CAPTURA, fullPage: true }).catch(() => {});
    console.error(`[onboarding] Se cortó en ${page.url().split('?')[0]}: ${(e as Error).message}`);
    console.error(`[onboarding] Captura: ${CAPTURA}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(`[onboarding] ${(e as Error).message}`);
  process.exit(1);
});
