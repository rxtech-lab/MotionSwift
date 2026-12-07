import {flowcy} from '@/lib/editor/flowcy-proxy.mjs';
export function GET(request) { return flowcy(request,'subscriptions'); }
