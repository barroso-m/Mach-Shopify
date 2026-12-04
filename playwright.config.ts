import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({
  path: path.resolve(__dirname, `.env`),
});

const STORAGE_STATE = path.resolve(__dirname, process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');
const AUTH_SETUP = process.env.SKIP_AUTH_SETUP ? [] : ['setup'];

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  // Secuencial: en el Panel Mach, "Completar/Fallar pagos pendientes" afecta a TODAS las
  // transacciones pendientes, así que dos tests en paralelo se pisarían los pagos (handoff, 4.3).
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['html'],
    ['junit', { outputFile: 'results.xml' }]
  ],
  use: {
    // Sesión que genera el proyecto "setup" (tests/auth.setup.ts): login en Shopify con 2FA por TOTP
    // y en el Panel Mach. Se reutiliza mientras siga viva. Con SKIP_AUTH_SETUP=1 se usa la sesión
    // ya guardada (p. ej. la de `npm run auth:save`) sin pasar por el setup.
    storageState: process.env.SKIP_AUTH_SETUP && !fs.existsSync(STORAGE_STATE) ? undefined : STORAGE_STATE,
    trace: 'on-first-retry',
    viewport: { width: 1920, height: 1080 }
  },

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
    },

    {
      name: 'chromium',
      dependencies: AUTH_SETUP,
      use: { 
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
        // Opcional: usar un Chromium ya instalado (p. ej. en entornos sin `npx playwright install`).
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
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
