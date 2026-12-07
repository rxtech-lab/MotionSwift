import {flowcy} from '@/lib/editor/flowcy-proxy.mjs';
export function POST(request) { return flowcy(request,'subscriptions/checkout'); }
