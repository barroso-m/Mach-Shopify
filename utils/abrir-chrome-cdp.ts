import { spawn } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Abre un Chrome común con el puerto de depuración (`npm run auth:chrome`).
 *
 * Es el plan B de `npm run auth:login`: si Shopify muestra un captcha visible (pasa cuando hubo
 * varios intentos seguidos) se hace el login a mano en esta ventana y después `npm run auth:save`
 * vuelca la sesión a playwright/.auth/session.json.
 *
 * El perfil es propio del proyecto, así que no toca el Chrome de uso diario.
 */
const PERFIL = path.resolve(process.cwd(), 'playwright/.auth/chrome-cdp-profile');
const PUERTO = Number(process.env.CDP_PORT || 9222);
const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

if (!fs.existsSync(CHROME_PATH)) {
  console.error(`No encuentro Chrome en ${CHROME_PATH}. Definir CHROME_PATH en el .env.`);
  process.exit(1);
}

const chrome = spawn(
  CHROME_PATH,
  [
    `--remote-debugging-port=${PUERTO}`,
    `--user-data-dir=${PERFIL}`,
    '--disable-blink-features=AutomationControlled',
    '--no-first-run',
    '--no-default-browser-check',
    process.env.COMMERCE_SHOPIFY_LOGIN_URL || 'about:blank',
  ],
  { detached: true, stdio: 'ignore' },
);
chrome.unref();

console.log(`Chrome abierto en el puerto ${PUERTO} (perfil ${PERFIL}).`);
console.log('1. Iniciar sesión en Shopify en esa ventana (y en el Panel Mach, si se quiere).');
console.log('2. Dejarla abierta y correr `npm run auth:save` para guardar la sesión.');
