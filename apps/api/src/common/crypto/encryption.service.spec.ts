import { ConfigService } from '@nestjs/config';
import { EncryptionService } from './encryption.service';

describe('EncryptionService', () => {
  const configService = {
    getOrThrow: () => 'unit-test-bank-encryption-key-2026',
  } as unknown as ConfigService;

  const service = new EncryptionService(configService);

  it('encrypts and decrypts bank account numbers accurately', () => {
    const original = '0123456789';
    const encrypted = service.encrypt(original);

    expect(encrypted).not.toContain(original);
    expect(service.decrypt(encrypted)).toBe(original);
  });

  it('produces different ciphertext for identical inputs (random IV)', () => {
    const first = service.encrypt('0123456789');
    const second = service.encrypt('0123456789');
    expect(first).not.toBe(second);
  });

  it('masks account numbers leaving only the last 4 digits', () => {
    expect(service.maskAccountNumber('6789')).toBe('••••••6789');
  });
});
