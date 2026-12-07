import {readJSON, apiError} from '../../../lib/http.mjs';
import {observePull} from '../../../lib/store.mjs';
import {invalidate} from '../../../lib/catalog';

export async function POST(request) {
  try {
    const pull = await readJSON(request);
    const winner = await observePull(pull);
    invalidate(pull.number);
    return Response.json({winner});
  } catch (error) { return apiError(error); }
}
