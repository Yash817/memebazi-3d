import { handleRoomsHttp } from '../api_core.js';

export default async function handler(req, res) {
  return handleRoomsHttp(req, res);
}
