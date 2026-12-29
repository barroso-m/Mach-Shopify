import { chromium } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Guarda la sesión iniciada a mano en un Chrome común (playwright/.auth/session.json).
 *
 * Shopify bloquea el login cuando el navegador lo maneja Playwright: el hCaptcha de la pantalla
 * del email rebota y la página vuelve a /lookup en loop. La vuelta es loguearse en un Chrome
 * normal y copiar de ahí las cookies:
 *
 *   1. `npm run auth:chrome`  -> abre Chrome con el puerto de depuración (perfil aparte).
 *   2. Login a mano en Shopify (y, si se quiere, en el Panel Mach) en esa ventana.
 *   3. `npm run auth:save`    -> este script, que vuelca la sesión a session.json.
 *
 * Después los tests corren normal: `npm test`.
 */
const CDP_URL = process.env.CDP_URL || 'http://localhost:9222';
const STORAGE_STATE = path.resolve(process.cwd(), process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');

async function main() {
  console.log(`Conectando al Chrome abierto en ${CDP_URL} ...`);
  const browser = await chromium.connectOverCDP(CDP_URL).catch(() => {
    throw new Error(
      `No hay ningún Chrome escuchando en ${CDP_URL}. Abrirlo primero con \`npm run auth:chrome\` y loguearse a mano en Shopify.`,
    );
  });

  const contexto = browser.contexts()[0];
  if (!contexto) throw new Error('El Chrome conectado no tiene ninguna ventana abierta.');

  const estado = await contexto.storageState();
  const dominios = new Set(estado.cookies.map((c) => c.domain.replace(/^\./, '')));
  const logueadoEnShopify = estado.cookies.some(
    (c) => c.domain.includes('shopify.com') && /master_device_id|_secure_session_id|_shopify_y/.test(c.name),
  );

  fs.mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });
  fs.writeFileSync(STORAGE_STATE, JSON.stringify(estado, null, 2));

  console.log(`Sesión guardada en ${STORAGE_STATE}`);
  console.log(`  cookies: ${estado.cookies.length} (dominios: ${[...dominios].join(', ') || 'ninguno'})`);
  console.log(
    `  pestañas abiertas: ${
      contexto
        .pages()
        .map((p) => p.url())
        .join(' | ') || 'ninguna'
    }`,
  );
  if (!logueadoEnShopify) {
    console.warn('  ⚠ No se ven cookies de sesión de Shopify: revisar que el login en esa ventana esté hecho.');
  }

  await browser.close();
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
