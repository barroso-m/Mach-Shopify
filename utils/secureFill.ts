import { test, Locator } from '@playwright/test';

/**
 * Llena un campo sin mostrar el valor en el reporte HTML: figura como "Fill ******".
 * Ojo: en la traza el valor sí queda, en base64, que se decodifica sin ninguna clave. No compartir las trazas.
 */
export async function secureFill(locator: Locator, secretValue: string) {
  await test.step(`Fill ******`, async () => {
    const b64 = Buffer.from(secretValue).toString('base64');

    await locator.evaluate((node, encodedSecret) => {
      const input = node as HTMLInputElement;

      input.value = atob(encodedSecret);

      // Al escribir directo en el DOM, la página solo se entera del cambio por estos eventos.
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.dispatchEvent(new Event('blur', { bubbles: true }));
    }, b64);
  });
}
