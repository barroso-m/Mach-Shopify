# Imagen para correr la automatización en Docker con Google Chrome visible sobre una pantalla
# virtual (xvfb). La versión de la imagen tiene que coincidir con @playwright/test del package-lock.
#
#   docker build -t mach-shopify-qa .
#   docker run --rm --env-file .env -v "$PWD/playwright/.auth:/app/playwright/.auth" \
#     -v "$PWD/playwright-report:/app/playwright-report" mach-shopify-qa
#
# Ver README, "Correr en Docker".
FROM mcr.microsoft.com/playwright:v1.58.0-noble

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# Google Chrome (la imagen trae solo Chromium). xvfb ya viene en la imagen.
RUN npx playwright install --with-deps chrome

COPY . .

# xvfb-run levanta la pantalla virtual para que Chrome corra con ventana (no headless).
# Los argumentos de `docker run ... <args>` se pasan a `playwright test`.
ENTRYPOINT ["xvfb-run", "--auto-servernum", "--server-args=-screen 0 1920x1080x24", "npx", "playwright", "test", "--project=chromium"]
