import { handleHealth } from '../api_core.js';

export default async function handler(req, res) {
  return handleHealth(req, res);
}
