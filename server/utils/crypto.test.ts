import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHmacSha256,
  signTableToken,
  verifyHmacSha256,
  verifyTableToken,
} from './crypto';

test('Razorpay HMAC-SHA256 verification accepts valid signatures and rejects tampered payloads', () => {
  const secret = 'test_webhook_secret_key_12345';
  const payload = 'order_ABC123|pay_XYZ789';
  const sig = computeHmacSha256(payload, secret);

  assert.equal(verifyHmacSha256(payload, sig, secret), true);
  assert.equal(verifyHmacSha256('order_ABC123|pay_TAMPERED', sig, secret), false);
  assert.equal(verifyHmacSha256(payload, 'deadbeef', secret), false);
  assert.equal(verifyHmacSha256(payload, '', secret), false);
});

test('QR table token signing and verification prevents table tampering', () => {
  const secret = 'qr_signing_test_secret_987654';
  const token = signTableToken(1, 5, secret);
  const verified = verifyTableToken(token, secret);

  assert.deepEqual(verified, { restaurantId: 1, tableId: 5 });

  // Attempt to tamper with the payload part while keeping signature
  const parts = token.split('_');
  const forgedPayload = Buffer.from('1:6:abcdef', 'utf8').toString('base64url');
  const forgedToken = `sd_${forgedPayload}_${parts[2]}`;
  assert.equal(verifyTableToken(forgedToken, secret), null);

  // Wrong secret rejected
  assert.equal(verifyTableToken(token, 'different_secret_key_12345'), null);
});
