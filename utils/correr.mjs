/**
 * Corre la suite con un solo comando, para quien no conoce el proyecto (`npm run correr`).
 *
 *   npm run correr                          pregunta qué correr
 *   npm run correr todo                     los 32 casos (también: pagos, reembolsos, onboarding)
 *   npm run correr E03-TC-002 E05-TC-001    solo esos casos
 *   npm run correr todo sin-zephyr          no publica el resultado en Zephyr
 *   npm run correr todo si                  no pide confirmación
 *   npm run correr revisar                  solo revisa que esté todo listo
 *   npm run correr pagos listar             muestra qué casos correría, sin correrlos
 *
 * Antes de correr revisa Node, dependencias, .env, Chrome, Zephyr, la sesión de Shopify (si venció, la renueva con
 * `npm run auth:login`) y el Panel Mach. Al terminar separa las fallas nuevas de los bugs conocidos
 * (bugs-conocidos.json) y deja el log y el reporte en corridas/<fecha>-<grupo>/.
 *
 * Las opciones van sin guiones a propósito: PowerShell y npm se quedan con los "--". Es .mjs (y no .ts) para que
 * también arranque con un Node viejo y pueda avisarlo.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(RAIZ);

const PLAYWRIGHT = path.join(RAIZ, 'node_modules/@playwright/test/cli.js');
const SPECS = path.join(RAIZ, 'tests/specs/E2E');

/** Duraciones medidas el 2026-12-29. */
const GRUPOS = {
  todo: { que: 'todos los casos', dura: 'unas 2 horas', args: [], onboarding: true },
  pagos: { que: 'los casos de pagos', dura: 'cerca de 1 hora y media', args: ['--grep', '@pagos'], onboarding: false },
  reembolsos: { que: 'los casos de reembolsos', dura: 'cerca de media hora', args: ['--grep', '@reembolsos'], onboarding: false },
  onboarding: {
    que: 'los casos de onboarding y desinstalación',
    dura: 'unos 10 minutos',
    args: ['--grep', '@onboardingydesinstalacion'],
    onboarding: true,
  },
};

const OBLIGATORIAS = [
  'COMMERCE_SHOPIFY_LOGIN_URL',
  'COMMERCE_SHOPIFY_USERNAME',
  'COMMERCE_SHOPIFY_PASSWORD',
  'TOTP_SECRET_SHOPIFY',
  'COMMERCE_SHOPIFY_STORE_PASSWORD',
  'COMMERCE_SHOPIFY_ORDERS_URL',
  'COMMERCE_SHOPIFY_APPS_URL',
  'COMMERCE_SHOPIFY_PAYMENTS_SETTINGS_URL',
  'COMMERCE_SHOPIFY_CHECKOUT_URL',
  'COMMERCE_CHECKOUT_PRODUCT_HANDLE',
  'COMMERCE_BUYER_EMAIL',
  'COMMERCE_PANEL_MACH_LOGIN_URL',
  'COMMERCE_PANEL_MACH_TRANSACCIONES_URL',
  'COMMERCE_PANEL_MACH_USERNAME',
  'COMMERCE_PANEL_MACH_PASSWORD',
  'ORDER_TOTAL_AMOUNT',
  'PARTIAL_REFUND_AMOUNT',
  'PARTIAL_REFUND_AMOUNT_1',
  'PARTIAL_REFUND_AMOUNT_2',
  'PARTIAL_REFUND_AMOUNT_REMAINING',
  'EXCESS_REFUND_AMOUNT',
];
const OBLIGATORIAS_ONBOARDING = ['COMMERCE_VALID_SANDBOX_API_KEY', 'COMMERCE_VALID_PROD_API_KEY'];

const ok = (s) => console.log(`  ✔ ${s}`);
const nota = (s) => console.log(`  · ${s}`);
class Corte extends Error {}
const cortar = (que, solucion) => {
  throw new Corte(`\n  ✘ ${que}\n    Qué hacer: ${solucion}\n`);
};

/** Pregunta por consola. Sin consola interactiva (o si se cierra), devuelve ''. */
async function preguntar(texto) {
  if (!process.stdin.isTTY) return '';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(texto)).trim().toLowerCase();
  } catch {
    return '';
  } finally {
    rl.close();
  }
}

/** Corre un proceso de Node y devuelve el código de salida y todo lo que imprimió. */
function ejecutar(args, { env = {}, mostrar = true, log } = {}) {
  return new Promise((resolve) => {
    const hijo = spawn(process.execPath, args, { cwd: RAIZ, env: { ...process.env, ...env }, stdio: ['inherit', 'pipe', 'pipe'] });
    let salida = '';
    const recibir = (destino) => (trozo) => {
      salida += trozo;
      if (mostrar) destino.write(trozo);
      log?.write(trozo);
    };
    hijo.stdout.setEncoding('utf-8').on('data', recibir(process.stdout));
    hijo.stderr.setEncoding('utf-8').on('data', recibir(process.stderr));
    hijo.on('error', (e) => resolve({ codigo: 1, salida: salida + e.message }));
    hijo.on('close', (codigo) => resolve({ codigo: codigo ?? 1, salida }));
  });
}

const playwright = (args, opciones) => ejecutar([PLAYWRIGHT, 'test', ...args], opciones);

/** E03-TC-002 -> "E2E_03_....spec.ts:41", que es como Playwright identifica un solo test. */
function ubicarCaso(codigo) {
  const [, spec, tc] = /^E(\d+)-(TC-\d+)$/.exec(codigo);
  const archivo = fs.readdirSync(SPECS).find((f) => f.startsWith(`E2E_${spec}_`));
  // El título puede estar en la misma línea que test( o en la siguiente, según el largo; Playwright ubica el test por la de test(.
  const fuente = archivo ? fs.readFileSync(path.join(SPECS, archivo), 'utf-8') : '';
  const inicio = fuente.search(new RegExp(`\\btest\\(\\s*['"\`]\\[${tc}\\]`));
  const linea = inicio < 0 ? 0 : fuente.slice(0, inicio).split('\n').length;
  if (!linea) cortar(`No existe el caso ${codigo}.`, 'revisar el código en Zephyr o en tests/specs/E2E.');
  return `${archivo}:${linea}`;
}

function leerPedido(argumentos) {
  const p = { grupo: '', casos: [], zephyr: true, confirmado: false, revisar: false, listar: false };
  for (const crudo of argumentos) {
    const a = crudo.toLowerCase().replace(/^-+/, '');
    const caso = /^e(\d{1,2})-tc-(\d{1,3})$/.exec(a);
    if (caso) p.casos.push(`E${caso[1].padStart(2, '0')}-TC-${caso[2].padStart(3, '0')}`);
    else if (Object.hasOwn(GRUPOS, a)) p.grupo = a;
    else if (a === 'sin-zephyr') p.zephyr = false;
    else if (a === 'si') p.confirmado = true;
    else if (a === 'revisar') p.revisar = true;
    else if (a === 'listar') p.listar = true;
    else cortar(`No entiendo "${crudo}".`, 'usar todo, pagos, reembolsos, onboarding, revisar o un código como E03-TC-002.');
  }
  if (p.grupo && p.casos.length) cortar('Se pidió un grupo y también casos sueltos.', 'elegir una de las dos cosas.');
  return p;
}

async function elegirGrupo() {
  const nombres = Object.keys(GRUPOS);
  console.log('\n¿Qué querés correr?\n');
  nombres.forEach((n, i) => console.log(`  ${i + 1}) ${n.padEnd(11)} ${GRUPOS[n].que}, ${GRUPOS[n].dura}`));
  const r = await preguntar('\nEscribí el número y apretá Enter: ');
  const elegido = nombres[Number(r) - 1] ?? (Object.hasOwn(GRUPOS, r) ? r : '');
  if (!elegido) cortar('No se eligió qué correr.', 'volver a tirar el comando, o indicarlo directo: npm run correr todo');
  return elegido;
}

function buscarChrome() {
  if (process.env.PW_CHROMIUM_PATH) return fs.existsSync(process.env.PW_CHROMIUM_PATH);
  if (process.env.PW_CHANNEL && process.env.PW_CHANNEL !== 'chrome') return true; // otro navegador: lo resuelve Playwright
  const windows = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
    .filter(Boolean)
    .map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe'));
  return [...windows, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/google/chrome/chrome'].some((r) =>
    fs.existsSync(r),
  );
}

function revisarInstalacion() {
  const [mayor, menor] = process.versions.node.split('.').map(Number);
  if (mayor < 22 || (mayor === 22 && menor < 6)) {
    cortar(
      `Node ${process.versions.node} es viejo: hace falta 22.6 o más.`,
      'instalar la versión LTS de https://nodejs.org y abrir una consola nueva.',
    );
  }
  if (!fs.existsSync(PLAYWRIGHT)) cortar('Faltan las dependencias.', 'correr: npm install');
  ok(`Node ${process.versions.node} y dependencias`);
}

async function revisarEntorno({ conOnboarding, zephyr }) {
  if (!fs.existsSync('.env')) {
    cortar(
      'Falta el archivo .env, con las credenciales.',
      'pedírselo a quien mantiene la suite y guardarlo en la carpeta del proyecto. No se sube al repo.',
    );
  }
  process.loadEnvFile('.env');
  const faltan = [...OBLIGATORIAS, ...(conOnboarding ? OBLIGATORIAS_ONBOARDING : []), ...(zephyr ? ['ZEPHYR_AUTH_TOKEN'] : [])].filter(
    (v) => !(process.env[v] || '').trim(),
  );
  if (faltan.length) cortar(`Al .env le falta completar: ${faltan.join(', ')}.`, 'pedir el .env actualizado a quien mantiene la suite.');
  ok('Archivo .env completo');

  if (!buscarChrome()) cortar('No se encontró Google Chrome.', 'instalarlo desde https://www.google.com/chrome');
  ok('Google Chrome');

  if (!zephyr) return nota('Zephyr: no se publica esta corrida');
  const token = process.env.ZEPHYR_AUTH_TOKEN.trim();
  const api = (process.env.ZEPHYR_API_URL || 'https://prod-api.zephyr4jiracloud.com/v2').replace(/\/$/, '');
  const proyecto = process.env.ZEPHYR_PROJECT_KEY || 'MS';
  const estado = await fetch(`${api}/testcycles?projectKey=${proyecto}&maxResults=1`, {
    headers: { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  }).then(
    (r) => r.status,
    () => 0,
  );
  if (estado === 401 || estado === 403) {
    cortar(
      'Zephyr no acepta el token.',
      'generar otro en Zephyr (menú del perfil > API Access Token) y ponerlo en ZEPHYR_AUTH_TOKEN, dentro del .env.',
    );
  }
  if (estado !== 200) {
    cortar(
      `Zephyr no responde (${estado || 'sin conexión'}).`,
      'revisar internet y reintentar, o correr sin publicar agregando sin-zephyr al final del comando.',
    );
  }
  ok(`Zephyr (proyecto ${proyecto})`);
}

/** Usa el proyecto "setup" de Playwright, que abre Shopify y el Panel Mach con la sesión guardada. */
async function revisarSesion() {
  console.log('  … Revisando la sesión de Shopify y el Panel Mach (se abre Chrome un momento)');
  const probar = () => playwright(['--project=setup', '--reporter=line'], { mostrar: false, env: { ZEPHYR_PUBLICAR: '' } });
  let r = await probar();
  if (r.codigo !== 0 && /La sesión de Shopify venció|No existe .*session/.test(r.salida)) {
    console.log(
      '  … La sesión de Shopify venció o no existe. Se inicia una nueva: no toques la ventana de Chrome, salvo que aparezca un captcha.',
    );
    const login = await ejecutar(['--experimental-strip-types', '--no-warnings', 'utils/login-shopify-cdp.ts']);
    if (login.codigo !== 0) {
      cortar(
        'No se pudo iniciar sesión en Shopify.',
        'esperar unos minutos y correr: npm run auth:login. Si vuelve a fallar, ver "Login automático con 2FA" en el README.',
      );
    }
    r = await probar();
  }
  if (r.codigo !== 0) {
    console.log(r.salida.slice(-1500));
    cortar('No se pudo abrir el admin de Shopify.', 'revisar internet y reintentar.');
  }
  ok('Sesión de Shopify');
  if (/No se pudo iniciar sesión en el Panel Mach/.test(r.salida)) {
    cortar(
      'El Panel Mach de staging no responde o no deja entrar.',
      'abrir https://pay-staging.somosmach.com. Si está caído, reintentar más tarde; si anda, revisar usuario y contraseña en el .env.',
    );
  }
  ok('Panel Mach');
}

async function confirmar({ que, dura, conOnboarding, zephyr }) {
  console.log(`\nSe van a correr ${que} (${dura}).`);
  console.log(zephyr ? '  · El resultado se publica en Zephyr, en un ciclo nuevo.' : '  · El resultado no se publica en Zephyr.');
  console.log('  · La tienda mach-stage es compartida: que nadie más la use mientras tanto (Jumpseller, BCI u otra persona de QA).');
  if (conOnboarding)
    console.log('  · ATENCIÓN: se desinstala y reinstala Mach varias veces. Mientras tanto nadie puede pagar con Mach en esa tienda.');
  console.log('  · No cierres las ventanas de Chrome que se abren ni dejes que la PC se suspenda.');
  const r = await preguntar('\n¿Arranco? Escribí si y apretá Enter: ');
  if (!['si', 'sí', 's'].includes(r))
    cortar('No se corrió nada.', 'para arrancar, escribir si cuando pregunta (o agregar si al final del comando).');
}

function resumir({ salida, carpeta, zephyr, conOnboarding, cortada, codigo }) {
  const conocidos = JSON.parse(fs.readFileSync('bugs-conocidos.json', 'utf-8'));
  const casos = (marca) => [...new Set([...salida.matchAll(new RegExp(`${marca} \\([^)]*\\) (E\\d+-TC-\\d+)`, 'g'))].map((m) => m[1]))];
  const pasaron = casos('✔ PASS');
  const fallaron = casos('✘ FAIL').filter((c) => !pasaron.includes(c)); // con reintentos, vale si al final pasó
  const salteados = casos('↷ SKIP').length || (salida.match(/↷ SKIP/g) ?? []).length;
  const nuevas = fallaron.filter((c) => !conocidos[c]);
  const deBugs = fallaron.filter((c) => conocidos[c]);
  const arreglados = pasaron.filter((c) => conocidos[c]);
  const ciclo = /\[zephyr\] Ciclo (\S+) creado con (\d+) de (\d+)/.exec(salida);

  console.log('\n==================== RESULTADO ====================');
  if (cortada) console.log('La corrida se cortó antes de terminar: estos números son parciales.');
  console.log(`Pasaron: ${pasaron.length} | Fallaron: ${fallaron.length} | No se ejecutaron: ${salteados}`);
  if (deBugs.length) {
    console.log('\nFallan por bugs ya conocidos (no hay que reportarlos de nuevo):');
    for (const c of deBugs) console.log(`  · ${c}: ${conocidos[c]}`);
  }
  if (nuevas.length) {
    console.log('\nFALLAS NUEVAS, para revisar:');
    for (const c of nuevas) console.log(`  · ${c}   (para repetirlo solo: npm run correr ${c})`);
  }
  if (arreglados.length) {
    console.log(
      `\nPasaron casos que fallaban por un bug conocido: ${arreglados.join(', ')}. Si el bug se arregló, sacarlos de bugs-conocidos.json.`,
    );
  }
  if (!cortada && !nuevas.length && pasaron.length) console.log('\nNo hay fallas nuevas.');
  if (!pasaron.length && !fallaron.length) console.log('\nNo llegó a correr ningún caso. El motivo está más arriba y en el log.');

  console.log('');
  if (ciclo) {
    console.log(
      `Zephyr:  proyecto MS > Test Cycles > ${ciclo[1]}${ciclo[2] === ciclo[3] ? '' : ` (se subieron ${ciclo[2]} de ${ciclo[3]} casos)`}`,
    );
  } else if (zephyr) console.log('Zephyr:  no se publicó. El motivo está en el log, en las líneas [zephyr].');
  console.log(`Reporte: npx playwright show-report "${path.join(carpeta, 'reporte')}"`);
  console.log(`Log:     ${path.join(carpeta, 'salida.log')}`);
  if (conOnboarding && (cortada || fallaron.some((c) => /^E0[12]-/.test(c)))) {
    console.log('\nATENCIÓN: puede haber quedado la tienda sin Mach. Para dejarla conectada: npm run onboarding:conectar');
  }
  console.log('===================================================\n');
  return cortada || nuevas.length || !pasaron.length || (codigo !== 0 && !fallaron.length) ? 1 : 0;
}

async function main() {
  const pedido = leerPedido(process.argv.slice(2));
  if (!pedido.grupo && !pedido.casos.length && !pedido.revisar) pedido.grupo = await elegirGrupo();

  const seleccion = pedido.casos.length ? pedido.casos.map(ubicarCaso) : (GRUPOS[pedido.grupo]?.args ?? []);
  const conOnboarding = pedido.casos.length ? pedido.casos.some((c) => /^E0[12]-/.test(c)) : (GRUPOS[pedido.grupo]?.onboarding ?? true);
  const { zephyr } = pedido;

  if (!pedido.listar) console.log('\nRevisando que esté todo listo:');
  revisarInstalacion();
  if (pedido.listar) {
    await playwright(['--project=chromium', '--no-deps', '--list', '--reporter=list', ...seleccion]);
    return 0;
  }
  await revisarEntorno({ conOnboarding, zephyr });
  await revisarSesion();
  if (pedido.revisar) {
    console.log('\nTodo listo. Para correr: npm run correr\n');
    return 0;
  }

  const que = pedido.casos.length ? pedido.casos.join(', ') : GRUPOS[pedido.grupo].que;
  if (!pedido.confirmado) {
    await confirmar({ que, dura: pedido.casos.length ? 'de 1 a 25 minutos por caso' : GRUPOS[pedido.grupo].dura, conOnboarding, zephyr });
  }

  const nombre = pedido.grupo || (pedido.casos.length === 1 ? pedido.casos[0] : 'casos-sueltos');
  const ahora = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  const fecha = `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}_${dos(ahora.getHours())}${dos(ahora.getMinutes())}`;
  const carpeta = path.join('corridas', `${fecha}-${nombre}`);
  fs.mkdirSync(carpeta, { recursive: true });
  const log = fs.createWriteStream(path.join(carpeta, 'salida.log'));

  // Ctrl+C le llega también a Playwright, que cierra y publica lo que alcanzó a correr: acá solo se espera a que termine.
  let cortada = false;
  process.on('SIGINT', () => {
    if (!cortada) console.log('\nCortando la corrida. Esperá unos segundos a que cierre…');
    cortada = true;
  });

  const { codigo, salida } = await playwright(['--project=chromium', ...seleccion], {
    log,
    env: {
      PLAYWRIGHT_HTML_OPEN: 'never',
      PLAYWRIGHT_HTML_OUTPUT_DIR: path.resolve(carpeta, 'reporte'),
      ZEPHYR_PUBLICAR: zephyr ? '1' : '',
      ZEPHYR_CICLO_GRUPO: nombre,
      // Vacío (y no ausente) para que no la tome del .env ni de la consola cuando no corresponde.
      ALLOW_APP_UNINSTALL: conOnboarding ? '1' : '',
    },
  });
  log.end();
  return resumir({ salida, carpeta, zephyr, conOnboarding, cortada, codigo });
}

main().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (e) => {
    console.error(e instanceof Corte ? e.message : e);
    process.exitCode = 1;
  },
);
