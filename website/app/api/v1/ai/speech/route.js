import {flowcyMedia} from '@/lib/editor/flowcy-proxy.mjs';
export const maxDuration = 90;
export function POST(request) { return flowcyMedia(request,'ai/speech'); }
