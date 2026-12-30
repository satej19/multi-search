import { Router } from 'express';
import { sendOk, buildMeta } from '../../lib/apiResponse.js';
import { db } from '@multi-research/db';

export const healthRouter: ReturnType<typeof Router> = Router();

async function checkDatabase(): Promise<boolean> {
  try {
    await db.orm.public.User.select('id').limit(1).all();
    return true;
  } catch {
    return false;
  }
}

healthRouter.get('/', async (req, res) => {
  sendOk(res, { status: 'ok' }, buildMeta(req));
});

healthRouter.get('/live', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

healthRouter.get('/ready', async (req, res) => {
  const dbOk = await checkDatabase();
  const body = { status: dbOk ? 'ready' : 'degraded', checks: { database: dbOk ? 'up' : 'down' } };
  res.status(dbOk ? 200 : 503).json({ success: dbOk, data: body, meta: buildMeta(req) });
});
