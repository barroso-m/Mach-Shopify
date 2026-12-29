import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';

/**
 * Carga en GitHub los dos secrets que usa el workflow de CI (`npm run ci:secrets`):
 *   - DOTENV: el contenido completo del .env.
 *   - SHOPIFY_SESSION_JSON_B64: playwright/.auth/session.json en base64.
 *
 * Usa el CLI `gh` (tiene que estar logueado con permiso sobre el repo). No imprime los valores.
 * Para renovar solo la sesión cuando vence: `npm run auth:login` y después `npm run ci:secrets -- --solo-sesion`.
 */
const raiz = process.cwd();
const soloSesion = process.argv.includes('--solo-sesion');
const STORAGE_STATE = path.resolve(raiz, process.env.STORAGE_STATE_PATH || 'playwright/.auth/session.json');
const ENV = path.resolve(raiz, '.env');

function subir(nombre: string, valor: string) {
  const r = spawnSync('gh', ['secret', 'set', nombre], { input: valor, encoding: 'utf-8', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error(`[ci:secrets] No se pudo cargar ${nombre}: ${(r.stderr || r.error?.message || '').trim()}`);
    process.exit(1);
  }
  console.log(`[ci:secrets] ${nombre} actualizado.`);
}

if (!fs.existsSync(STORAGE_STATE)) {
  console.error(`[ci:secrets] No existe ${STORAGE_STATE}. Generarlo con \`npm run auth:login\`.`);
  process.exit(1);
}
const sesion = fs.readFileSync(STORAGE_STATE);
JSON.parse(sesion.toString('utf-8')); // corta si el archivo no es un JSON válido
subir('SHOPIFY_SESSION_JSON_B64', sesion.toString('base64'));

if (!soloSesion) {
  if (!fs.existsSync(ENV)) {
    console.error('[ci:secrets] No existe el .env.');
    process.exit(1);
  }
  subir('DOTENV', fs.readFileSync(ENV, 'utf-8'));
}
