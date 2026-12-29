import { chromium } from '@playwright/test';
import type { Page, BrowserContext } from '@playwright/test';
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { generarTotpConMargen } from './totp.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Login en Shopify sobre un Chrome de verdad, manejado por CDP (`npm run auth:login`).
 *
 * Por qué no lo hace el proyecto "setup" de Playwright: cuando Playwright lanza el navegador,
 * este queda marcado como automatizado (navigator.webdriver = true) y el hCaptcha de la pantalla
 * del email rebota siempre; la página vuelve a /lookup en loop y no hay forma de pasar. Lanzando
 * Chrome como lo haría una persona y conectándose después por el puerto de depuración, webdriver
 * queda en false y el captcha pasa (verificado el 2026-12-04).
 *
 * Pasos de la cuenta tech@conexa.ai (verificados el 2026-12-04):
 *   email -> Shopify ofrece passkey -> "Inicia sesión con otro método" -> "Continuar con contraseña"
 *   -> contraseña -> 2FA que también arranca en passkey -> "Usar la aplicación de autenticación"
 *   -> código TOTP generado con el secret del .env.
 *
 * Variables: COMMERCE_SHOPIFY_LOGIN_URL, COMMERCE_SHOPIFY_USERNAME, COMMERCE_SHOPIFY_PASSWORD,
 * TOTP_SECRET_SHOPIFY. Opcionales: CHROME_PATH, CDP_PORT, HEADLESS=1, CAPTCHA_MANUAL_MIN.
 *
 * Deja la sesión en playwright/.auth/session.json, que es lo que usan los tests.
 */
const PERFIL = path.resolve(process.cwd(), 'playwright/.auth/chrome-cdp-profile');
const STORAGE_STATE = path.resolve(process.cwd(), process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');
const PUERTO = Number(process.env.CDP_PORT || 9222);
const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// Minutos de gracia si Shopify muestra un captcha visible y hay alguien mirando la pantalla.
const CAPTCHA_MANUAL_MIN = Number(process.env.CAPTCHA_MANUAL_MIN || 3);
const HEADLESS = process.env.HEADLESS === '1';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera a que un captcha visible desaparezca. En CI no hay nadie para resolverlo: corta. */
async function esperarCaptchaVisible(page: Page, paso: string) {
  const captcha = page.locator('iframe[src*="hcaptcha.com"]:visible, iframe[src*="recaptcha"]:visible, .h-captcha:visible');
  if (!(await captcha.count())) return;
  if (HEADLESS) {
    throw new Error(
      `Shopify mostró un captcha visible en "${paso}". Suele pasar después de varios intentos seguidos: ` +
        'esperar un rato antes de reintentar, o generar la sesión en una máquina con pantalla y llevar session.json al CI.',
    );
  }
  console.warn(`[auth] Captcha visible en "${paso}". Resolverlo en la ventana de Chrome; hay ${CAPTCHA_MANUAL_MIN} minutos.`);
  await captcha
    .first()
    .waitFor({ state: 'hidden', timeout: CAPTCHA_MANUAL_MIN * 60_000 })
    .catch(() => {});
}

/** Espera a que el submit se habilite: Shopify lo bloquea hasta que resuelve su captcha invisible. */
async function submitHabilitado(page: Page) {
  const btn = page.locator('form button[type="submit"]:visible').first();
  for (let i = 0; i < 30 && (await btn.isDisabled().catch(() => false)); i++) await esperar(1000);
  return btn;
}

async function login(page: Page) {
  await page.goto(process.env.COMMERCE_SHOPIFY_LOGIN_URL || '', { waitUntil: 'domcontentloaded' });
  await esperar(1500);

  if (new URL(page.url()).hostname === 'admin.shopify.com') {
    console.log('[auth] La sesión del perfil seguía viva.');
    return;
  }

  // 1. Email. Es el paso donde está el hCaptcha que frena a Playwright.
  const email = page.locator('#account_email, input[name="account[email]"]').first();
  if (await email.isVisible().catch(() => false)) {
    await email.click();
    await email.fill('');
    await email.pressSequentially(process.env.COMMERCE_SHOPIFY_USERNAME || '', { delay: 80 });
    await esperar(600);
    await esperarCaptchaVisible(page, 'email');
    await (await submitHabilitado(page)).click();
    await page
      .waitForURL((u) => !u.pathname.startsWith('/lookup'), { timeout: 90_000 })
      .catch(() => {
        throw new Error(
          'Shopify no avanzó del paso del email (/lookup). Es su verificación anti-bots. ' +
            'Reintentar más tarde: los intentos seguidos suben el puntaje de riesgo de la cuenta.',
        );
      });
    console.log('[auth] Paso del email superado.');
  }

  // 2. La cuenta tiene passkey por defecto: hay que pedir explícitamente la contraseña.
  const otroMetodo = page.getByRole('link', { name: /otro método|another method/i }).first();
  if (await otroMetodo.isVisible().catch(() => false)) {
    await otroMetodo.click();
    await page.waitForLoadState('domcontentloaded');
    await esperar(1000);
    await page
      .getByRole('link', { name: /Continuar con contraseña|Continue with password/i })
      .first()
      .click();
    await page.waitForLoadState('domcontentloaded');
    await esperar(1000);
    console.log('[auth] Elegido el método de contraseña.');
  }

  // 3. Contraseña.
  const pass = page.locator('#account_password, input[name="account[password]"]').first();
  await pass.waitFor({ state: 'visible', timeout: 30_000 });
  await pass.click();
  // Chrome autocompleta el campo con lo que tenga guardado el perfil: si no se limpia, el tecleo
  // se suma a eso y la contraseña sale mal (la pantalla se recarga sin cambiar de URL).
  await pass.fill('');
  await pass.pressSequentially(process.env.COMMERCE_SHOPIFY_PASSWORD || '', { delay: 70 });
  const escrito = await pass.inputValue();
  if (escrito !== process.env.COMMERCE_SHOPIFY_PASSWORD) {
    throw new Error(`El campo de contraseña no quedó con el valor esperado (${escrito.length} caracteres escritos).`);
  }
  await esperar(500);
  await esperarCaptchaVisible(page, 'contraseña');
  await (await submitHabilitado(page)).click();
  // Puede ir al 2FA o directo al admin si la sesión no pide segundo factor.
  await page
    .waitForURL((u) => u.pathname.includes('two-factor') || u.hostname === 'admin.shopify.com', { timeout: 45_000 })
    .catch(() => {});
  await esperar(2000);
  console.log('[auth] Contraseña enviada ->', page.url());
  if (new URL(page.url()).hostname === 'admin.shopify.com') {
    console.log('[auth] No pidió segundo factor.');
    return;
  }
  // Si sigue en la pantalla de contraseña, Shopify la rechazó: conviene decir por qué.
  if (page.url().includes('auth_method=password_auth')) {
    const error = await page
      .locator('[role="alert"], .ui-banner--status-critical, p:has-text("incorrect"), p:has-text("incorrecta")')
      .first()
      .innerText()
      .catch(() => '');
    throw new Error(
      `Shopify no avanzó de la pantalla de contraseña.${error ? ` Dice: "${error.replace(/\s+/g, ' ').trim()}"` : ''} ` +
        'Revisar COMMERCE_SHOPIFY_PASSWORD en el .env.',
    );
  }

  // 4. El 2FA también arranca en passkey (/login/two-factor/passkey), y esa pantalla dispara el
  //    diálogo nativo de clave de acceso de Windows, que deja la página colgada. Se va derecho a
  //    la pantalla del código: el "rid" de la URL identifica el intento de login en curso.
  const secret = process.env.TOTP_SECRET_SHOPIFY;
  if (!secret) throw new Error('Falta TOTP_SECRET_SHOPIFY en el .env.');
  const tfa = page.locator('#account_tfa_code, input[name="account[tfa_code]"], input[autocomplete="one-time-code"]').first();

  if (!(await tfa.isVisible().catch(() => false))) {
    const usarApp = page
      .getByRole('button', { name: /aplicación de autenticación|authenticator app/i })
      .or(page.getByRole('link', { name: /aplicación de autenticación|authenticator app/i }))
      .first();
    if (await usarApp.isVisible().catch(() => false)) {
      await usarApp.click();
      await page.waitForLoadState('domcontentloaded');
      await esperar(1200);
      console.log('[auth] Elegida la app autenticadora.');
    } else {
      const rid = new URL(page.url()).searchParams.get('rid');
      if (!rid) throw new Error(`No encuentro el paso de 2FA ni el "rid" del login. URL: ${page.url()}`);
      await page.goto(`https://accounts.shopify.com/login/two-factor/app?rid=${rid}`, { waitUntil: 'domcontentloaded' });
      await esperar(1500);
      console.log('[auth] Entrado directo a la pantalla del código de la app autenticadora.');
    }
  }

  // 5. Código TOTP.
  await tfa.waitFor({ state: 'visible', timeout: 30_000 });
  await esperarCaptchaVisible(page, '2FA');
  const btn = await submitHabilitado(page);
  const codigo = await generarTotpConMargen(secret, {}, 10);
  await tfa.click();
  await tfa.fill('');
  await tfa.pressSequentially(codigo, { delay: 100 });
  await esperar(500);
  if (await btn.isDisabled().catch(() => false)) await tfa.press('Enter');
  else await btn.click();

  const entro = await page
    .waitForURL((u) => u.hostname === 'admin.shopify.com', { timeout: 90_000 })
    .then(() => true)
    .catch(() => false);
  if (!entro) {
    const texto = (await page.locator('body').innerText()).slice(0, 300).replace(/\s+/g, ' ');
    throw new Error(`El 2FA no pasó. URL: ${page.url()} | Pantalla: ${texto}`);
  }
  console.log('[auth] 2FA aceptado.');
}

async function main() {
  for (const v of ['COMMERCE_SHOPIFY_LOGIN_URL', 'COMMERCE_SHOPIFY_USERNAME', 'COMMERCE_SHOPIFY_PASSWORD', 'TOTP_SECRET_SHOPIFY']) {
    if (!process.env[v]) throw new Error(`Falta ${v} en el .env.`);
  }
  if (!fs.existsSync(CHROME_PATH)) throw new Error(`No encuentro Chrome en ${CHROME_PATH}. Definir CHROME_PATH en el .env.`);

  console.log(`[auth] Abriendo Chrome (perfil ${PERFIL}) ...`);
  const args = [
    `--remote-debugging-port=${PUERTO}`,
    `--user-data-dir=${PERFIL}`,
    // Sin esto Chrome se delata como automatizado y el captcha de Shopify no deja pasar.
    '--disable-blink-features=AutomationControlled',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ];
  if (HEADLESS) args.unshift('--headless=new');
  const chrome = spawn(CHROME_PATH, args, { detached: true, stdio: 'ignore' });
  chrome.unref();

  let browser = null;
  for (let i = 0; i < 30 && !browser; i++) {
    await esperar(1000);
    browser = await chromium.connectOverCDP(`http://localhost:${PUERTO}`).catch(() => null);
  }
  if (!browser) throw new Error(`Chrome no abrió el puerto de depuración ${PUERTO}.`);

  const ctx: BrowserContext = browser.contexts()[0];
  const page = ctx.pages()[0] || (await ctx.newPage());
  if (await page.evaluate(() => navigator.webdriver)) {
    console.warn('[auth] Ojo: navigator.webdriver = true, el captcha va a rebotar.');
  }

  try {
    await login(page);

    // Contraseña de la tienda (staging está en modo privado), para dejar el checkout abierto.
    const storePassword = process.env.COMMERCE_SHOPIFY_STORE_PASSWORD;
    if (storePassword && process.env.COMMERCE_SHOPIFY_CHECKOUT_URL) {
      await page.goto(process.env.COMMERCE_SHOPIFY_CHECKOUT_URL, { waitUntil: 'domcontentloaded' });
      if (new URL(page.url()).pathname.startsWith('/password')) {
        await page.locator('input[name="password"]').fill(storePassword);
        await page.locator('form[action*="password"] button[type="submit"]').click();
        await page.waitForURL((u) => !u.pathname.startsWith('/password'), { timeout: 30_000 }).catch(() => {});
        console.log('[auth] Contraseña de la tienda pasada.');
      }
    }

    const estado = await ctx.storageState();
    fs.mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });
    fs.writeFileSync(STORAGE_STATE, JSON.stringify(estado, null, 2));
    console.log(`[auth] Sesión guardada en ${STORAGE_STATE} (${estado.cookies.length} cookies).`);
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((e: Error) => {
  console.error(`[auth] ${e.message}`);
  process.exit(1);
});
