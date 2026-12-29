import { test, expect } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { OnboardingPage } from '../../pages/Commerce/OnboardingPage-Commerce';
import { ShopifyAppsPage } from '../../pages/Commerce/ShopifyAppsPage-Commerce';
import { ShopifyPaymentsSettingsPage } from '../../pages/Commerce/ShopifyPaymentsSettingsPage-Commerce';
import { reconectarTienda } from '../../helpers/onboarding';

/**
 * MA-01 · Onboarding: llaves válidas, inválidas y de ambiente cruzado
 *
 * 5 caso(s) del modulo Onboarding y desinstalación.
 *
 * Flujo real (verificado el 2026-12-28, confirmado por desarrollo): el onboarding solo aparece al instalar la app,
 * desde Configuración > Apps > Apps desinstaladas > mach-stage > Instalar. Abrir la app ya instalada no lleva al
 * onboarding. Por eso cada caso desinstala y reinstala mach-stage, que es una tienda COMPARTIDA: los casos 001 a 004
 * solo corren con ALLOW_APP_UNINSTALL=1, y todos terminan con la tienda conectada con las llaves válidas.
 *
 * Diferencias con el caso de Nexus QA:
 * - Con un campo vacío, el botón "Conectar cuenta" queda deshabilitado: no se puede tocar (TC-001 paso 1 y TC-002).
 * - Una llave inválida lleva a la pantalla "No fue posible conectar tu cuenta"; "Reintentar" vuelve al formulario
 *   con los dos campos vacíos, así que hay que cargar las dos llaves de nuevo (TC-001 y TC-004).
 */
const SKIP_DESINSTALAR =
  'Desinstala y reinstala mach-stage en la tienda compartida (mientras tanto nadie puede pagar con Mach). Correr con ALLOW_APP_UNINSTALL=1 y coordinar con los otros equipos.';

test.describe('MA-01 · Onboarding: llaves válidas, inválidas y de ambiente cruzado', () => {
  let onboardingPage: OnboardingPage;
  let shopifyAppsPage: ShopifyAppsPage;
  let shopifyPaymentsSettingsPage: ShopifyPaymentsSettingsPage;

  test.beforeEach(async ({ page }) => {
    onboardingPage = new OnboardingPage(page);
    shopifyAppsPage = new ShopifyAppsPage(page);
    shopifyPaymentsSettingsPage = new ShopifyPaymentsSettingsPage(page);
  });

  // Al reinstalar la app, el medio de pago Mach stage queda Inactivo: después de cada caso que reinstala, se vuelve
  // a activar en Modo de prueba para no dejar la tienda compartida sin Mach.
  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status === 'skipped' || /TC-005/.test(testInfo.title)) return;
    if (testInfo.status !== testInfo.expectedStatus) {
      await test.step('Limpieza: el caso falló, reconectar la tienda', async () => {
        await reconectarTienda(shopifyAppsPage, onboardingPage, shopifyPaymentsSettingsPage);
      });
      return;
    }
    await test.step('Limpieza: activar Mach stage en Modo de prueba', async () => {
      await shopifyPaymentsSettingsPage.activarMachEnModoPrueba();
    });
  });

  /** Precondición común: app reinstalada y parado en el formulario "Ingresa tu API Key". */
  async function llegarAlFormulario() {
    await test.step('Precondicion: desinstalar y reinstalar mach-stage desde Apps desinstaladas y abrir el formulario de llaves', async () => {
      await shopifyAppsPage.reinstalarHastaOnboarding();
      await onboardingPage.abrirFormulario();
    });
  }

  /** Deja la tienda conectada para no cortar los pagos con Mach a los demás. */
  async function dejarTiendaConectada() {
    await test.step('Limpieza: volver a conectar la tienda con las llaves válidas', async () => {
      if (await onboardingPage.errorTitle.isVisible().catch(() => false)) await onboardingPage.clickReintentar();
      await onboardingPage.conectarConLlavesValidas();
      expect(await onboardingPage.isSuccessMessageVisible(), 'Limpieza: volver a conectar la tienda con las llaves válidas').toBe(true);
    });
  }

  /**
   * Objetivo: Verificar que el formulario de onboarding solo conecta la tienda cuando ambas llaves son correctas y están cada una en su campo, y que rechaza los demás casos con el mensaje correspondiente.
   * Precondicion: App Mach stage instalada en la tienda de staging y parado en la pantalla de onboarding ("Ingresa tu API Key de MACH para comercios y conecta tu tienda"); si la tienda ya estaba conectada, se ejecutó antes la desinstalación y reinstalación de la app para volver a esta pantalla.
   */
  test(
    '[TC-001]: [Onboarding y desinstalación] - [Camino Alterno] - Validar onboarding con llaves vacías, inválidas, cruzadas y válidas',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: 'a030218f-57d3-4dc3-9e5c-20693ed26d15' },
    },
    async () => {
      test.skip(process.env.ALLOW_APP_UNINSTALL !== '1', SKIP_DESINSTALAR);
      await llegarAlFormulario();
      await test.step('Dejar vacío el campo "Sandbox API Key", completar el campo "API Key" con una llave válida de modo Productivo y tocar "Conectar tienda"', async () => {
        await onboardingPage.fillApiKey(process.env.COMMERCE_VALID_PROD_API_KEY || '');
        // Con un campo vacío el botón queda deshabilitado: el formulario no se puede enviar.
        expect(
          await onboardingPage.isConectarHabilitado(),
          'Dejar vacío el campo "Sandbox API Key", completar el campo "API Key" con una llave válida de modo Productivo y tocar "Conectar tienda"',
        ).toBe(false);
      });
      await test.step('Completar ambos campos y cargar en el campo "API Key" una cadena que no corresponda a ninguna llave real, y tocar "Conectar tienda"', async () => {
        await onboardingPage.fillApiKey(faker.string.alphanumeric(10));
        await onboardingPage.fillSandboxApiKey(process.env.COMMERCE_VALID_SANDBOX_API_KEY || '');
        await onboardingPage.clickConectarTienda();
        expect(
          await onboardingPage.isErrorMessageVisible(),
          'Completar ambos campos y cargar en el campo "API Key" una cadena que no corresponda a ninguna llave real, y tocar "Conectar tienda"',
        ).toBe(true);
      });
      await test.step('Cargar en el campo "API Key" la llave real de modo Pruebas y en el campo "Sandbox API Key" la llave real de modo Productivo (invertidas), y tocar "Conectar tienda"', async () => {
        await onboardingPage.clickReintentar();
        await onboardingPage.fillApiKey(process.env.COMMERCE_VALID_SANDBOX_API_KEY || '');
        await onboardingPage.fillSandboxApiKey(process.env.COMMERCE_VALID_PROD_API_KEY || '');
        await onboardingPage.clickConectarTienda();
        expect(
          await onboardingPage.isErrorMessageVisible(),
          'Cargar en el campo "API Key" la llave real de modo Pruebas y en el campo "Sandbox API Key" la llave real de modo Productivo (invertidas), y tocar "Conectar tienda"',
        ).toBe(true);
      });
      await test.step('Cargar en el campo "API Key" la llave real de modo Productivo y en el campo "Sandbox API Key" la llave real de modo Pruebas, cada una en su campo correspondiente, y tocar "Conectar tienda"', async () => {
        await onboardingPage.clickReintentar();
        await onboardingPage.conectarConLlavesValidas();
        expect(
          await onboardingPage.isSuccessMessageVisible(),
          'Cargar en el campo "API Key" la llave real de modo Productivo y en el campo "Sandbox API Key" la llave real de modo Pruebas, cada una en su campo correspondiente, y tocar "Conectar tienda"',
        ).toBe(true);
      });
    },
  );

  /**
   * Objetivo: Comprobar que el formulario de onboarding no avanza si se intenta conectar sin cargar ninguna de las dos llaves.
   * Precondicion: App Mach stage instalada y parado en la pantalla de onboarding, con los campos "API Key" y "Sandbox API Key" sin completar.
   */
  test(
    '[TC-002]: [Onboarding y desinstalación] - [Camino de Error] - Validar que dejar ambos campos vacíos impide conectar la tienda',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: 'f425b536-e3d9-4976-a5a3-9909d19f61c7' },
    },
    async () => {
      test.skip(process.env.ALLOW_APP_UNINSTALL !== '1', SKIP_DESINSTALAR);
      await llegarAlFormulario();
      await test.step('Sin completar ningún campo, tocar "Conectar tienda"', async () => {
        // Con los dos campos vacíos el botón queda deshabilitado y el formulario sigue en pantalla.
        expect(await onboardingPage.isConectarHabilitado(), 'Sin completar ningún campo, tocar "Conectar tienda"').toBe(false);
        expect(await onboardingPage.isFormTitleVisible(), 'Sin completar ningún campo, tocar "Conectar tienda"').toBe(true);
      });
      await dejarTiendaConectada();
    },
  );

  /**
   * Objetivo: Verificar que una llave correcta mal formateada con espacios en blanco es tratada como inválida y no conecta la tienda.
   * Precondicion: App Mach stage instalada y parado en la pantalla de onboarding, con ambas llaves válidas disponibles.
   */
  test(
    '[TC-003]: [Onboarding y desinstalación] - [Camino de Error] - Validar error al ingresar una llave válida con espacios adicionales al inicio o al final',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: '00c582d8-8a3b-4358-844a-74475674e430' },
    },
    async () => {
      test.skip(process.env.ALLOW_APP_UNINSTALL !== '1', SKIP_DESINSTALAR);
      await llegarAlFormulario();
      await test.step('Completar el campo "API Key" con la llave válida de modo Productivo agregando un espacio en blanco al inicio y al final del valor, completar "Sandbox API Key" con la llave válida de modo Pruebas, y tocar "Conectar tienda"', async () => {
        await onboardingPage.fillApiKey(` ${process.env.COMMERCE_VALID_PROD_API_KEY || ''} `);
        await onboardingPage.fillSandboxApiKey(process.env.COMMERCE_VALID_SANDBOX_API_KEY || '');
        await onboardingPage.clickConectarTienda();
        expect(
          await onboardingPage.isErrorMessageVisible(),
          'Completar el campo "API Key" con la llave válida de modo Productivo agregando un espacio en blanco al inicio y al final del valor, completar "Sandbox API Key" con la llave válida de modo Pruebas, y tocar "Conectar tienda"',
        ).toBe(true);
      });
      await dejarTiendaConectada();
    },
  );

  /**
   * Objetivo: Comprobar que tras un intento fallido de conexión, corregir los valores y volver a tocar "Conectar tienda" permite completar el onboarding correctamente.
   * Precondicion: App Mach stage instalada y parado en la pantalla de onboarding, con ambas llaves válidas disponibles.
   */
  test(
    '[TC-004]: [Onboarding y desinstalación] - [Camino Alterno] - Validar que se puede reintentar la conexión después de un error sin perder la posibilidad de completar el onboarding',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: 'cef7a77f-7bb9-484d-ad75-51441338f0cd' },
    },
    async () => {
      test.skip(process.env.ALLOW_APP_UNINSTALL !== '1', SKIP_DESINSTALAR);
      await llegarAlFormulario();
      await test.step('Cargar una llave inventada en el campo "API Key" y una llave válida en "Sandbox API Key", y tocar "Conectar tienda"', async () => {
        await onboardingPage.fillApiKey(faker.string.alphanumeric(10));
        await onboardingPage.fillSandboxApiKey(process.env.COMMERCE_VALID_SANDBOX_API_KEY || '');
        await onboardingPage.clickConectarTienda();
        expect(
          await onboardingPage.isErrorMessageVisible(),
          'Cargar una llave inventada en el campo "API Key" y una llave válida en "Sandbox API Key", y tocar "Conectar tienda"',
        ).toBe(true);
      });
      await test.step('Sin recargar la página, corregir el campo "API Key" con la llave válida de modo Productivo y tocar nuevamente "Conectar tienda"', async () => {
        // "Reintentar" vuelve al formulario con los dos campos vacíos: se cargan las dos llaves de nuevo.
        await onboardingPage.clickReintentar();
        await onboardingPage.conectarConLlavesValidas();
        expect(
          await onboardingPage.isSuccessMessageVisible(),
          'Sin recargar la página, corregir el campo "API Key" con la llave válida de modo Productivo y tocar nuevamente "Conectar tienda"',
        ).toBe(true);
      });
    },
  );

  /**
   * Objetivo: Verificar que, con la tienda ya conectada a Mach, no es posible volver a cargar llaves desde una pantalla de onboarding accesible sin haber desinstalado la app primero.
   * Precondicion: Tienda ya conectada a Mach mediante un onboarding previo exitoso.
   */
  test(
    '[TC-005]: [Onboarding y desinstalación] - [Camino Alterno] - Validar que acceder a la pantalla de onboarding con la tienda ya conectada no permite reconectar sin pasar antes por la desinstalación',
    {
      tag: ['@onboardingydesinstalacion', '@E2E'],
      annotation: { type: 'nexus-qa-caso', description: '74f67a77-62fc-412b-b0bd-284b3df35b6c' },
    },
    async ({ page }) => {
      await test.step('Intentar volver a abrir la pantalla de onboarding desde la app ya conectada, por ejemplo reabriendo la app desde el Dev Dashboard', async () => {
        // Con la app instalada, la única forma de abrirla es Configuración > Apps > mach-stage > Abrir app,
        // que no lleva al formulario de llaves (flujo no contemplado, confirmado por desarrollo el 2026-12-28).
        const apps = (process.env.COMMERCE_SHOPIFY_APPS_URL || 'https://admin.shopify.com/store/mach-stage/settings/apps').replace(
          /\/settings\/apps\/?$/,
          '',
        );
        await page.goto(`${apps}/apps/mach-stage`);
        expect(
          await onboardingPage.isFormTitleVisible(),
          'Intentar volver a abrir la pantalla de onboarding desde la app ya conectada, por ejemplo reabriendo la app desde el Dev Dashboard',
        ).toBe(false);
        await shopifyPaymentsSettingsPage.goto();
        // "Activa" solo aparece en el detalle del proveedor; en el listado dice "Modo de prueba".
        await shopifyPaymentsSettingsPage.clickMachPaymentMethod();
        expect(
          await shopifyPaymentsSettingsPage.isMachActivoVisible(),
          'Intentar volver a abrir la pantalla de onboarding desde la app ya conectada, por ejemplo reabriendo la app desde el Dev Dashboard',
        ).toBe(true);
      });
    },
  );
});
