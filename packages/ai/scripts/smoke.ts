import { z } from 'zod';
import { createLLMClient } from '../src/index.js';

const client = createLLMClient({
  recordUsage: (u) => console.log('USAGE>', JSON.stringify(u)),
});

const text = await client.generateText({
  messages: [{ role: 'user', content: 'Reply with exactly: pong' }],
  purpose: 'smoke',
});
console.log('TEXT>', text.text.slice(0, 200));

const structured = await client.generateStructured({
  messages: [{ role: 'user', content: 'What is 2+2? Answer as JSON.' }],
  schema: z.object({ answer: z.number(), explanation: z.string() }),
  purpose: 'smoke-structured',
});
console.log('STRUCT>', JSON.stringify(structured.data));
