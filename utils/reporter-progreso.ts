import type { FullResult, Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter';

/**
 * Reporter de consola: muestra que caso esta corriendo y como termino cada uno (PASS / FAIL / SKIP), con el avance
 * acumulado, y al final un resumen con los que fallaron y los que se saltearon (y por que).
 */
export default class ReporterProgreso implements Reporter {
  private total = 0;
  private n = 0;
  private ok = 0;
  private fail = 0;
  private skip = 0;
  private fallidos: string[] = [];
  private saltados: string[] = [];
  /** Pasos (test.step y hooks, como la precondición del beforeEach) de 20 s o más, para ver dónde se va el tiempo. */
  private pasosLentos: { cod: string; paso: string; s: number }[] = [];
  private pasosDelTest = new Map<TestCase, string[]>();
  private hora = () => new Date().toLocaleTimeString('es-CL', { hour12: false });
  private codigo = (t: TestCase) => {
    const spec = /E2E_(\d+)/.exec(t.location.file)?.[1];
    const tc = /\[(TC-\d+)\]/.exec(t.title)?.[1];
    return spec && tc ? `E${spec}-${tc}` : 'SETUP';
  };
  private titulo = (t: TestCase) => t.title.replace(/^\[TC-\d+\]:\s*/, '').replace(/ @\w+/g, '');
  private limpiar = (m: string) =>
    m
      .replace(/\u001b\[[0-9;]*m/g, '')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .slice(0, 5)
      .join(' | ')
      .slice(0, 500);
  private linea = (s: string) => process.stdout.write(s + '\n');

  onBegin(_config: unknown, suite: { allTests(): TestCase[] }) {
    this.total = suite.allTests().length;
    this.linea(`\n===== Corrida: ${this.total} tests =====\n`);
  }

  onTestBegin(test: TestCase) {
    this.n++;
    this.linea(`[${this.hora()}] ▶ CORRIENDO (${this.n}/${this.total}) ${this.codigo(test)} - ${this.titulo(test)}`);
  }

  onStepEnd(test: TestCase, _r: TestResult, step: TestStep) {
    // Solo pasos de primer nivel: los test.step del caso y los hooks (beforeEach/afterEach).
    if (step.parent || (step.category !== 'test.step' && step.category !== 'hook')) return;
    const s = Math.round(step.duration / 1000);
    if (s < 20) return;
    const paso = step.title.length > 90 ? step.title.slice(0, 87) + '...' : step.title;
    this.pasosLentos.push({ cod: this.codigo(test), paso, s });
    this.pasosDelTest.set(test, [...(this.pasosDelTest.get(test) ?? []), `${paso}: ${this.tiempo(s)}`]);
  }

  private tiempo = (s: number) => (s >= 60 ? `${(s / 60).toFixed(1)} min` : `${s} s`);

  onTestEnd(test: TestCase, r: TestResult) {
    const min = (r.duration / 60000).toFixed(1);
    const cod = this.codigo(test);
    const nombre = `${cod} - ${this.titulo(test)}`;
    const motivo = test.annotations.find((a) => a.type === 'skip' || a.type === 'fixme')?.description ?? '';
    let marca: string;
    if (r.status === 'passed') {
      this.ok++;
      marca = '✔ PASS';
    } else if (r.status === 'skipped') {
      this.skip++;
      marca = '↷ SKIP';
      this.saltados.push(`${cod}: ${motivo}`);
    } else {
      this.fail++;
      marca = '✘ FAIL';
      this.fallidos.push(`${cod}: ${this.limpiar(r.error?.message ?? '')}`);
    }
    const detalle =
      r.status === 'skipped'
        ? `\n      motivo: ${motivo}`
        : r.status === 'passed'
          ? ''
          : `\n      error: ${this.limpiar(r.error?.message ?? '')}`;
    this.linea(`[${this.hora()}] ${marca} (${min} min) ${nombre}${detalle}`);
    const lentos = this.pasosDelTest.get(test);
    if (lentos?.length) this.linea(`      tiempos: ${lentos.join(' | ')}`);
    this.pasosDelTest.delete(test);
    this.linea(`          acumulado: ${this.ok} pass | ${this.fail} fail | ${this.skip} skip | ${this.total - this.n} pendientes\n`);
  }

  onEnd(result: FullResult) {
    this.linea('===== Resumen =====');
    this.linea(`PASS: ${this.ok} | FAIL: ${this.fail} | SKIP: ${this.skip} | estado: ${result.status}`);
    if (this.fallidos.length) this.linea('\nFallaron:\n  ' + this.fallidos.join('\n  '));
    if (this.saltados.length) this.linea('\nSe saltearon:\n  ' + this.saltados.join('\n  '));
    if (this.pasosLentos.length) {
      const top = [...this.pasosLentos].sort((a, b) => b.s - a.s).slice(0, 15);
      this.linea('\nPasos más lentos:\n  ' + top.map((p) => `${this.tiempo(p.s).padStart(8)}  ${p.cod} - ${p.paso}`).join('\n  '));
    }
    this.linea('');
  }
}
