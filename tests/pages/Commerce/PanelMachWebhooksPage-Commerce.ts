import { Page, Locator } from '@playwright/test';

/** Eventos de transacciones que ofrece el formulario de webhooks del Panel Mach. */
export type EventoWebhook =
  'Pago completado' | 'Pago expirado' | 'Pago reversado' | 'Pago fallido' | 'Reembolso completado' | 'Reembolso fallido';

/**
 * Page object de PanelMachWebhooks (Commerce).
 * URL: https://pay-staging.somosmach.com/settings/developers/webhooks (Configuraciones > Para desarrolladores > Webhooks)
 *
 * Prioridad: data-test -> test-id -> id -> getByRole -> name
 * - La app (Angular Material) no expone data-test ni test-id, ni ids propios.
 * - Las tarjetas del listado no tienen rol: se toma el <div> de la tarjeta (borde inferior redondeado) que contiene
 *   la URL del webhook y su botón "Editar". Los eventos activos son los <div> chip dentro de la tarjeta.
 * - En "Editar webhook" los eventos son un listbox con option + aria-selected: un clic prende o apaga el evento.
 *   El botón "Editar webhook" queda disabled hasta tildar "Sí, deseo editar mi webhook.". La URL es de solo lectura.
 *
 * Verificado contra el panel staging en modo Pruebas el 2026-12-22.
 * ATENCIÓN: el panel de staging es compartido (en el mismo comercio hay webhooks de Jumpseller y BCI). Solo se toca
 * la tarjeta cuya URL se pasa por parámetro.
 */
export class PanelMachWebhooksPage {
  readonly page: Page;

  /** Título 'Listado de webhooks' */
  readonly listadoTitle: Locator;
  /** Título 'Editar webhook' del formulario de edición */
  readonly editarTitle: Locator;
  /** Checkbox 'Sí, deseo editar mi webhook.' que habilita el guardado */
  readonly confirmarEdicionCheckbox: Locator;
  /** Botón 'Editar webhook' que guarda los cambios */
  readonly guardarButton: Locator;
  /** Botón 'Cancelar' del formulario de edición */
  readonly cancelarButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.listadoTitle = page.getByRole('heading', { name: 'Listado de webhooks', exact: true });
    this.editarTitle = page.getByRole('heading', { name: 'Editar webhook', exact: true });
    this.confirmarEdicionCheckbox = page.getByRole('checkbox', { name: 'Sí, deseo editar mi webhook.' });
    this.guardarButton = page.getByRole('button', { name: 'Editar webhook', exact: true });
    this.cancelarButton = page.getByRole('button', { name: 'Cancelar', exact: true });
  }

  /** Tarjeta del listado correspondiente a la URL del webhook. */
  tarjeta(urlWebhook: string): Locator {
    return this.page
      .locator('div.rounded-lg.border-b')
      .filter({ hasText: urlWebhook })
      .filter({ has: this.page.getByRole('button', { name: 'Editar' }) });
  }

  /** Opción de un evento en el formulario de edición. */
  eventoOption(evento: EventoWebhook): Locator {
    return this.page.getByRole('option', { name: evento, exact: true });
  }

  async goto() {
    const base = new URL(process.env.COMMERCE_PANEL_MACH_TRANSACCIONES_URL || 'https://pay-staging.somosmach.com/payments');
    await this.page.goto(new URL('/settings/developers/webhooks', base).toString());
    await this.listadoTitle.waitFor({ state: 'visible' });
  }

  /** Eventos activos que muestra la tarjeta del webhook en el listado. */
  async leerEventosActivos(urlWebhook: string): Promise<EventoWebhook[]> {
    const tarjeta = this.tarjeta(urlWebhook);
    await tarjeta.waitFor({ state: 'visible' });
    const chips = await tarjeta.locator('span.flex-wrap > div').allInnerTexts();
    return chips.map((c) => c.trim()).filter(Boolean) as EventoWebhook[];
  }

  /**
   * Deja el webhook con exactamente los eventos dados: abre "Editar", prende o apaga cada evento según haga falta,
   * confirma y guarda. Si ya estaba así no guarda nada. Al volver al listado verifica que el cambio haya quedado.
   */
  async editarEventos(urlWebhook: string, eventos: EventoWebhook[]) {
    const actuales = await this.leerEventosActivos(urlWebhook);
    const deseados = new Set(eventos);
    if (actuales.length === deseados.size && actuales.every((e) => deseados.has(e))) return;

    await this.tarjeta(urlWebhook).getByRole('button', { name: 'Editar' }).click();
    await this.editarTitle.waitFor({ state: 'visible' });
    const todos: EventoWebhook[] = [
      'Pago completado',
      'Pago expirado',
      'Pago reversado',
      'Pago fallido',
      'Reembolso completado',
      'Reembolso fallido',
    ];
    for (const evento of todos) {
      const opcion = this.eventoOption(evento);
      const seleccionado = (await opcion.getAttribute('aria-selected')) === 'true';
      if (seleccionado !== deseados.has(evento)) await opcion.click();
    }
    await this.confirmarEdicionCheckbox.check();
    await this.guardarButton.click();
    await this.listadoTitle.waitFor({ state: 'visible', timeout: 30_000 });

    const resultado = await this.leerEventosActivos(urlWebhook);
    if (resultado.length !== deseados.size || !resultado.every((e) => deseados.has(e))) {
      throw new Error(
        `El webhook ${urlWebhook} no quedó con los eventos esperados. Esperado: [${eventos.join(', ')}]. Quedó: [${resultado.join(', ')}].`,
      );
    }
  }
}
