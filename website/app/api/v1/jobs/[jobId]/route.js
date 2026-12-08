import {flowcyMedia} from '@/lib/editor/flowcy-proxy.mjs';
import {json} from '@/lib/editor/account.mjs';
export const maxDuration = 60;
export async function GET(request,{params}) {
  const {jobId} = await params;
  if (typeof jobId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(jobId)) {
    return json({code:'invalid_request'},400);
  }
  return flowcyMedia(request,'jobs/'+encodeURIComponent(jobId));
}
