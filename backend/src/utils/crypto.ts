import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';

export function newId(): string {
  return uuidv4();
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateLinkCode(): string {
  const num = crypto.randomInt(100000, 999999);
  return `DF-${num}`;
}

const ENC_PREFIX = 'enc:v1:';

function deriveAesKey(secretSeed: string): Buffer {
  return crypto.scryptSync(secretSeed, 'dailyflow-settings-salt', 32);
}

export function encryptSecret(plainText: string, secretSeed: string): string {
  if (!plainText) return '';
  if (plainText.startsWith(ENC_PREFIX)) return plainText;
  const key = deriveAesKey(secretSeed);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string, secretSeed: string): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) {
    return stored;
  }
  const parts = stored.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const key = deriveAesKey(secretSeed);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function timingSafeSecretEqual(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
