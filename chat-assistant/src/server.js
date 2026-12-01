import http from 'node:http';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { createResponder, sanitizeMessages, InputError } from './chat.js';

const MAX_BODY = 32 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new InputError('message trop long')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Simple in-memory limit per visitor IP (enough for one small server).
export function createRateLimiter({ max = 20, windowMs = 10 * 60 * 1000, now = () => Date.now() } = {}) {
  const hits = new Map();
  return (key) => {
    const t = now();
    const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (list.length >= max) { hits.set(key, list); return false; }
    list.push(t);
    hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((x) => t - x < windowMs)) hits.delete(k);
    return true;
  };
}

export function createApp({ respond, allowedOrigins = [], limiter = createRateLimiter(), log = console }) {
  const isAllowed = (origin) => allowedOrigins.includes('*') || allowedOrigins.includes(origin);

  return http.createServer(async (req, res) => {
    const origin = req.headers.origin || '';
    const headers = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' };
    if (origin && isAllowed(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
      headers['Access-Control-Max-Age'] = '600';
    }
    const send = (status, body) => { res.writeHead(status, headers); res.end(body === undefined ? '' : JSON.stringify(body)); };
    const path = (req.url || '').split('?')[0];

    if (req.method === 'GET' && path === '/health') return send(200, { ok: true });
    if (path !== '/chat') return send(404, { error: 'introuvable' });
    if (origin && !isAllowed(origin)) return send(403, { error: 'origine non autorisée' });
    if (req.method === 'OPTIONS') return send(204);
    if (req.method !== 'POST') return send(405, { error: 'méthode non autorisée' });

    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (!limiter(ip)) return send(429, { error: 'Trop de messages, réessaie dans quelques minutes.' });

    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const messages = sanitizeMessages(body.messages);
      const reply = await respond(messages);
      return send(200, { reply });
    } catch (err) {
      if (err instanceof InputError || err instanceof SyntaxError) return send(400, { error: 'requête invalide' });
      if (err instanceof Anthropic.RateLimitError) return send(503, { error: "L'assistant est très demandé, réessaie dans un instant." });
      if (err instanceof Anthropic.AuthenticationError) { log.error('clé API Anthropic invalide'); return send(503, { error: 'assistant indisponible' }); }
      if (err instanceof Anthropic.APIError) { log.error('Anthropic API error', err.status, err.message); return send(502, { error: 'assistant indisponible' }); }
      log.error('chat error', err);
      return send(500, { error: 'assistant indisponible' });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const allowedOrigins = String(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!allowedOrigins.length) console.warn('ALLOWED_ORIGINS est vide : le site ne pourra pas appeler l’assistant.');
  const respond = createResponder({ model: process.env.CHAT_MODEL || 'claude-opus-5-5' });
  const port = Number(process.env.PORT) || 8787;
  createApp({ respond, allowedOrigins }).listen(port, () => console.log(`chat-assistant en écoute sur le port ${port}`));
}
