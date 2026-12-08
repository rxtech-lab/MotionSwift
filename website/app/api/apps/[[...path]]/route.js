import {handleApps} from '@/lib/apps/http.mjs';

export const maxDuration = 60;
export async function GET(request,{params}) {return handleApps(request,(await params).path ?? []);}
export const POST = GET;
export const DELETE = GET;
