import {readJSON, apiError} from '../../../lib/http.mjs';
import {storeReport} from '../../../lib/store.mjs';
import {siteOrigin} from '../../../lib/db.mjs';
import {invalidate} from '../../../lib/catalog';

export async function POST(request) {
  try {
    const report = await readJSON(request);
    const {id, replay} = await storeReport(report);
    invalidate(report.prNumber);
    return Response.json({id, url: siteOrigin() + '/runs/' + id}, {status: replay ? 200 : 201});
  } catch (error) { return apiError(error); }
}
