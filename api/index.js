import { handleAuth, handleBgm, handleHealth, handleRoomsHttp, sendJsonRes } from '../api_core.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const routeParam = (url.searchParams.get('route') || '').replace(/^\/+/, '');
  const pathTail = url.pathname.replace(/^\/api\/?/, '');
  const endpoint = (routeParam || pathTail).split('/')[0];

  if (endpoint === 'health') return handleHealth(req, res);
  if (endpoint === 'bgm') return handleBgm(req, res);
  if (endpoint === 'auth') return handleAuth(req, res);
  if (endpoint === 'rooms') return handleRoomsHttp(req, res);

  return sendJsonRes(res, 404, { error: 'API route not found' });
}
