'use client';
import {useSyncExternalStore} from 'react';
import {Moon, Sun} from 'lucide-react';
import {Button} from '@/components/ui/button';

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

export function ThemeToggle({copy}) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return <Button type="button" variant="ghost" size="sm" className="justify-start" onClick={() => setTheme(next)}>
    {theme === 'dark' ? <Sun aria-hidden="true"/> : <Moon aria-hidden="true"/>}
    {next === 'light' ? copy.switchLight : copy.switchDark}
  </Button>;
}
