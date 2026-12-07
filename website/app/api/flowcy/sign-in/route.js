import {signIn} from '@/lib/editor/account.mjs';
export function GET(request) { return signIn(request); }
