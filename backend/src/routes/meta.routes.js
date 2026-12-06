import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

const GRAPH_URL = 'https://graph.facebook.com';

/**
 * Generic helper to call the Meta Graph API.
 */
async function callGraph(path, params = {}) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) {
    const err = new Error('META_ACCESS_TOKEN is not configured');
    err.status = 500;
    throw err;
  }

  const qs = new URLSearchParams({ access_token: token, ...params });
  const res = await fetch(`${GRAPH_URL}${path}?${qs}`);

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body?.error?.message || `Graph API error ${res.status}`);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const data = await callGraph('/me', { fields: 'id,name,email' });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

router.get('/pages', authMiddleware, async (req, res, next) => {
  try {
    const data = await callGraph('/me/accounts', { fields: 'id,name,category' });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

export default router;
