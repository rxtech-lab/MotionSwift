'use client';
import {useLocale} from '@/components/locale';
import {startFlowcyCheckout} from '@/components/editor/chat-account';

export function FlowcyAccountGate({account,returnTo,onError,compact=false}) {
  const {copy:{flowcy}} = useLocale();
  if (account.state === 'ready' || account.state === 'loading') return null;

  async function checkout() {
    onError?.('');
    try {await startFlowcyCheckout();}
    catch {onError?.(flowcy.checkoutUnavailable);account.refresh();}
  }

  if (account.state === 'signed_out') {
    return <a className={compact ? 'ms-account-action ms-account-compact' : 'ms-account-action'}
      href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent(returnTo)}>{flowcy.signIn}</a>;
  }
  if (account.state === 'free') {
    return <div className={compact ? 'ms-entitlement ms-entitlement-compact' : 'ms-entitlement'}>
      <p>{flowcy.requiresSubscription}</p>
      <button type="button" className="ms-account-action" onClick={checkout}>{flowcy.purchase}</button>
    </div>;
  }
  if (account.state.endsWith('_unavailable')) {
    return <div className={compact ? 'ms-entitlement ms-entitlement-compact' : 'ms-entitlement'} role="status">
      <p>{flowcy[account.state]}</p>
      <button type="button" onClick={account.refresh}>{flowcy.refresh}</button>
    </div>;
  }
  return null;
}
