# Mach-Shopify - Tests E2E

Pruebas automatizadas de la integración entre Mach y Shopify: 32 casos de onboarding, pagos y reembolsos, sobre la tienda de staging `mach-stage`. El resultado de cada corrida se publica en Zephyr (proyecto MS).

## Cómo correr los tests

Esta sección alcanza para correr la suite sin conocer el proyecto. El resto del README es para mantenerla.

### La primera vez

1. Instalar [Node.js](https://nodejs.org) (versión LTS, 22.6 o más), [Git](https://git-scm.com) y Google Chrome.
2. Bajar el proyecto e instalar las dependencias:

   ```bash
   git clone https://github.com/barroso-m/Mach-Shopify.git
   cd Mach-Shopify
   npm install
   ```

3. Pedir el archivo `.env` (tiene las credenciales) a quien mantiene la suite y guardarlo dentro de la carpeta `Mach-Shopify`. **No subirlo al repo ni mandarlo por canales públicos.**
4. Comprobar que esté todo listo:

   ```bash
   npm run correr revisar
   ```

### Cada vez

```bash
git pull
npm install
npm run correr
```

`npm run correr` pregunta qué correr, revisa que esté todo listo, renueva la sesión de Shopify si venció y pide confirmación antes de arrancar. También se le puede decir directo:

| Comando | Qué corre | Cuánto tarda |
|---|---|---|
| `npm run correr todo` | Los 32 casos | Unas 2 horas |
| `npm run correr pagos` | 10 casos de pagos | Cerca de 1 hora y media |
| `npm run correr reembolsos` | 15 casos de reembolsos | Cerca de media hora |
| `npm run correr onboarding` | 7 casos de onboarding y desinstalación | Unos 10 minutos |
| `npm run correr E03-TC-002` | Un caso (o varios, separados por espacios) | De 1 a 25 minutos cada uno |

Agregando `sin-zephyr` al final, no se publica en Zephyr: sirve para probar.

### Antes de arrancar

- **La tienda es compartida.** Avisar a los equipos de Jumpseller y BCI, y que nadie más la use durante la corrida.
- **`todo` y `onboarding` desinstalan y reinstalan Mach.** Mientras tanto nadie puede pagar con Mach en esa tienda.
- La PC no se tiene que suspender, y no hay que cerrar ni usar las ventanas de Chrome que se abren.

### Cómo leer el resultado

Al terminar aparece un cuadro `RESULTADO` con:

- **Fallan por bugs ya conocidos:** no hay que reportarlos de nuevo. Salen de `bugs-conocidos.json`, que solo mira el código del caso: si el error es otro, el detalle está en el log.
- **Fallas nuevas:** son las que hay que mirar. Conviene repetir el caso solo; si vuelve a fallar, abrir el reporte, que tiene el error y la captura.
- **El ciclo de Zephyr** (por ejemplo `MS-R6`), con cada caso en Pass, Fail o Blocked (no se ejecutó).
- **El comando para abrir el reporte.** Cada corrida queda guardada en su carpeta, dentro de `corridas/`.

### Si algo no anda

| Qué pasa | Qué hacer |
|---|---|
| Se corta antes de empezar | El mensaje dice qué falta y cómo resolverlo |
| Aparece un captcha al iniciar sesión en Shopify | Resolverlo en la ventana de Chrome. Si insiste, esperar un rato antes de reintentar |
| El Panel Mach no responde | Staging puede estar caído: reintentar más tarde |
| Se cortó una corrida de `todo` u `onboarding` | Correr `npm run onboarding:conectar`, para que la tienda no quede sin Mach |
| Se arregló un bug conocido | Sacar el caso de `bugs-conocidos.json` |

---

# Guía de mantenimiento

Para quien agrega casos o arregla los que fallan.

- [Estructura](#estructura)
- [Antes de subir un cambio](#antes-de-subir-un-cambio)
- [Correr con Playwright directo](#correr-con-playwright-directo)
- [Login automático con 2FA (TOTP)](#login-automático-con-2fa-totp)
- [Correr en Docker](#correr-en-docker)
- [Correr en CI (GitHub Actions)](#correr-en-ci-github-actions)
- [Zephyr (proyecto MS)](#zephyr-proyecto-ms)
- [Comportamiento de los specs y riesgos conocidos](#comportamiento-de-los-specs-y-riesgos-conocidos)

## Estructura

| Carpeta o archivo | Qué tiene |
|---|---|
| `tests/specs/E2E/` | Los casos, un archivo por flujo (`E2E_03_...spec.ts`) |
| `tests/pages/Commerce/` | Page objects: los locators y las acciones de cada pantalla |
| `tests/helpers/` | Pasos compartidos: Panel Mach, órdenes pagadas para reembolsar, reconexión de la tienda |
| `tests/auth.setup.ts` | Comprueba que la sesión siga viva antes de cada corrida |
| `utils/` | `npm run correr`, el login de Shopify, los reporters y la carga en Zephyr |
| `bugs-conocidos.json` | Casos que hoy fallan por un bug ya reportado |
| `zephyr-casos.json` | Qué caso de Zephyr le corresponde a cada test |
| `.env` | Credenciales y URLs. No se versiona; `.env.example` lista las variables |
| `_referencia/` | Ejemplos del template original. No se usan |

## Antes de subir un cambio

```bash
npm run format    # acomoda el formato
npm run lint      # revisa formato, errores comunes y tipos
```

`npm run lint` junta Prettier, ESLint y TypeScript, y también corre solo en GitHub en cada pull request y en cada push a `main`. Encuentra, por ejemplo, un `await` que falta o un `test.only` olvidado. No abre la tienda.

**Convenciones:**

- Los locators van en los page objects, no en los specs. Prioridad: `data-test`, `test-id`, `id`, `getByRole`, `name`.
- Los comentarios explican por qué algo es así, no qué hace el código. Por ejemplo: "Shopify solo crea la orden si el pago se aprueba".
- **No borrar el comentario `Objetivo:` / `Precondicion:` de cada test ni los títulos de los `test.step`:** de ahí salen los casos de Zephyr. Tampoco la anotación `nexus-qa-caso`, que lo vincula con Nexus QA.
- Las credenciales van solo en el `.env`.

El resto de los estándares del equipo está en [Best-Practices.md](contextfiles/Best-Practices.md).

## Correr con Playwright directo

`npm run correr` alcanza para lo habitual. Para depurar un caso:

```bash
npm test                                                                  # toda la suite, sin las revisiones de "correr"
npx playwright test --project=chromium --grep @pagos                      # por tag: @pagos, @reembolsos, @onboardingydesinstalacion
npx playwright test --project=chromium tests/specs/E2E/E2E_03_MA02PagoAprobadoCompletarDesdeElPanelMach.spec.ts
npm run test:ui:chrome                                                    # interfaz de Playwright, paso a paso
npx playwright show-report                                                # último reporte
```

Usa Google Chrome con la ventana visible. Si no está instalado, `PW_CHANNEL=chromium` en el `.env` usa el Chromium de Playwright (se baja con `npx playwright install chromium`). Con `HEADLESS=1` corre sin ventana, más propenso a que Cloudflare frene el login.

## Login automático con 2FA (TOTP)

El login lo hace `npm run auth:login` (`utils/login-shopify-cdp.ts`): entra al admin de Shopify con email + contraseña, completa el 2FA generando el código con el **secret TOTP** (el mismo que muestra la app autenticadora), pasa la contraseña de la tienda e inicia sesión en el Panel Mach. Deja todo en `playwright/.auth/session.json`, que es lo que usan los tests.

```bash
npm run auth:login     # genera o renueva la sesión
npm test               # corre la suite con esa sesión
```

El proyecto `setup` (`tests/auth.setup.ts`) ya no se loguea: solo verifica que la sesión siga viva y falla con un mensaje claro si venció.

**Por qué el login no corre dentro de Playwright.** `accounts.shopify.com` tiene un hCaptcha en la pantalla del email que detecta al navegador lanzado por Playwright (`navigator.webdriver = true`): el click en "Continuar con correo electrónico" recarga `/lookup` en loop y nunca pide la contraseña. Por eso el script lanza un Chrome normal con el puerto de depuración (`--remote-debugging-port`, `--disable-blink-features=AutomationControlled`) y se le conecta por CDP; así `navigator.webdriver` queda en `false` y el captcha pasa.

**El flujo de la cuenta pasa por passkey.** Si la cuenta tiene clave de acceso configurada, Shopify la ofrece primero y hay que desviarse dos veces, cosa que el script ya hace: después del email, "Inicia sesión con otro método" → "Continuar con contraseña"; y en el 2FA, "Usar la aplicación de autenticación" antes de poder escribir el código.

Variables necesarias en el `.env`:

```env
COMMERCE_SHOPIFY_USERNAME=qa@...
COMMERCE_SHOPIFY_PASSWORD=...
TOTP_SECRET_SHOPIFY=JBSWY3DPEHPK3PXP     # el "secret=" del QR del 2FA (o la URL otpauth:// completa)
COMMERCE_SHOPIFY_STORE_PASSWORD=...      # opcional
CHROME_PATH=                             # opcional, si Chrome no está en la ruta por defecto
CDP_PORT=9222                            # opcional
CAPTCHA_MANUAL_MIN=3                     # opcional: minutos de espera si aparece un captcha visible
```

**Cómo conseguir el secret** (una sola vez por cuenta, ver la guía interna "Guía para obtención de TOTP 2FA en automatizaciones"): al activar el 2FA en Shopify, antes de escanear el QR, tocar "¿No podés escanear el código?" y copiar la clave. Si el 2FA ya está en el celular: Google Authenticator permite exportarlo; Bitwarden/1Password/Aegis/2FAS lo muestran; con Microsoft Authenticator o Authy hay que reconfigurar el 2FA. Ojo al copiarlo a mano: un carácter cambiado da códigos válidos pero equivocados, y Shopify responde "Código incorrecto" sin más pistas.

**Verificar el secret** comparando con la app del celular en el mismo momento (requiere Node >= 22.6):

```bash
npm run totp
```

**Si aparece un captcha visible.** Shopify lo muestra cuando hubo varios intentos de login seguidos: la cuenta queda con puntaje de riesgo alto por un rato. Conviene esperar antes de reintentar, no insistir. Con ventana visible el script da unos minutos para resolverlo a mano (`CAPTCHA_MANUAL_MIN`). Plan B, para hacer el login entero a mano una vez:

```bash
npm run auth:chrome    # abre Chrome con el puerto de depuración; login a mano ahí
npm run auth:save      # vuelca esa sesión a playwright/.auth/session.json
```

**En CI.** El workflow usa un `session.json` guardado como secret (ver "Correr en CI"). Alternativa: correr `npm run auth:login` antes de los tests (necesita un Chrome instalado; con `HEADLESS=1` usa `--headless=new`), o inyectar un `session.json` generado en una máquina con pantalla desde un secret del repo. La IP de datacenter del runner sube la probabilidad de captcha, así que un runner self-hosted es más estable que uno compartido.

**Seguridad:** el secret TOTP es el segundo factor completo. Va solo en el `.env` (que no se versiona) y en los secrets del CI; nunca en el repo, tickets ni capturas. Si se filtra, reconfigurar el 2FA de la cuenta y actualizar la variable. Si los códigos no coinciden con los del celular, revisar que el reloj de la máquina esté sincronizado (NTP).

## Correr en Docker

La imagen (`Dockerfile`) trae Google Chrome y lo corre con ventana sobre una pantalla virtual (xvfb), así que se comporta igual que el local. Las variables se pasan desde el `.env` (no se copia a la imagen) y la sesión y el reporte quedan en carpetas de tu máquina:

```bash
npm run docker:build
```

```bash
npm run docker:test
```

Los argumentos extra van a `playwright test`, por ejemplo para correr un solo spec:

```bash
docker run --rm --env-file .env -v "$PWD/playwright/.auth:/app/playwright/.auth" -v "$PWD/playwright-report:/app/playwright-report" mach-shopify-qa tests/specs/E2E/E2E_03_MA02PagoAprobadoCompletarDesdeElPanelMach.spec.ts
```

La versión de la imagen base (`v1.58.0`) tiene que coincidir con `@playwright/test` del `package-lock.json`; si se actualiza Playwright, actualizar también el `FROM` del `Dockerfile`.

## Correr en CI (GitHub Actions)

El workflow `.github/workflows/playwright.yml` corre la suite en serie (etapa 1), sobre la imagen de Playwright con Google Chrome y pantalla virtual (xvfb):

| Cuándo | Qué corre |
|---|---|
| Lunes a viernes, 02:00 de Chile | Pagos (`@pagos`) y reembolsos (`@reembolsos`), un job por grupo |
| Sábados, 02:00 de Chile | Lo mismo más onboarding y desinstalación (`@onboardingydesinstalacion`, con `ALLOW_APP_UNINSTALL=1`) |
| A mano (Actions > E2E Mach-Shopify > Run workflow) | El grupo elegido, con un filtro `--grep` opcional |

No corre en push ni en PR, y nunca hay dos corridas a la vez (`concurrency`), porque la tienda y el comercio son compartidos. Los grupos corren de a uno; si uno falla, los demás corren igual. En CI hay un reintento por caso (`PW_RETRIES` lo cambia).

**Secrets del repo** (Settings > Secrets and variables > Actions):

- `DOTENV`: el contenido completo del `.env`. `PW_CHROMIUM_PATH` y `CHROME_PATH` no se usan en CI.
- `SHOPIFY_SESSION_JSON_B64`: `playwright/.auth/session.json` en base64. El CI no inicia sesión en Shopify: el captcha bloquea al navegador automatizado.

Para cargarlos o actualizarlos, con `gh` logueado: `npm run ci:secrets`. **Cuando vence la sesión**, el job corta en el setup con "La sesión de Shopify venció". Para renovarla: `npm run auth:login` y después `npm run ci:secrets -- --solo-sesion`.

**Reportes:** el resumen de PASS/FAIL queda en la página de cada corrida. El reporte HTML, las capturas y las trazas se suben como artifacts **solo si el repo es privado**: muestran el admin y el Panel Mach, y las trazas guardan cookies y tokens.

## Zephyr (proyecto MS)

Los casos automatizados viven en Zephyr, en la carpeta `71255634` del proyecto MS. Cada test se vincula con su caso por el código del spec (`E03-TC-001`), a través de `zephyr-casos.json` (código -> clave de Zephyr, por ejemplo `MS-T12`). Ese archivo se versiona.

- **Subir los casos:** `npm run zephyr:casos` lista lo que sale de los specs; `-- --verificar` revisa token, proyecto y carpeta sin cambiar nada; `-- --crear` crea los que faltan, con objetivo, precondición y pasos (los `test.step`, sin los de "Limpieza"). No duplica: saltea los que ya están en el mapa o en la carpeta. Si se agrega un caso nuevo a un spec, se vuelve a correr `-- --crear`.
- **Publicar las corridas:** `utils/reporter-zephyr.ts` crea un ciclo de prueba por corrida con el resultado de cada caso (Pass, Fail, o Blocked si se salteó, con el motivo). Solo publica con `ZEPHYR_PUBLICAR=1` y `ZEPHYR_AUTH_TOKEN`: en CI están los dos (un ciclo por grupo, por ejemplo "Mach-Shopify E2E - reembolsos - <fecha>"); en local no publica salvo que se pida. Si Zephyr no responde, la corrida no falla.
- **Token:** en Zephyr, menú del perfil > API Access Token. Va en el `.env` como `ZEPHYR_AUTH_TOKEN` (y de ahí al secret `DOTENV` con `npm run ci:secrets`).

## Comportamiento de los specs y riesgos conocidos

- **Checkout**: `ShopifyCheckoutPage.goto()` arma solo el carrito (vacia y agrega 1 unidad de `COMMERCE_CHECKOUT_PRODUCT_HANDLE`), completa comprador y direccion y, con Credit card, la tarjeta de prueba (numero `1` = aprobada).
- **Panel Mach**: cada test lo abre en su propia pestana (`abrirPanelMachEnPruebas`), asi "Volver a la tienda" actua sobre la pestana del checkout de Mach. `getEstadoTransaccion()` refresca hasta un estado final (`PANEL_MACH_ESTADO_TIMEOUT_S`, 600 s por defecto).
- **Timeouts**: 15 min por test, 15 s por expect, 30 s por accion, 60 s por navegacion.
- **Desinstalar la app (E2E_01/E2E_02)**: se bloquea salvo `ALLOW_APP_UNINSTALL=1`; borra datos de mach-stage en la tienda compartida y, hasta reconectarla, nadie puede pagar con Mach. Los casos terminan con la tienda conectada.
- **Onboarding (E2E_01/E2E_02)**: solo aparece al instalar la app (Configuracion > Apps > Apps desinstaladas > mach-stage > Instalar). Abrir la app ya instalada responde 400 (`'admin_theme' is not allowed`): no es un flujo contemplado. El onboarding es una pagina aparte de Mach (`/shopify/mach/onboarding/`), no un iframe. Locators verificados el 2026-12-28.
- **Reconectar la tienda**: `npm run onboarding:conectar` desinstala, reinstala y conecta mach-stage con las llaves del `.env` (verifica antes que sean las de staging).
- **Ventana de 14 dias (E2E_08 TC-002, E2E_09 TC-006)**: toman sola la orden pagada con Mach mas reciente de las creadas hace mas de 15 dias (busqueda `financial_status:"paid" created_at:<fecha`). La regla la aplica Mach.
- **Ordenes de los casos de reembolso** (`tests/helpers/ordenPagada.ts`): E2E_07 TC-001/002 y E2E_10 TC-001/002 pagan una orden nueva y la reembolsan apenas aparece en Shopify, sin esperar el "Confirmado" de Mach, que llega unos 5 minutos despues (fuera de la ventana de anulacion). E2E_08 TC-001/003 y E2E_09 TC-001/002 toman la orden mas vieja pagada con Mach en los ultimos 12 dias, sin reembolsos, y cada uno gasta la suya. Los que solo validan el importe (E2E_07 TC-003, E2E_09 TC-003/004, E2E_10 TC-003/004) comparten la mas reciente de dias anteriores. Si no queda ninguna, se paga una nueva y, en E2E_08 TC-001/003 y E2E_09 TC-001/002, se esperan los 5 minutos. La orden usada queda anotada en el reporte (`orden`).
- **Transaccion en el Panel Mach**: con una orden existente, el pago se ubica buscando en "Buscar ID de pago" el ID de pago que muestra la cronologia de la orden en Shopify (Mach guarda el mismo ID). Con una orden recien creada se toma la compra mas reciente con el monto de los tests.
