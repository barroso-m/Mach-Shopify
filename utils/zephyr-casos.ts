import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true } as dotenv.DotenvConfigOptions);

/**
 * Sube los casos automatizados a Zephyr (proyecto MS de Jira) y guarda en zephyr-casos.json qué clave de Zephyr
 * le corresponde a cada test (E03-TC-001 -> MS-T12). Ese archivo es el que usa utils/reporter-zephyr.ts para
 * publicar los resultados de cada corrida. `npm run zephyr:casos`.
 *
 *   npm run zephyr:casos                      lista los casos que saca de los specs (no llama a Zephyr)
 *   npm run zephyr:casos -- --verificar       revisa token, proyecto, carpeta y casos que ya hay (solo lectura)
 *   npm run zephyr:casos -- --crear           crea en la carpeta los casos que faltan, con sus pasos
 *   ... --excluir E02-TC-003,E07-TC-004       deja afuera esos casos
 *
 * Los casos salen de los specs: nombre "E03-TC-001 - [Pagos] - [Camino Feliz] - Validar ...", objetivo y
 * precondición del comentario del test, y como pasos los test.step (sin los de "Limpieza", que son de la
 * automatización). Es idempotente: no vuelve a crear un caso que ya está en el mapa o en la carpeta.
 *
 * Variables: ZEPHYR_AUTH_TOKEN (token de la API de Zephyr, en el .env). Opcionales: ZEPHYR_PROJECT_KEY (MS),
 * ZEPHYR_TESTCASE_FOLDER_ID (71255634), ZEPHYR_API_URL (https://prod-api.zephyr4jiracloud.com/v2).
 */
const API = (process.env.ZEPHYR_API_URL || 'https://prod-api.zephyr4jiracloud.com/v2').replace(/\/$/, '');
const PROYECTO = process.env.ZEPHYR_PROJECT_KEY || 'MS';
const CARPETA = Number(process.env.ZEPHYR_TESTCASE_FOLDER_ID || 71255634);
const MAPA = path.resolve(process.cwd(), 'zephyr-casos.json');
const SPECS = path.resolve(process.cwd(), 'tests/specs/E2E');

const args = process.argv.slice(2);
const modo = args.includes('--crear') ? 'crear' : args.includes('--verificar') ? 'verificar' : 'listar';
const excluidos = new Set(
  (args[args.indexOf('--excluir') + 1] && args.includes('--excluir') ? args[args.indexOf('--excluir') + 1] : '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

type Caso = { codigo: string; nombre: string; objetivo: string; precondicion: string; pasos: string[]; etiquetas: string[] };

const sinEscapes = (s: string) => s.replace(/\\(['"`\\])/g, '$1');

/** Lee los casos de los specs E2E_*.spec.ts. */
function leerCasos(): Caso[] {
  const casos: Caso[] = [];
  const archivos = fs
    .readdirSync(SPECS)
    .filter((f) => /^E2E_\d+_.*\.spec\.ts$/.test(f))
    .sort();
  for (const archivo of archivos) {
    const spec = /^E2E_(\d+)_/.exec(archivo)![1];
    const fuente = fs.readFileSync(path.join(SPECS, archivo), 'utf-8');
    const re = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*test\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*\{([\s\S]*?)\}\s*,\s*async/g;
    const encontrados = [...fuente.matchAll(re)];
    encontrados.forEach((m, i) => {
      const titulo = sinEscapes(m[2]);
      const tc = /^\[(TC-\d+)\]:\s*/.exec(titulo);
      if (!tc) return;
      const cuerpo = fuente.slice(m.index! + m[0].length, i + 1 < encontrados.length ? encontrados[i + 1].index : undefined);
      const doc = m[1].replace(/^\s*\*\s?/gm, '').trim();
      const campo = (nombre: string) =>
        new RegExp(`${nombre}:\\s*([\\s\\S]*?)(?=\\n\\S+:|$)`).exec(doc)?.[1].replace(/\s+/g, ' ').trim() ?? '';
      const pasos = [...cuerpo.matchAll(/test\.step\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)]
        .map((p) => sinEscapes(p[2]).trim())
        .filter((p) => !/^Limpieza\b/i.test(p));
      casos.push({
        codigo: `E${spec}-${tc[1]}`,
        nombre: `E${spec}-${tc[1]} - ${titulo.slice(tc[0].length)}`.slice(0, 255),
        objetivo: campo('Objetivo'),
        precondicion: campo('Precondicion'),
        pasos,
        etiquetas: ['automatizado', ...[...m[3].matchAll(/'@(\w+)'/g)].map((t) => t[1]).filter((t) => t !== 'E2E')],
      });
    });
  }
  return casos;
}

function autorizacion(): string {
  const token = (process.env.ZEPHYR_AUTH_TOKEN || '').trim();
  if (!token) throw new Error('Falta ZEPHYR_AUTH_TOKEN en el .env (Zephyr > tu perfil > API Access Token / Zephyr API keys).');
  return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
}

async function api<T = any>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { Authorization: autorizacion(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta} -> ${r.status}: ${texto.slice(0, 400)}`);
  return (texto ? JSON.parse(texto) : {}) as T;
}

/** Casos que ya hay en la carpeta (clave y nombre). */
async function casosEnCarpeta(): Promise<{ key: string; name: string }[]> {
  const todos: { key: string; name: string }[] = [];
  for (let inicio = 0; ; inicio += 100) {
    const pagina = await api<{ values?: { key: string; name: string }[]; isLast?: boolean }>(
      'GET',
      `/testcases?projectKey=${encodeURIComponent(PROYECTO)}&folderId=${CARPETA}&maxResults=100&startAt=${inicio}`,
    );
    todos.push(...(pagina.values ?? []));
    if (pagina.isLast !== false || !(pagina.values ?? []).length) break;
  }
  return todos;
}

const leerMapa = (): Record<string, string> => (fs.existsSync(MAPA) ? JSON.parse(fs.readFileSync(MAPA, 'utf-8')) : {});
const guardarMapa = (mapa: Record<string, string>) =>
  fs.writeFileSync(MAPA, JSON.stringify(Object.fromEntries(Object.entries(mapa).sort()), null, 2) + '\n');

async function main() {
  const casos = leerCasos().filter((c) => !excluidos.has(c.codigo));
  console.log(`[zephyr] ${casos.length} casos en los specs${excluidos.size ? ` (excluidos: ${[...excluidos].join(', ')})` : ''}.`);

  if (modo === 'listar') {
    for (const c of casos) console.log(`  ${c.nombre}  (${c.pasos.length} pasos)`);
    if (args.includes('--detalle'))
      console.log(
        JSON.stringify(
          casos.find((c) => c.codigo === args[args.indexOf('--detalle') + 1]),
          null,
          2,
        ),
      );
    console.log('[zephyr] No se llamó a Zephyr. Para revisar la conexión: --verificar. Para crear: --crear.');
    return;
  }

  const proyecto = await api<{ key?: string; id?: number }>('GET', `/projects/${encodeURIComponent(PROYECTO)}`);
  console.log(`[zephyr] Proyecto ${proyecto.key ?? PROYECTO} (id ${proyecto.id ?? '?'}): token OK.`);
  const carpeta = await api<{ id: number; name: string; folderType?: string }>('GET', `/folders/${CARPETA}`);
  console.log(`[zephyr] Carpeta ${carpeta.id} "${carpeta.name}" (${carpeta.folderType ?? 'tipo desconocido'}).`);
  if (carpeta.folderType && carpeta.folderType !== 'TEST_CASE') {
    throw new Error(`La carpeta ${CARPETA} es de tipo ${carpeta.folderType}, no de casos de prueba (TEST_CASE).`);
  }
  const existentes = await casosEnCarpeta();
  console.log(`[zephyr] La carpeta ya tiene ${existentes.length} casos.`);

  const mapa = leerMapa();
  for (const c of casos) {
    const previo = existentes.find((e) => e.name.startsWith(`${c.codigo} `));
    if (previo && !mapa[c.codigo]) mapa[c.codigo] = previo.key;
  }
  const faltan = casos.filter((c) => !mapa[c.codigo]);
  console.log(`[zephyr] Ya cargados: ${casos.length - faltan.length}. Faltan: ${faltan.length}.`);

  if (modo === 'verificar') {
    for (const c of faltan) console.log(`  falta ${c.nombre}`);
    guardarMapa(mapa);
    return;
  }

  for (const c of faltan) {
    const creado = await api<{ key: string }>('POST', '/testcases', {
      projectKey: PROYECTO,
      name: c.nombre,
      objective: c.objetivo || undefined,
      precondition: c.precondicion || undefined,
      folderId: CARPETA,
      labels: c.etiquetas,
    });
    mapa[c.codigo] = creado.key;
    guardarMapa(mapa); // se guarda en cada paso: si algo corta, la próxima corrida sigue desde acá
    if (c.pasos.length) {
      await api('POST', `/testcases/${creado.key}/teststeps`, {
        mode: 'OVERWRITE',
        items: c.pasos.map((p) => ({ inline: { description: p } })),
      });
    }
    console.log(`  creado ${creado.key}  ${c.nombre}`);
  }
  console.log(`[zephyr] Listo. Mapa en ${path.relative(process.cwd(), MAPA)}.`);
}

main().catch((e) => {
  console.error(`[zephyr] ${(e as Error).message}`);
  process.exit(1);
});
