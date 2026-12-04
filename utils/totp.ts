import crypto from 'crypto';

/**
 * Generador de códigos TOTP (RFC 6238), el mismo código de 6 dígitos que muestra la app
 * autenticadora (Google Authenticator, etc.) a partir del secret del QR.
 *
 * Implementado con `crypto` de Node para no sumar dependencias. Da los mismos códigos que
 * `otplib` (`authenticator.generate(secret)`), que es lo que propone la guía interna de TOTP.
 *
 * El secret se guarda en el .env (nunca en el repo). Ver README, sección "Login automático con 2FA".
 */
export interface TotpOptions {
  /** Cantidad de dígitos del código (por defecto 6). */
  digits?: number;
  /** Segundos que dura cada código (por defecto 30). */
  period?: number;
  /** Algoritmo HMAC (por defecto sha1). */
  algorithm?: 'sha1' | 'sha256' | 'sha512';
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Acepta el secret pelado o la URL otpauth:// completa del QR. Quita espacios y guiones. */
function normalizarSecret(secretOUrl: string): { secret: string; opciones: TotpOptions } {
  const valor = secretOUrl.trim();
  if (valor.startsWith('otpauth://')) {
    const url = new URL(valor);
    const p = url.searchParams;
    return {
      secret: p.get('secret') || '',
      opciones: {
        digits: p.get('digits') ? Number(p.get('digits')) : undefined,
        period: p.get('period') ? Number(p.get('period')) : undefined,
        algorithm: (p.get('algorithm')?.toLowerCase() as TotpOptions['algorithm']) || undefined,
      },
    };
  }
  return { secret: valor, opciones: {} };
}

function base32Decode(secret: string): Buffer {
  const limpio = secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
  let bits = '';
  for (const char of limpio) {
    const idx = BASE32.indexOf(char);
    if (idx === -1) throw new Error(`Secret TOTP inválido: tiene el carácter "${char}" (solo se admiten A–Z y 2–7).`);
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function resolver(secretOUrl: string, options: TotpOptions) {
  const { secret, opciones } = normalizarSecret(secretOUrl);
  if (!secret) throw new Error('Falta el secret TOTP (revisar la variable en el .env).');
  return {
    key: base32Decode(secret),
    digits: options.digits ?? opciones.digits ?? 6,
    period: options.period ?? opciones.period ?? 30,
    algorithm: options.algorithm ?? opciones.algorithm ?? 'sha1',
  };
}

/** Genera el código vigente para el secret (o la URL otpauth://). */
export function generarTotp(secretOUrl: string, options: TotpOptions = {}, ahora = Date.now()): string {
  const { key, digits, period, algorithm } = resolver(secretOUrl, options);
  const contador = Math.floor(ahora / 1000 / period);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(contador));
  const hmac = crypto.createHmac(algorithm, key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binario = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return binario.toString().padStart(digits, '0');
}

/** Segundos que le quedan al código actual antes de vencer. */
export function segundosRestantesTotp(period = 30, ahora = Date.now()): number {
  return period - (Math.floor(ahora / 1000) % period);
}

/**
 * Genera un código con margen para tipearlo: si al actual le quedan menos de `margenSegundos`,
 * espera a la ventana siguiente (evita que venza mientras se escribe).
 */
export async function generarTotpConMargen(secretOUrl: string, options: TotpOptions = {}, margenSegundos = 5): Promise<string> {
  const { period } = resolver(secretOUrl, options);
  const restantes = segundosRestantesTotp(period);
  if (restantes < margenSegundos) await new Promise((r) => setTimeout(r, restantes * 1000 + 500));
  return generarTotp(secretOUrl, options);
}
