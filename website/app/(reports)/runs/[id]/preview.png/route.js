import {getRun} from '../../../../../lib/store.mjs';
import {preview} from '../../../../../lib/preview';

export async function GET(request,{params}) {
  const run = await getRun((await params).id);
  return run ? preview(run) : new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
}
