/**
 * Muestra el código TOTP vigente para comparar con la app del celular (paso 5 de la guía de TOTP).
 *
 *   npm run totp                      -> usa TOTP_SECRET_SHOPIFY del .env
 *   npm run totp -- OTRA_VARIABLE     -> usa otra variable del .env
 *
 * Requiere Node >= 22.6 (corre el TypeScript con --experimental-strip-types).
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { generarTotp, segundosRestantesTotp } from './totp.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true } as dotenv.DotenvConfigOptions);
const variable = process.argv[2] || 'TOTP_SECRET_SHOPIFY';
const secret = process.env[variable];
if (!secret) {
  console.error(`No está definida la variable ${variable} en el .env`);
  process.exit(1);
}
console.log(`${variable}: ${generarTotp(secret)}  (vence en ${segundosRestantesTotp()}s)`);
