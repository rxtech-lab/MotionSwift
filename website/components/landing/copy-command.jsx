'use client';
import {useEffect, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {Check, Copy, Terminal} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Tooltip, TooltipContent, TooltipTrigger} from '@/components/ui/tooltip';
import {trackEvent} from '@/lib/analytics.mjs';
import {cn} from '@/lib/utils';

export function CopyCommand({command, className, copy, label = copy.copyCommand}) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 1800);
    return () => clearTimeout(timer);
  }, [status]);
  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      setStatus('copyFailed');
      return;
    }
    setStatus('copied');
    trackEvent('command_copy');
  }
  return <>
    <div className={cn('group flex items-center gap-3 rounded-lg border bg-card py-1.5 pr-1.5 pl-4 font-mono text-[13px] backdrop-blur', className)}>
      <Terminal className="size-4 shrink-0 text-brand" aria-hidden="true"/>
      <code className="min-w-0 flex-1 truncate text-foreground/90">{command}</code>
      <Tooltip><TooltipTrigger asChild>
        <Button size="icon-sm" variant="ghost" onClick={copyToClipboard} aria-label={label}>
          {status === 'copied' ? <Check className="text-brand"/> : <Copy/>}
        </Button>
      </TooltipTrigger><TooltipContent>{copy.copy}</TooltipContent></Tooltip>
    </div>
    <AnimatePresence>{status && <motion.div role="status" initial={{opacity: 0, y: 16, x: '-50%'}} animate={{opacity: 1, y: 0, x: '-50%'}}
      exit={{opacity: 0, y: 16, x: '-50%'}} className="fixed bottom-6 left-1/2 z-50 flex items-center gap-2 rounded-full border bg-card/90 px-4 py-2 text-sm shadow-2xl backdrop-blur">
      {status === 'copied' && <Check className="size-4 text-brand" aria-hidden="true"/>}{copy[status]}</motion.div>}</AnimatePresence>
  </>;
}
