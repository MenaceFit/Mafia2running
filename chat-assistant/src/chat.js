import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT } from './knowledge.js';

export const LIMITS = { maxMessages: 20, maxChars: 1000 };

export const FALLBACK_REPLY =
  "Je ne peux pas t'aider sur ce point 🙏 Pour toute autre question, n'hésite pas à contacter le vendeur via la page contact.";

export class InputError extends Error {}

// Keeps only what the browser is allowed to send: alternating user/assistant
// text turns, ending with the visitor's question.
export function sanitizeMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw new InputError('messages manquants');
  const recent = raw.slice(-LIMITS.maxMessages);
  const out = [];
  for (const m of recent) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      throw new InputError('message invalide');
    }
    const content = m.content.trim().slice(0, LIMITS.maxChars);
    if (!content) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) prev.content += '\n' + content;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  if (!out.length || out[out.length - 1].role !== 'user') throw new InputError('la dernière question manque');
  return out;
}

export function createResponder({ client = new Anthropic(), model = 'claude-opus-5-5', log = console } = {}) {
  return async function respond(messages) {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 2048,
      output_config: { effort: 'low' },
      // If the model declines for a safety reason, the API retries on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages,
    });

    if (response.stop_reason === 'refusal') {
      log.warn?.('chat refusal', response.stop_details?.category ?? null);
      return FALLBACK_REPLY;
    }
    const text = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    return text || FALLBACK_REPLY;
  };
}
