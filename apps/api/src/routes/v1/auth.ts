import { Router } from 'express';
import { registerSchema, loginSchema } from '../../schemas/auth.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { authRateLimit } from '../../middleware/rateLimit.js';
import { setAuthCookies, clearAuthCookies, REFRESH_COOKIE } from '../../lib/cookies.js';
import { sendOk, sendCreated, buildMeta } from '../../lib/apiResponse.js';
import { Errors } from '../../lib/errors.js';
import * as authService from '../../services/auth.service.js';
import { getAuthUser } from '../../middleware/auth.js';

export const authRouter: ReturnType<typeof Router> = Router();

authRouter.post('/register', authRateLimit, validate({ body: registerSchema }), async (req, res) => {
  const user = await authService.register(req.body);
  const tokens = await authService.issueTokenPair(user);
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  sendCreated(res, { user }, buildMeta(req));
});

authRouter.post('/login', authRateLimit, validate({ body: loginSchema }), async (req, res) => {
  const user = await authService.login(req.body);
  const tokens = await authService.issueTokenPair(user);
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  sendOk(res, { user }, buildMeta(req));
});

authRouter.post('/refresh', authRateLimit, async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE];
  if (!refreshToken) throw Errors.unauthorized('Missing refresh token');

  const { user, tokens } = await authService.refreshTokens(refreshToken);
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
  sendOk(res, { user }, buildMeta(req));
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookies(res);
  sendOk(res, { loggedOut: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const { userId } = getAuthUser(req);
  const user = await authService.getUserById(userId);
  if (!user) throw Errors.unauthorized('Account no longer exists');
  sendOk(res, { user }, buildMeta(req));
});
