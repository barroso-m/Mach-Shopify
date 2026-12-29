import { Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { PanelMachLoginPage } from '../pages/Commerce/PanelMachLoginPage-Commerce';
import { PanelMachTransaccionesPage } from '../pages/Commerce/PanelMachTransaccionesPage-Commerce';
import { EventoWebhook, PanelMachWebhooksPage } from '../pages/Commerce/PanelMachWebhooksPage-Commerce';

/**
 * Minutos que tarda Mach staging en expirar un pago que nadie resolvió. 20 es el vencimiento que usa la suite de
 * BCI-Magento contra el mismo Panel Mach (QA.Automation.Integrations, utils/sembradoExpiracion.ts). Se puede
 * cambiar con MACH_EXPIRACION_MIN.
 */
export const minutosExpiracionMach = (): number => Number(process.env.MACH_EXPIRACION_MIN || 20);

/** URL del webhook del conector Shopify en el Panel Mach (modo Pruebas). Es el único que tocan los tests. */
export const URL_WEBHOOK_CONECTOR =
  process.env.COMMERCE_PANEL_MACH_WEBHOOK_URL || 'https://mach-external-ecommerce-api-staging.soymach.com/api/v1/webhooks/mach/status';

/**
 * Eventos originales del webhook mientras un test lo tiene editado. Si la corrida se corta antes de restaurarlo
 * (proceso matado, timeout del worker), el archivo queda y el setup lo restaura en la corrida siguiente.
 */
const WEBHOOK_ORIGINAL = path.resolve(__dirname, '..', '..', 'playwright', '.auth', 'webhook-original.json');

/**
 * Abre el Historial de transacciones del Panel Mach staging en modo Pruebas.
 * Si la sesión guardada no tiene token (o venció), hace login con las credenciales del .env.
 * El login del panel no tiene doble factor ni Cloudflare, así que se puede automatizar siempre.
 */
export async function abrirPanelMachEnPruebas(page: Page): Promise<PanelMachTransaccionesPage> {
  const transacciones = new PanelMachTransaccionesPage(page);
  await page.goto(process.env.COMMERCE_PANEL_MACH_TRANSACCIONES_URL || '');
  // Sin sesión, la SPA redirige a /auth/sign-in.
  await page.waitForURL(/\/(payments|auth\/sign-in)/);
  const login = new PanelMachLoginPage(page);
  const necesitaLogin = await Promise.race([
    login.emailInput.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true),
    transacciones.pageTitle.waitFor({ state: 'visible', timeout: 15_000 }).then(() => false),
  ]);
  if (necesitaLogin) {
    await login.login(process.env.COMMERCE_PANEL_MACH_USERNAME || '', process.env.COMMERCE_PANEL_MACH_PASSWORD || '');
    // Si Cognito falla (p. ej. "PreTokenGeneration failed"), el panel muestra el snackbar de error.
    const resultado = await Promise.race([
      page.waitForURL((u) => !u.pathname.startsWith('/auth/'), { timeout: 30_000 }).then(() => 'ok'),
      login.errorSnackbar.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error'),
    ]);
    if (resultado === 'error') {
      throw new Error(`Login del Panel Mach rechazado por el backend de Mach: ${await login.errorSnackbar.innerText()}`);
    }
    await page.goto(process.env.COMMERCE_PANEL_MACH_TRANSACCIONES_URL || '');
  }
  await transacciones.pageTitle.waitFor({ state: 'visible' });
  await transacciones.asegurarModoPruebas();
  return transacciones;
}

/** Abre la pantalla de Webhooks del Panel Mach en modo Pruebas (con login si hace falta). */
async function abrirWebhooksEnPruebas(page: Page): Promise<PanelMachWebhooksPage> {
  await abrirPanelMachEnPruebas(page);
  const webhooks = new PanelMachWebhooksPage(page);
  await webhooks.goto();
  return webhooks;
}

/**
 * Saca eventos del webhook del conector y devuelve la función que lo deja como estaba.
 * Los eventos originales se guardan en disco antes de editar, para poder restaurarlos aunque la corrida se corte.
 * Uso en un spec: guardar la función y llamarla en test.afterEach (corre aunque el test falle o se pase de tiempo).
 */
export async function quitarEventosWebhookConector(page: Page, quitar: EventoWebhook[]): Promise<() => Promise<void>> {
  const webhooks = await abrirWebhooksEnPruebas(page);
  const originales = await webhooks.leerEventosActivos(URL_WEBHOOK_CONECTOR);
  // Si quedó un original de una corrida cortada, ese es el bueno (lo de ahora puede ser el estado editado).
  const aRestaurar: EventoWebhook[] = fs.existsSync(WEBHOOK_ORIGINAL)
    ? (JSON.parse(fs.readFileSync(WEBHOOK_ORIGINAL, 'utf8')) as { eventos: EventoWebhook[] }).eventos
    : originales;
  fs.writeFileSync(WEBHOOK_ORIGINAL, JSON.stringify({ url: URL_WEBHOOK_CONECTOR, eventos: aRestaurar }, null, 2));
  await webhooks.editarEventos(
    URL_WEBHOOK_CONECTOR,
    aRestaurar.filter((e) => !quitar.includes(e)),
  );
  return () => restaurarWebhookConector(page);
}

/** Deja el webhook del conector con los eventos guardados por quitarEventosWebhookConector. Si no hay nada guardado, no hace nada. */
export async function restaurarWebhookConector(page: Page) {
  if (!fs.existsSync(WEBHOOK_ORIGINAL)) return;
  const { url, eventos } = JSON.parse(fs.readFileSync(WEBHOOK_ORIGINAL, 'utf8')) as { url: string; eventos: EventoWebhook[] };
  const webhooks = await abrirWebhooksEnPruebas(page);
  await webhooks.editarEventos(url, eventos);
  fs.unlinkSync(WEBHOOK_ORIGINAL);
}
