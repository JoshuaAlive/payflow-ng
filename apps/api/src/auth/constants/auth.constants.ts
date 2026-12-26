import { createHash, randomBytes } from 'crypto';

export const ACCESS_TOKEN_COOKIE = 'payflow_access_token';
export const REFRESH_TOKEN_COOKIE = 'payflow_refresh_token';
export const BCRYPT_SALT_ROUNDS = 12;

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function generateOrganisationCode(name: string): string {
  const prefix =
    name
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 4) || 'ORG';
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${suffix}`;
}
