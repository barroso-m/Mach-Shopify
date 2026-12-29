import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import fs from 'fs';
import path from 'path';

/**
 * Publica el resultado de la corrida en Zephyr (proyecto MS) como un ciclo de prueba nuevo.
 *
 * Solo publica con ZEPHYR_PUBLICAR=1 y ZEPHYR_AUTH_TOKEN definidos (en el CI están los dos; en local, no se publica
 * salvo que se pida). Cada test se identifica por su código (E03-TC-001) y la clave de Zephyr sale de
 * zephyr-casos.json, que arma `npm run zephyr:casos -- --crear`. Los tests sin clave se informan y no se suben.
 *
 * Usa la API directa (POST /testcycles y un POST /testexecutions por caso): el importador de archivos
 * (/automations/executions/custom) rechazó el formato el 2026-12-29.
 *
 * Resultado: passed -> Pass; failed o timedOut -> Fail; skipped (con el motivo del skip) o interrupted -> Blocked.
 * Con reintentos, cuenta el último intento. El comentario lleva el error sin colores y sin query strings
 * (las URLs del admin y del onboarding traen tokens).
 *
 * Opcionales: ZEPHYR_CICLO_NOMBRE (nombre del ciclo), ZEPHYR_CICLO_GRUPO (se agrega al nombre, por ejemplo
 * "reembolsos"), ZEPHYR_CYCLE_FOLDER_ID (carpeta de ciclos), ZEPHYR_PROJECT_KEY (MS), ZEPHYR_API_URL.
 */
type Ejecucion = {
  codigo: string;
  testCaseKey: string;
  statusName: string;
  comment?: string;
  executionTime: number;
  actualEndDate: string;
};

const API = () => (process.env.ZEPHYR_API_URL || 'https://prod-api.zephyr4jiracloud.com/v2').replace(/\/$/, '');
const MAPA = path.resolve(process.cwd(), 'zephyr-casos.json');

const limpiar = (s: string) =>
  s
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/g, '$1?…')
    .slice(0, 2000);

const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

export default class ReporterZephyr implements Reporter {
  private resultados = new Map<string, { test: TestCase; result: TestResult }>();

  private codigo(test: TestCase): string | undefined {
    const spec = /E2E_(\d+)_/.exec(test.location.file)?.[1];
    const tc = /^\[(TC-\d+)\]/.exec(test.title)?.[1];
    return spec && tc ? `E${spec}-${tc}` : undefined;
  }

  private async post<T>(token: string, ruta: string, cuerpo: unknown): Promise<T> {
    const r = await fetch(`${API()}${ruta}`, {
      method: 'POST',
      headers: { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    if (!r.ok) throw new Error(`${ruta} -> ${r.status}: ${texto.slice(0, 400)}`);
    return JSON.parse(texto || '{}') as T;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const codigo = this.codigo(test);
    if (codigo) this.resultados.set(codigo, { test, result }); // con reintentos queda el último intento
  }

  async onEnd(_resultado: FullResult) {
    if (!this.resultados.size) return;
    const token = (process.env.ZEPHYR_AUTH_TOKEN || '').trim();
    if (process.env.ZEPHYR_PUBLICAR !== '1' || !token) {
      console.log('[zephyr] No se publica en Zephyr (hace falta ZEPHYR_PUBLICAR=1 y ZEPHYR_AUTH_TOKEN).');
      return;
    }
    const mapa: Record<string, string> = fs.existsSync(MAPA) ? (JSON.parse(fs.readFileSync(MAPA, 'utf-8')) as Record<string, string>) : {};
    const sinClave: string[] = [];
    const ejecuciones: Ejecucion[] = [];
    for (const [codigo, { test, result }] of this.resultados) {
      const key = mapa[codigo];
      if (!key) {
        sinClave.push(codigo);
        continue;
      }
      let estado = 'Fail';
      let comentario: string | undefined;
      if (result.status === 'passed') estado = 'Pass';
      else if (result.status === 'interrupted') {
        estado = 'Blocked';
        comentario = 'La corrida se cortó mientras corría este caso.';
      } else if (result.status === 'skipped') {
        estado = 'Blocked';
        const motivo = test.annotations.find((a) => a.type === 'skip')?.description;
        comentario = motivo ? `Bloqueado: ${motivo}` : 'No se ejecutó.';
      } else {
        const error =
          result.error?.message ||
          result.errors
            .map((e) => e.message)
            .filter(Boolean)
            .join('\n') ||
          result.status;
        comentario = `${result.status === 'timedOut' ? 'Se pasó de tiempo. ' : ''}${limpiar(error)}`;
      }
      const intentos = result.retry > 0 ? ` (intento ${result.retry + 1})` : '';
      ejecuciones.push({
        codigo,
        testCaseKey: key,
        statusName: estado,
        comment: comentario ? html(comentario + intentos) : intentos ? html(intentos.trim()) : undefined,
        executionTime: Math.round(result.duration),
        actualEndDate: new Date(result.startTime.getTime() + result.duration).toISOString().slice(0, 19) + 'Z',
      });
    }
    if (sinClave.length) console.log(`[zephyr] Sin clave en zephyr-casos.json (no se suben): ${sinClave.join(', ')}.`);
    if (!ejecuciones.length) return;

    const proyecto = process.env.ZEPHYR_PROJECT_KEY || 'MS';
    const fecha = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago', hour12: false });
    const grupo = process.env.ZEPHYR_CICLO_GRUPO ? ` - ${process.env.ZEPHYR_CICLO_GRUPO}` : '';
    const ciclo: Record<string, unknown> = {
      projectKey: proyecto,
      name: process.env.ZEPHYR_CICLO_NOMBRE || `Mach-Shopify E2E${grupo} - ${fecha}`,
      description: process.env.GITHUB_RUN_ID
        ? `Corrida de GitHub Actions ${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : 'Corrida local de Playwright',
    };
    if (process.env.ZEPHYR_CYCLE_FOLDER_ID) ciclo.folderId = Number(process.env.ZEPHYR_CYCLE_FOLDER_ID);

    try {
      const { key: claveCiclo } = await this.post<{ key: string }>(token, '/testcycles', ciclo);
      const errores: string[] = [];
      for (const { codigo, ...ejecucion } of ejecuciones) {
        await this.post(token, '/testexecutions', { projectKey: proyecto, testCycleKey: claveCiclo, ...ejecucion }).catch((e) =>
          errores.push(`${codigo}: ${(e as Error).message}`),
        );
      }
      console.log(`[zephyr] Ciclo ${claveCiclo} creado con ${ejecuciones.length - errores.length} de ${ejecuciones.length} resultados.`);
      for (const error of errores) console.error(`[zephyr] No se subió ${error}`);
    } catch (e) {
      // No rompe la corrida: el resultado de los tests no depende de que Zephyr responda.
      console.error(`[zephyr] No se pudo publicar en Zephyr: ${(e as Error).message}`);
    }
  }
}
