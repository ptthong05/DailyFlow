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
