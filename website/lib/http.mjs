import {createHash, timingSafeEqual} from 'node:crypto';
import {ReportError, maxReportBytes} from './schema.mjs';

export async function readJSON(request) {
  const secret = process.env.BENCHMARK_UPLOAD_TOKEN;
  const hash = s => createHash('sha256').update(s).digest();
  if (!secret || !timingSafeEqual(hash(request.headers.get('authorization') ?? ''), hash('Bearer ' + secret))) {
    throw new ReportError('Unauthorized', 401);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new ReportError('Expected JSON', 415);
  const limit = () => new ReportError('Report exceeds size limit', 413);
  if (Number(request.headers.get('content-length')) > maxReportBytes) throw limit();
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > maxReportBytes) throw limit();
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ReportError('Malformed JSON'); }
}
export function apiError(error) {
  if (error instanceof ReportError) return Response.json({error: error.message}, {status: error.status});
  console.error('Benchmark storage failed', error.code ?? error.name);
  return Response.json({error: 'Benchmark storage temporarily unavailable'}, {status: 503});
}
