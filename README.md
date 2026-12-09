# Automation Web - Template

Un template completo y estructurado para proyectos de automatización con **Playwright** (E2E y API testing). Utiliza este repositorio como base para clonar en nuevos proyectos y comenzar con la estructura y dependencias listas para instalar.

---

## 📋 Tabla de Contenidos

- [Descripción General](#descripción-general)
- [Estructura del Proyecto](#estructura-del-proyecto)
- [Instalación y Configuración](#instalación-y-configuración)
- [Primeros Pasos](#primeros-pasos)
- [Cómo Ejecutar los Tests](#cómo-ejecutar-los-tests)
- [Guías de Referencia](#guías-de-referencia)
- [Requisitos](#requisitos)

---

## 📌 Descripción General

Este template está diseñado para:
- ✅ Automatización de pruebas **E2E** (End-to-End) con Playwright
- ✅ Pruebas de **API** con manejo de solicitudes HTTP
- ✅ Generación de datos dinámicos con **Faker**
- ✅ Gestión segura de credenciales con variables de entorno (`.env`)
- ✅ Integración con herramientas de reporte (HTML y JUnit)
- ✅ Flujo de trabajo Git estructurado

---

## 📁 Estructura del Proyecto

```
Automation.Web.Template/
│
├── 📄 README.md                          # Este archivo
├── 📄 package.json                       # Configuración de dependencias y scripts
├── 📄 playwright.config.ts               # Configuración de Playwright
├── 📄 Dockerfile                         # Imagen para correr los tests en Docker (Chrome + xvfb)
├── 📄 .env                               # Variables de entorno (no versionado)
├── 📄 .gitignore                         # Archivos a ignorar en Git
│
├── 📂 contextfiles/                      # Documentación y guías
│   └── Best-Practices.md                 # Estándares, convenciones y mejores prácticas
│
├── 📂 tests/                             # Raíz de los tests
│   ├── 📂 specs/                         # Archivos de especificación (.spec.ts)
│   │   ├── API/                          # Tests de API (API_*.spec.ts)
│   │   └── E2E/                          # Tests E2E (E2E_*.spec.ts)
│   │
│   ├── 📂 pages/                         # Page Objects (patrón recomendado)
│   │   ├── Commerce/                     # Page Objects para Commerce
│   │   │   ├── ReferencePageTemplate-Commerce.ts
│   │   │   └── *Page-Commerce.ts
│   │   └── Shipper/                      # Page Objects para Shipper
│   │       ├── ReferencePageTemplate-Shipper.ts
│   │       └── *Page-Shipper.ts
│   │
│   └── 📂 data/                          # Datos de prueba y referencias
│       ├── dataModelsReference.md        # Guía para generar datos dinámicos
│       └── fakerExamplePage.ts           # Ejemplo de uso de Faker
│
├── 📂 utils/                             # Utilidades compartidas
│   ├── secureFill.ts                     # Función para rellenar campos sensibles
│   ├── totp.ts                           # Generador de códigos 2FA (TOTP) a partir del secret
│   └── zephyr-bulk-upload.js             # Integración con Zephyr (reportes)
│
├── 📂 playwright-report/                 # Reportes HTML generados
│
└── 📂 test-results/                      # Resultados de tests (XML, logs)
```

### 📝 Descripción de Carpetas Clave

| Carpeta | Propósito |
|---------|-----------|
| **contextfiles/** | Documentación interna con guías de estilo, convenciones y mejores prácticas |
| **tests/specs/** | Archivos de tests (.spec.ts) organizados por tipo: API, E2E |
| **tests/pages/** | Implementación del patrón Page Object para organizar y reutilizar selectores |
| **tests/data/** | Datos de prueba estáticos, ejemplos de Faker e interfaces de datos |
| **utils/** | Funciones reutilizables como `secureFill` para rellenar campos sin exponer datos |
| **playwright-report/** | Reportes HTML auto-generados después de ejecutar tests |

---

## 🛠️ Instalación y Configuración

### Requisitos
- **Node.js** >= 16.x
- **npm** >= 8.x

### Paso 1: Clonar el Template

```bash
git clone https://github.com/conexa-projects/Automation.Web.Template ./mi-proyecto
cd mi-proyecto
```

### Paso 2: Instalar Dependencias

```bash
npm install
```

Esto instala:
- **@playwright/test**: Framework de pruebas automatizadas
- **@faker-js/faker**: Generador de datos realistas
- **dotenv**: Carga de variables de entorno
- **axios**: Cliente HTTP para APIs
- **jsonwebtoken**: Manejo de JWT
- **xml2js**: Procesamiento de XML
- **playwright-zephyr**: Integración con reportes

### Paso 3: Configurar Variables de Entorno

Crea un archivo `.env` en la raíz del proyecto:

```bash
# Copiar del archivo de ejemplo (si existe)
cp .env.example .env
```

Luego edita `.env` con tus valores:

```env
# URLs
COMMERCE_URL=https://tu-dominio-commerce.com
SHIPPER_URL=https://tu-dominio-shipper.com
ORDERS_API_URL=https://api.ejemplo.com/orders

# Credenciales (NUNCA hardcodear en código)
COMMERCE_VALID_USERNAME=usuario@ejemplo.com
COMMERCE_VALID_PASSWORD=tu_contraseña_segura
OCA_PASSWORD=contraseña_oca
X_ACCESS_TOKEN=tu_token_aqui
USER_ID=12345
X_USER_ID=67890

```

**⚠️ IMPORTANTE:** Nunca commits `.env` a Git. Se encuentra en `.gitignore` para proteger datos sensibles.

### Paso 4: Instalar Navegadores (Primera vez)

```bash
npx playwright install
```

### Paso 5: Login automático con 2FA (TOTP)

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

**En CI.** Correr `npm run auth:login` antes de los tests (necesita un Chrome instalado; con `HEADLESS=1` usa `--headless=new`), o inyectar un `session.json` generado en una máquina con pantalla desde un secret del repo. La IP de datacenter del runner sube la probabilidad de captcha, así que un runner self-hosted es más estable que uno compartido.

**Seguridad:** el secret TOTP es el segundo factor completo. Va solo en el `.env` (que no se versiona) y en los secrets del CI; nunca en el repo, tickets ni capturas. Si se filtra, reconfigurar el 2FA de la cuenta y actualizar la variable. Si los códigos no coinciden con los del celular, revisar que el reloj de la máquina esté sincronizado (NTP).

### Paso 6: Dónde corre — Chrome local o Docker

**Local:** `npm test` abre **Google Chrome** con la ventana visible y corre los tests en Chrome. Tiene que estar instalado Google Chrome; si no, usar el Chromium de Playwright con `PW_CHANNEL=chromium` en el `.env`. Con `HEADLESS=1` corre sin ventana (más propenso a que Cloudflare frene el login). Para correr también Firefox y WebKit: `npm run test:all-browsers`.

**Docker:** la imagen (`Dockerfile`) trae Google Chrome y lo corre con ventana sobre una pantalla virtual (xvfb), así que se comporta igual que el local. Las variables se pasan desde el `.env` (no se copia a la imagen) y la sesión y el reporte quedan en carpetas de tu máquina:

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

La imagen se construye con `npm ci`, que baja paquetes del registry interno `npm-registry.conexa.ai` (está en el `package-lock.json`): hay que construirla desde una red que llegue a ese registry. La versión de la imagen base (`v1.58.0`) tiene que coincidir con `@playwright/test` del `package-lock.json`; si se actualiza Playwright, actualizar también el `FROM` del `Dockerfile`.

---

### Comportamiento de los specs y riesgos conocidos

- **Checkout**: `ShopifyCheckoutPage.goto()` arma solo el carrito (vacia y agrega 1 unidad de `COMMERCE_CHECKOUT_PRODUCT_HANDLE`), completa comprador y direccion y, con Credit card, la tarjeta de prueba (numero `1` = aprobada).
- **Panel Mach**: cada test lo abre en su propia pestana (`abrirPanelMachEnPruebas`), asi "Volver a la tienda" actua sobre la pestana del checkout de Mach. `getEstadoTransaccion()` refresca hasta un estado final (`PANEL_MACH_ESTADO_TIMEOUT_S`, 600 s por defecto).
- **Timeouts**: 15 min por test, 15 s por expect, 30 s por accion, 60 s por navegacion.
- **Desinstalar la app (E2E_02)**: se bloquea salvo `ALLOW_APP_UNINSTALL=1`; borra datos de mach-stage en la tienda compartida.
- **Onboarding (E2E_01/E2E_02)**: el backend de staging rechaza con 400 (codigo 69001) los parametros `admin_theme` e `id_token`; los locators del onboarding no estan verificados.
- **Pendientes**: usuarios de staff (COMMERCE_STAFF_NO_PERMISSION_*), un pedido de mas de 14 dias para E2E_08 TC-002, y los locators `accesoRestringidoMessage` y `camposObligatoriosMessage`.

## 🚀 Primeros Pasos

### 1. Familiarízate con las Mejores Prácticas

Lee la guía completa de estándares:

📖 [**contextfiles/Best-Practices.md**](contextfiles/Best-Practices.md)

Cubre:
- Nomenclatura de archivos (API_xx_, E2E_xx_)
- Estructura de casos de prueba
- Seguridad y gestión de credenciales
- Flujo de trabajo Git

### 2. Entiende la Generación de Datos

Consulta la guía para generar datos dinámicos:

📖 [**tests/data/dataModelsReference.md**](tests/data/dataModelsReference.md)

Incluye:
- Uso de Faker para datos realistas
- Carga de datos desde CSV y JSON
- Ejemplos prácticos

### 3. Revisa los Templates de Referencia

- 📄 [**tests/pages/Commerce/ReferencePageTemplate-Commerce.ts**](tests/pages/Commerce/ReferencePageTemplate-Commerce.ts) - Patrón Page Object para Commerce
- 📄 [**tests/pages/Shipper/ReferencePageTemplate-Shipper.ts**](tests/pages/Shipper/ReferencePageTemplate-Shipper.ts) - Patrón Page Object para Shipper
- 📄 [**tests/data/fakerExamplePage.ts**](tests/data/fakerExamplePage.ts) - Ejemplo de uso de Faker

---

## 🧪 Cómo Ejecutar los Tests

### Scripts Disponibles

```bash
# Ejecutar todos los tests (headless)
npm test

# Ejecutar tests en modo debug (con pausa)
npm run test:debug

# Ejecutar tests en modo headed (ver navegadores)
npm run test:headed

# Ejecutar tests en UI interactiva
npm run test:ui

# Ejecutar solo en Chrome
npm run test:chrome
npm run test:ui:chrome

# Ejecutar un archivo específico (ej: Login)
npm run test:login
```

### Ejecutar Tests Específicos

```bash
# Por archivo
npx playwright test tests/specs/E2E/E2E_Login.spec.ts

# Por tag
npx playwright test --grep @smoke

# Por proyecto
npx playwright test --project=chromium

# Con múltiples opciones
npx playwright test --headed --project=firefox --grep @regression
```

---

## 📊 Reportes

Después de ejecutar los tests, se generan automáticamente:

### HTML Report
```bash
npx playwright show-report
```

Abre un navegador con un reporte interactivo completo.

### Archivos de Resultados
- `playwright-report/index.html` - Reporte visual
- `test-results/` - Logs detallados de cada ejecución
- `results.xml` - Reporte JUnit para integración CI/CD

---

## 📚 Guías de Referencia

### Para Desarrolladores

| Tema | Archivo |
|------|---------|
| **Estándares y Convenciones** | [Best-Practices.md](contextfiles/Best-Practices.md) |
| **Generación de Datos** | [tests/data/dataModelsReference.md](tests/data/dataModelsReference.md) |
| **Ejemplo Faker** | [tests/data/fakerExamplePage.ts](tests/data/fakerExamplePage.ts) |
| **Template Page Object** | [tests/pages/Commerce/ReferencePageTemplate-Commerce.ts](tests/pages/Commerce/ReferencePageTemplate-Commerce.ts) |

### Para Convenciones

**Nomenclatura de Archivos:**
- Tests de API: `API_xx_{descripcion}.spec.ts` (ej: `API_01_Consultar_ventas.spec.ts`)
- Tests E2E: `E2E_xx_{descripcion}.spec.ts` (ej: `E2E_05_Login.spec.ts`)
- Page Objects: `{NombrePagina}Page-{Cliente}.ts` (ej: `LoginPage-Commerce.ts`)

**Estructura de Tests:**
- Dividir casos de prueba en múltiples `test()` bloques lógicos
- Un `test.describe()` por flujo o funcionalidad
- Usar `await test.step()` para pasos documentados

**Seguridad:**
- ✅ Usar `process.env` para datos sensibles
- ❌ Nunca hardcodear credenciales
- Usar función `secureFill()` de utils para campos de contraseña

---

## 🔄 Flujo de Trabajo Git

1. **Crear rama**: `git checkout -b feature/nombre-del-ticket` desde `main`
2. **Desarrollar e iterar**: Crear tests, Page Objects y utilidades
3. **Validar localmente**: Ejecutar `npm test` antes de push
4. **Push a remoto**: `git push origin feature/nombre-del-ticket`
5. **Pull Request**: Crear PR hacia `main` (requiere aprobación)
6. **Merge**: Solo después de validar tests en CI/CD

---

## 📦 Dependencias Principales

```json
{
  "devDependencies": {
    "@playwright/test": "^1.58.0",      // Framework de testing
    "@faker-js/faker": "^10.2.0",       // Generador de datos
    "dotenv": "^16.6.1",                // Variables de entorno
    "playwright-zephyr": "^1.2.0"       // Reporte de tests
  },
  "dependencies": {
    "axios": "^1.13.6",                 // Cliente HTTP
    "jsonwebtoken": "^9.0.3",           // Tokens JWT
    "xml2js": "^0.6.2",                 // Procesamiento XML
    "form-data": "^4.0.5"               // Manejo de multipart
  }
}
```

---

## 🎯 Próximos Pasos Recomendados

1. ✅ Instala todas las dependencias (`npm install`)
2. ✅ Configura `.env` con tus datos
3. ✅ Lee [Best-Practices.md](contextfiles/Best-Practices.md) completamente
4. ✅ Clona un archivo `.spec.ts` existente como base
5. ✅ Crea tu primer Page Object basado en los templates
6. ✅ Ejecuta un test con `npm test`
7. ✅ Revisa el reporte HTML: `npx playwright show-report`

---

## ❓ Preguntas Frecuentes

**P: ¿Dónde guardo credenciales?**  
R: En el archivo `.env` (no versionado). Accede con `process.env.VARIABLE_NAME`

**P: ¿Cómo creo nuevos tests?**  
R: Copia un `.spec.ts` existente y ajusta la nomenclatura. Usa los File Templates como referencia.

**P: ¿Cómo genero datos aleatorios?**  
R: Usa Faker. Revisa `tests/data/fakerExamplePage.ts` para ejemplos.

**P: ¿Qué es un Page Object?**  
R: Patrón que encapsula selectores y acciones de una página. Aumenta mantenibilidad y reutilización.

**P: ¿Cómo ejecuto solo un test?**  
R: `npx playwright test tests/specs/E2E/E2E_Login.spec.ts`

---

## 📞 Soporte

Para dudas sobre:
- **Convenciones**: Revisa [Best-Practices.md](contextfiles/Best-Practices.md)
- **Datos de prueba**: Consulta [tests/data/dataModelsReference.md](tests/data/dataModelsReference.md)
- **Playwright**: Oficial: https://playwright.dev/docs/intro

---

**Template versión 1.6.1** | Última actualización: 24 Junio 2026
