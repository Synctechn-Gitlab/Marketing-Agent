import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hashPassword, verifyPassword } from '../src/lib/auth';

describe('Authentication Utilities', () => {
  it('hashes passwords uniquely', async () => {
    const pw = 'secure_password_123';
    const hash1 = await hashPassword(pw);
    const hash2 = await hashPassword(pw);

    // Salting means hashes should be different
    expect(hash1).not.toBe(hash2);

    // Both should verify successfully
    const isValid1 = await verifyPassword(pw, hash1);
    const isValid2 = await verifyPassword(pw, hash2);

    expect(isValid1).toBe(true);
    expect(isValid2).toBe(true);
  });

  it('rejects invalid passwords', async () => {
    const hash = await hashPassword('correct_password');
    const isValid = await verifyPassword('wrong_password', hash);
    expect(isValid).toBe(false);
  });
});
