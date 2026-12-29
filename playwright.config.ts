import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({
  path: path.resolve(__dirname, `.env`),
});

const STORAGE_STATE = path.resolve(__dirname, process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');
const AUTH_SETUP = ['setup'];

/**
 * Navegador: Google Chrome con ventana visible (también en Docker, sobre la pantalla virtual xvfb).
 * - HEADLESS=1 corre sin ventana.
 * - PW_CHANNEL=chromium usa el Chromium de Playwright si no hay Google Chrome instalado.
 * - PW_CHROMIUM_PATH apunta a un Chrome/Chromium ya instalado (tiene prioridad sobre PW_CHANNEL).
 */
const CHROME = {
  ...devices['Desktop Chrome'],
  channel: process.env.PW_CHROMIUM_PATH ? undefined : process.env.PW_CHANNEL || 'chrome',
  headless: process.env.HEADLESS === '1',
  viewport: { width: 1920, height: 1080 },
  launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
};

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  // Secuencial: en el Panel Mach, "Completar/Fallar pagos pendientes" afecta a TODAS las
  // transacciones pendientes, así que dos tests en paralelo se pisarían los pagos (handoff, 4.3).
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // En CI, un reintento para lo intermitente (anti-bot, demoras del webhook). Más reintentos alargan mucho la corrida:
  // un caso de reembolso que falla por un bug conocido tarda 15 min por intento. Se puede cambiar con PW_RETRIES.
  retries: process.env.PW_RETRIES ? Number(process.env.PW_RETRIES) : process.env.CI ? 1 : 0,
  workers: 1,
  // Los flujos con Mach esperan al pago, al webhook y a la transaccion en el panel: un test puede tardar varios minutos.
  timeout: 900_000,
  expect: { timeout: 15_000 },
  reporter: [
    ['./utils/reporter-progreso.ts'],
    // Publica la corrida en Zephyr solo con ZEPHYR_PUBLICAR=1 y ZEPHYR_AUTH_TOKEN (ver README, "Zephyr").
    ['./utils/reporter-zephyr.ts'],
    ['html'],
    ['junit', { outputFile: 'results.xml' }]
  ],
  use: {
    // Sesión que genera el proyecto "setup" (tests/auth.setup.ts): login en Shopify con 2FA por TOTP
    // y en el Panel Mach. Se reutiliza mientras siga viva.
    storageState: STORAGE_STATE,
    trace: 'on-first-retry',
    // La captura del momento de la falla queda en el reporte HTML.
    screenshot: 'only-on-failure',
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    viewport: { width: 1920, height: 1080 }
  },

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: CHROME,
    },

    {
      name: 'chromium',
      dependencies: AUTH_SETUP,
      use: CHROME,
    },
    
    {
      name: 'firefox',
      dependencies: AUTH_SETUP,
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      dependencies: AUTH_SETUP,
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],
});
