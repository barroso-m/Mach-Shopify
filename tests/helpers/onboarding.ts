import { expect } from '@playwright/test';
import { OnboardingPage } from '../pages/Commerce/OnboardingPage-Commerce';
import { ShopifyAppsPage } from '../pages/Commerce/ShopifyAppsPage-Commerce';
import { ShopifyPaymentsSettingsPage } from '../pages/Commerce/ShopifyPaymentsSettingsPage-Commerce';

/**
 * Deja mach-stage conectada y con el medio de pago activo en Modo de prueba, desde cualquier estado: la desinstala si
 * está instalada, la reinstala y completa el onboarding con las llaves válidas. Es lo mismo que hace
 * `npm run onboarding:conectar`, para la limpieza de los casos que fallan (la tienda es compartida).
 */
export async function reconectarTienda(apps: ShopifyAppsPage, onboarding: OnboardingPage, pagos: ShopifyPaymentsSettingsPage) {
  await apps.reinstalarHastaOnboarding();
  await onboarding.abrirFormulario();
  await onboarding.conectarConLlavesValidas();
  expect(await onboarding.isSuccessMessageVisible(), 'Limpieza: la tienda debe quedar conectada').toBe(true);
  await pagos.activarMachEnModoPrueba();
}
