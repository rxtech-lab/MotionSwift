'use client';
import {useSyncExternalStore} from 'react';
import {Moon, Sun} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Tooltip, TooltipContent, TooltipTrigger} from '@/components/ui/tooltip';

const key = 'motionswift-theme';
const root = () => document.documentElement;

function subscribe(onChange) {
  const node = root();
  if (!node) return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(node, {attributes: true, attributeFilter: ['class']});
  return () => observer.disconnect();
}

const snapshot = () => (root()?.classList.contains('dark') === false ? 'light' : 'dark');

export function useTheme() {
  return useSyncExternalStore(subscribe, snapshot, () => 'dark');
}

export function setTheme(theme) {
  root()?.classList.toggle('dark', theme === 'dark');
  try { localStorage.setItem(key, theme); } catch {}
}

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return <Tooltip><TooltipTrigger asChild>
    <Button variant="ghost" size="icon-sm" onClick={() => setTheme(next)} aria-label={`Switch to ${next} mode`}>
      {theme === 'dark' ? <Sun/> : <Moon/>}
    </Button>
  </TooltipTrigger><TooltipContent>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</TooltipContent></Tooltip>;
}
