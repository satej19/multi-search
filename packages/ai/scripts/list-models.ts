import { aiEnv } from '../src/config.js';
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${aiEnv.GEMINI_API_KEY}`);
const data = await res.json() as { models?: { name: string }[] };
console.log((data.models ?? []).map(m => m.name).join('\n'));
