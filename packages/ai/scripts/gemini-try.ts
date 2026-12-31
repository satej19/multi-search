import { GeminiProvider } from '../src/providers/gemini.js';
import { aiEnv } from '../src/config.js';
const model = process.argv[2]!;
const p = new GeminiProvider(aiEnv.GEMINI_API_KEY, model);
const t = await p.generateText({ messages: [{ role: 'user', content: 'say pong' }] });
console.log('OK', model, JSON.stringify(t.usage));
