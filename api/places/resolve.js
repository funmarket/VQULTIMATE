/** Vercel route; the lookup itself lives in server/places. */
import { handleVercelPlaceApi } from '../../server/vercelPlaceApi.mjs';
export default (req, res) => handleVercelPlaceApi(req, res, 'resolve');
