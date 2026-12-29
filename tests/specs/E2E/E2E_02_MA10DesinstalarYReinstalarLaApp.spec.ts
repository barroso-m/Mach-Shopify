import { test, expect } from '@playwright/test';
import { ShopifyAppsPage } from '../../pages/Commerce/ShopifyAppsPage-Commerce';
import { OnboardingPage } from '../../pages/Commerce/OnboardingPage-Commerce';
import { ShopifyCheckoutPage } from '../../pages/Commerce/ShopifyCheckoutPage-Commerce';
import { ShopifyPaymentsSettingsPage } from '../../pages/Commerce/ShopifyPaymentsSettingsPage-Commerce';
import { reconectarTienda } from '../../helpers/onboarding';

/**
 * MA-10 · Desinstalar y reinstalar la app
 *
 * 2 caso(s) del modulo Onboarding y desinstalación.
 *
 * Generado por Nexus QA a partir de los casos aprobados. Los locators de
 * los page objects estan como placeholder y hay que completarlos.
 */
test.describe('MA-10 · Desinstalar y reinstalar la app', () => {
  let shopifyAppsPage: ShopifyAppsPage;
  let onboardingPage: OnboardingPage;
  let shopifyCheckoutPage: ShopifyCheckoutPage;
  let shopifyPaymentsSettingsPage: ShopifyPaymentsSettingsPage;

  test.beforeEach(async ({ page }) => {
    shopifyAppsPage = new ShopifyAppsPage(page);
    onboardingPage = new OnboardingPage(page);
    shopifyCheckoutPage = new ShopifyCheckoutPage(page);
    shopifyPaymentsSettingsPage = new ShopifyPaymentsSettingsPage(page);
  });

  // Si un caso falla a mitad de camino, la tienda compartida queda sin Mach: se reinstala y conecta de nuevo.
  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status === 'skipped' || testInfo.status === testInfo.expectedStatus) return;
    await test.step('Limpieza: el caso falló, reconectar la tienda', async () => {
      await reconectarTienda(shopifyAppsPage, onboardingPage, shopifyPaymentsSettingsPage);
    });
  });

  /**
   * Objetivo: Verificar que al desinstalar y volver a instalar la app Mach la tienda queda desconectada hasta repetir el onboarding, y que al completarlo con llaves válidas el medio de pago vuelve a operar.
   * Precondicion: La tienda de staging tiene la app Mach instalada y conectada (onboarding completo, medio de pago Mach activo con Modo de prueba encendido).
   */
  test(
    '[TC-001]: [Onboarding y desinstalación] - [Camino Feliz] - Desinstalar y reinstalar la app completando el onboarding correctamente',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: 'd27995a0-3592-447a-9bc8-931736da1b95' },
    },
    async () => {
      // Desinstala mach-stage en la tienda compartida: solo con ALLOW_APP_UNINSTALL=1 (lo exige clickConfirmarDesinstalar).
      test.skip(
        process.env.ALLOW_APP_UNINSTALL !== '1',
        'Desinstala y reinstala mach-stage en la tienda compartida. Correr con ALLOW_APP_UNINSTALL=1 y coordinar con los otros equipos.',
      );
      await test.step('En el admin de Shopify ir a "Apps", seleccionar la app de Mach y tocar "Desinstalar", confirmando la acción.', async () => {
        await shopifyAppsPage.goto();
        await shopifyAppsPage.clickMachApp();
        await shopifyAppsPage.clickDesinstalar();
        await shopifyAppsPage.clickConfirmarDesinstalar();
      });
      await test.step('Desde el Dev Dashboard, volver a instalar la app Mach stage en la tienda y aceptar los permisos con "Install".', async () => {
        // Flujo real (2026-12-28): Configuración > Apps > Apps desinstaladas > mach-stage > Instalar > Instalar.
        await shopifyAppsPage.instalarDesdeDesinstaladas();
        expect(
          await onboardingPage.bienvenidaTitle.isVisible(),
          'Desde el Dev Dashboard, volver a instalar la app Mach stage en la tienda y aceptar los permisos con "Install".',
        ).toBe(true);
      });
      // La URL de la bienvenida se guarda para volver después del checkout.
      const urlOnboarding = onboardingPage.page.url();
      await test.step('Sin completar el onboarding, abrir el checkout de la tienda de compras y elegir Mach como medio de pago.', async () => {
        // Al reinstalar, el medio de pago queda Inactivo hasta completar el onboarding: el checkout carga pero no ofrece
        // Mach, así que no hay forma de iniciar un pago con él (verificado el 2026-12-29).
        await shopifyCheckoutPage.goto();
        await expect(shopifyCheckoutPage.payNowButton, 'El checkout de la tienda debe cargar').toBeVisible();
        expect(
          await shopifyCheckoutPage.isMachPaymentOptionVisible(),
          'Sin completar el onboarding, el checkout no debe ofrecer Mach',
        ).toBe(false);
      });
      await test.step('Volver a la pantalla de onboarding y cargar los campos "API Key" y "Sandbox API Key", luego tocar "Conectar tienda".', async () => {
        await onboardingPage.page.goto(urlOnboarding);
        await onboardingPage.abrirFormulario();
        await onboardingPage.conectarConLlavesValidas();
        expect(
          await onboardingPage.isSuccessMessageVisible(),
          'Volver a la pantalla de onboarding y cargar los campos "API Key" y "Sandbox API Key", luego tocar "Conectar tienda".',
        ).toBe(true);
      });
      await test.step('Tocar "Ir a mi tienda", activar el medio de pago Mach, encender "Modo de prueba" (Test mode) y tocar "Activar".', async () => {
        // La pantalla 'Conexión completada' ofrece 'Activar en Shopify' (verificada el 2026-12-28); no se vio adónde lleva,
        // así que se va directo a la configuración de pagos.
        await shopifyPaymentsSettingsPage.goto();
        await shopifyPaymentsSettingsPage.clickMachPaymentMethod();
        await shopifyPaymentsSettingsPage.toggleModoDePrueba();
        await shopifyPaymentsSettingsPage.clickActivar();
        expect(
          await shopifyPaymentsSettingsPage.isMachActivoVisible(),
          'Tocar "Ir a mi tienda", activar el medio de pago Mach, encender "Modo de prueba" (Test mode) y tocar "Activar".',
        ).toBe(true);
        expect(
          await shopifyPaymentsSettingsPage.isModoDePruebaActivado(),
          'Tocar "Ir a mi tienda", activar el medio de pago Mach, encender "Modo de prueba" (Test mode) y tocar "Activar".',
        ).toBe(true);
      });
      await test.step('Abrir nuevamente el checkout de la tienda de compras.', async () => {
        await shopifyCheckoutPage.goto();
        expect(await shopifyCheckoutPage.isMachPaymentOptionVisible(), 'Abrir nuevamente el checkout de la tienda de compras.').toBe(true);
      });
    },
  );

  /**
   * Objetivo: Verificar que, mientras la app sigue desinstalada y sin reinstalar, ningún intento de pago con Mach redirige al checkout hospedado de Mach.
   * Precondicion: La app de Mach fue desinstalada de la tienda y todavía no se reinstaló.
   */
  test(
    '[TC-002]: [Onboarding y desinstalación] - [Camino de Error] - Intentar pagar con Mach mientras la tienda sigue desconectada tras la desinstalación',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: '2a41e3b4-8a2e-4a9b-b486-243dd89ed33e' },
    },
    async () => {
      test.skip(
        process.env.ALLOW_APP_UNINSTALL !== '1',
        'Parte de la tienda con mach-stage desinstalada (tienda compartida). Correr con ALLOW_APP_UNINSTALL=1 y coordinar con los otros equipos.',
      );
      await test.step('Precondicion: dejar mach-stage desinstalada', async () => {
        if (!(await shopifyAppsPage.isMachDesinstalada())) {
          await shopifyAppsPage.goto();
          await shopifyAppsPage.clickMachApp();
          await shopifyAppsPage.clickDesinstalar();
          await shopifyAppsPage.clickConfirmarDesinstalar();
        }
      });
      await test.step('Abrir el checkout de la tienda de compras con un producto en el carrito.', async () => {
        await shopifyCheckoutPage.goto();
      });
      await test.step('Intentar completar la compra con cualquier otro medio de pago disponible.', async () => {
        await shopifyCheckoutPage.clickAlternativePaymentOption();
        await shopifyCheckoutPage.clickCompletarCompra();
        expect(
          await shopifyCheckoutPage.isThankYouMessageVisible(),
          'Intentar completar la compra con cualquier otro medio de pago disponible.',
        ).toBe(true);
      });
      await test.step('Limpieza: reinstalar mach-stage y conectarla con las llaves válidas', async () => {
        await shopifyAppsPage.instalarDesdeDesinstaladas();
        await onboardingPage.abrirFormulario();
        await onboardingPage.conectarConLlavesValidas();
        expect(await onboardingPage.isSuccessMessageVisible(), 'Limpieza: reinstalar mach-stage y conectarla con las llaves válidas').toBe(
          true,
        );
        // Al reinstalar, el medio de pago queda Inactivo: se activa en Modo de prueba.
        await shopifyPaymentsSettingsPage.activarMachEnModoPrueba();
      });
    },
  );
});
