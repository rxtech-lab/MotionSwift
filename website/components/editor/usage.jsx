'use client';
import {Infinity as InfinityIcon} from 'lucide-react';
import {Popover} from 'radix-ui';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {useLocale} from '@/components/locale';

export const usageWindows = ['5h','7d','30d'];
export const usageTime = (value, locale) => new Date(value).toLocaleString(locale,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const display = (meter, copy, locale) => typeof meter?.percent==='number'
  ? new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2}).format(meter.percent/100)
  : copy[meter?.state] || copy.unavailable;

function ResetTime({value, locale, message}) {
  const [before, after] = message.split('{time}');
  return <>{before}<time dateTime={value}>{usageTime(value,locale)}</time>{after}</>;
}
const clamp = value => Math.min(100,Math.max(0,value));
function level(meter) {
  if(meter?.state==='no_allowance') return 'critical';
  if(meter?.state==='unlimited') return 'unlimited';
  if(typeof meter?.percent!=='number') return 'unavailable';
  return meter.percent>=90?'critical':meter.percent>=70?'warning':'normal';
}

function Bar({meter,label}) {
  const tone=level(meter);
  const width=tone==='unlimited'?100:tone==='critical' && typeof meter?.percent!=='number'?100:clamp(meter?.percent ?? 0);
  return <span className="ms-usage-bar" data-level={tone} role={typeof meter?.percent==='number'?'meter':undefined}
    aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={meter?.percent}>
    <span style={{width:width+'%'}}/>
  </span>;
}

export default function Usage({meters}) {
  const {locale, copy:{flowcy:copy}} = useLocale();
  if (!meters.length) return null;
  const short=meters.find(m=>m.window==='5h');
  const value=display(short,copy,locale);
  const tone=level(short);
  return <Popover.Root>
    <Popover.Trigger asChild><button type="button" className="ms-usage-trigger" data-level={tone}
      aria-label={formatMessage(copy.showUsage,{value})} title={copy['5h']+' · '+value}>
      <span className="ms-usage-window-tag">5h</span>
      {tone==='unlimited'
        ?<InfinityIcon className="ms-usage-infinity" size={15} aria-hidden="true"/>
        :<><Bar meter={short}/><span className="ms-usage-value">{typeof short?.percent==='number'?value:tone==='critical'?copy.zero:'—'}</span></>}
    </button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="ms-usage-popover" side="bottom" align="end" sideOffset={6} collisionPadding={12} aria-label={copy.usageTitle}>
      <header><h3>{copy.usage}</h3><small>{copy.allowance}</small></header>
      {usageWindows.map(window=>{
        const meter=meters.find(m=>m.window===window);
        return <section className="ms-usage-window" data-level={level(meter)} key={window}>
          <div><span>{copy[window]}</span><strong>{display(meter,copy,locale)}</strong></div>
          {meter?.state!=='unlimited' && <Bar meter={meter} label={formatMessage(copy.usagePeriod,{window:copy[window]})}/>}
          <small>{meter?.resetsAt?<ResetTime value={meter.resetsAt} locale={locale} message={copy.resets}/>:meter?.state==='unlimited'?copy.noLimit:' '}</small>
        </section>;
      })}
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
