import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMessages, createResponder, InputError, FALLBACK_REPLY } from '../src/chat.js';
import { createApp, createRateLimiter } from '../src/server.js';

test('sanitizeMessages keeps alternating turns and ends on the question', () => {
  const out = sanitizeMessages([
    { role: 'assistant', content: 'Salut 👋' },
    { role: 'user', content: '  Le paiement est sécurisé ? ' },
    { role: 'user', content: 'et PayPal ?' },
  ]);
  assert.deepEqual(out, [{ role: 'user', content: 'Le paiement est sécurisé ?\net PayPal ?' }]);
});

test('sanitizeMessages rejects bad input', () => {
  assert.throws(() => sanitizeMessages([]), InputError);
  assert.throws(() => sanitizeMessages([{ role: 'system', content: 'x' }]), InputError);
  assert.throws(() => sanitizeMessages([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]), InputError);
});

test('sanitizeMessages trims long messages and history', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(5000) }));
  many.push({ role: 'user', content: 'fin' });
  const out = sanitizeMessages(many);
  assert.ok(out.length <= 20);
  assert.ok(out.every((m) => m.content.length <= 2001));
});

test('responder sends the store prompt and returns the text', async () => {
  let sent;
  const client = { beta: { messages: { create: async (p) => { sent = p; return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Oui 🔒' }] }; } } } };
  const respond = createResponder({ client });
  assert.equal(await respond([{ role: 'user', content: 'sécurisé ?' }]), 'Oui 🔒');
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.equal(sent.fallbacks, 'default');
  assert.match(sent.system[0].text, /Mafia Running/);
});

test('responder returns a polite reply on refusal', async () => {
  const client = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', stop_details: { category: null }, content: [] }) } } };
  const respond = createResponder({ client, log: { warn() {} } });
  assert.equal(await respond([{ role: 'user', content: '?' }]), FALLBACK_REPLY);
});

test('rate limiter blocks after the limit', () => {
  let t = 0;
  const allow = createRateLimiter({ max: 2, windowMs: 1000, now: () => t });
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
  t = 2000;
  assert.equal(allow('a'), true);
});

test('server answers allowed origins and blocks others', async () => {
  const app = createApp({ respond: async () => 'Salut', allowedOrigins: ['https://boutique.test'], log: { error() {} } });
  await new Promise((r) => app.listen(0, r));
  const url = `http://127.0.0.1:${app.address().port}/chat`;
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'yo' }] });
  const ok = await fetch(url, { method: 'POST', headers: { Origin: 'https://boutique.test', 'Content-Type': 'application/json' }, body });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://boutique.test');
  assert.deepEqual(await ok.json(), { reply: 'Salut' });
  const bad = await fetch(url, { method: 'POST', headers: { Origin: 'https://evil.test' }, body });
  assert.equal(bad.status, 403);
  const invalid = await fetch(url, { method: 'POST', headers: { Origin: 'https://boutique.test' }, body: '{nope' });
  assert.equal(invalid.status, 400);
  app.close();
});
