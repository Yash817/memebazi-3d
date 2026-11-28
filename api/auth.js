import { handleAuth } from '../api_core.js';

export default async function handler(req, res) {
  return handleAuth(req, res);
}
