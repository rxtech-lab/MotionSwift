import {flowcy} from '@/lib/editor/flowcy-proxy.mjs';
export const maxDuration = 65;
export function POST(request) { return flowcy(request,'agent/chat'); }
