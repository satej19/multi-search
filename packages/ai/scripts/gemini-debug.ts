import { z } from 'zod';
import { GeminiProvider } from '../src/providers/gemini.js';
import { aiEnv } from '../src/config.js';

const p = new GeminiProvider(aiEnv.GEMINI_API_KEY);
try {
  const t = await p.generateText({ messages: [{ role: 'user', content: 'say pong' }] });
  console.log('TEXT OK', JSON.stringify(t.usage));
} catch (e) { console.log('TEXT FAIL', e); }
try {
  const s = await p.generateStructured({
    messages: [{ role: 'user', content: 'What is 2+2? JSON.' }],
    schema: z.object({ answer: z.number() }),
  });
  console.log('STRUCT OK', JSON.stringify(s.data));
} catch (e) { console.log('STRUCT FAIL', e); }
