import {finishSignIn} from '@/lib/editor/account.mjs';
export function GET(request) { return finishSignIn(request); }
