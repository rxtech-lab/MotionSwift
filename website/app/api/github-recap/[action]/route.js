import {finishRecapLogin,recapActivity,signOutRecap,startRecapLogin} from '@/lib/apps/recap-auth.mjs';

export async function GET(request,{params}) {
  switch ((await params).action) {
    case 'sign-in': return startRecapLogin(request);
    case 'callback': return finishRecapLogin(request);
    case 'activity': return recapActivity(request);
    default: return new Response(null,{status:404});
  }
}

export async function POST(request,{params}) {
  if ((await params).action === 'sign-out') return signOutRecap(request);
  return new Response(null,{status:404});
}
