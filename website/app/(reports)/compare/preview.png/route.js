import {getRun} from '../../../../lib/store.mjs';
import {preview} from '../../../../lib/preview';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const ids = [q.get('baseline'),q.get('candidate')];
  if (ids.some(id => !id)) return new Response(null,{status:400});
  const [left,right] = await Promise.all(ids.map(id => getRun(id)));
  return left && right ? preview(right,left,true) : new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
}
