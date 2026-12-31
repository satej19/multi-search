import { createLLMClient } from '../src/index.js';
const client = createLLMClient({ order: ['gemini'] });
const r = await client.generateText({ messages: [{ role: 'user', content: 'say pong' }] });
console.log('OK', r.text.slice(0,50), JSON.stringify(r.usage));
