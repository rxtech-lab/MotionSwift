'use client';
import {Infinity as InfinityIcon} from 'lucide-react';
import {Popover} from 'radix-ui';

export const labels={'5h':'Five hours','7d':'Seven days','30d':'Thirty days'};
export const time = value => new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const states={unlimited:'Unlimited',no_allowance:'No allowance',unavailable:'Unavailable'};
const display = meter => typeof meter?.percent==='number' ? meter.percent+'%' : states[meter?.state] || 'Unavailable';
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
  if (!meters.length) return null;
  const short=meters.find(m=>m.window==='5h');
  const value=display(short);
  const tone=level(short);
  return <Popover.Root>
    <Popover.Trigger asChild><button type="button" className="ms-usage-trigger" data-level={tone}
      aria-label={'Five-hour usage, '+value+'. Show usage details'} title={'Five hours · '+value}>
      <span className="ms-usage-window-tag">5h</span>
      {tone==='unlimited'
        ?<InfinityIcon className="ms-usage-infinity" size={15} aria-hidden="true"/>
        :<><Bar meter={short}/><span className="ms-usage-value">{typeof short?.percent==='number'?value:tone==='critical'?'0 left':'—'}</span></>}
    </button></Popover.Trigger>
    <Popover.Portal><Popover.Content className="ms-usage-popover" side="bottom" align="end" sideOffset={6} collisionPadding={12} aria-label="Flowcy usage">
      <header><h3>Usage</h3><small>Flowcy agent allowance</small></header>
      {Object.keys(labels).map(window=>{
        const meter=meters.find(m=>m.window===window);
        return <section className="ms-usage-window" data-level={level(meter)} key={window}>
          <div><span>{labels[window]}</span><strong>{display(meter)}</strong></div>
          {meter?.state!=='unlimited' && <Bar meter={meter} label={labels[window]+' usage'}/>}
          <small>{meter?.resetsAt?<>Resets <time dateTime={meter.resetsAt}>{time(meter.resetsAt)}</time></>:meter?.state==='unlimited'?'No limit on this plan':' '}</small>
        </section>;
      })}
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
