import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Solo reglas que encuentran errores: un await que falta, código que no hace nada, un test.only olvidado.
// Del formato se ocupa Prettier. Cada regla apagada dice por qué.
export default defineConfig([
  globalIgnores(['_referencia/', 'playwright/', 'playwright-report/', 'test-results/', 'corridas/']),
  js.configs.recommended,
  {
    rules: {
      // Se usa para sacar los colores de la consola de los textos.
      'no-control-regex': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Las respuestas de Zephyr no tienen tipos publicados.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      // Los hooks y fixtures de Playwright son async aunque no esperen nada.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['tests/**/*.ts'],
    extends: [playwright.configs['flat/recommended']],
    rules: {
      // De estilo.
      'playwright/consistent-spacing-between-blocks': 'off',
      // Las esperas fijas son pausas entre reintentos: Mach y Shopify aplican los cambios solos y hay que volver a mirar.
      'playwright/no-wait-for-timeout': 'off',
      // Se usa como espera adicional, sin depender de que se cumpla.
      'playwright/no-networkidle': 'off',
      // Los casos que desinstalan la app se saltean sin ALLOW_APP_UNINSTALL=1.
      'playwright/no-skipped-test': ['error', { allowConditional: true }],
      // La limpieza y el armado de la orden dependen de cómo quedó la tienda, que es compartida.
      'playwright/no-conditional-in-test': 'off',
    },
  },
  {
    // El setup corta con un error que explica cómo renovar la sesión, no con un expect.
    files: ['tests/auth.setup.ts'],
    rules: { 'playwright/expect-expect': 'off' },
  },
]);
