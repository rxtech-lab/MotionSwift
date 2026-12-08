'use client';
import {Check} from 'lucide-react';
import {usePathname} from 'next/navigation';
import {Button} from '@/components/ui/button';
import {localeNames, locales, localizedPath, unlocalizedPath} from '@/lib/i18n/routing.mjs';

export function LanguageSelector({locale, label, currentPath, onNavigate}) {
  const pathname = usePathname();
  const path = currentPath ?? unlocalizedPath(pathname);
  return <div className="mt-1 border-t pt-1" role="group" aria-label={label}>
    <p className="px-2.5 py-1 text-xs font-medium text-muted-foreground" aria-hidden="true">{label}</p>
    <div className="grid grid-cols-2 gap-0.5">
      {locales.map(language => {
        const href = localizedPath(language, path);
        const active = locale === language;
        return <Button key={language} asChild variant="ghost" size="sm" className="justify-between px-2.5 aria-[current=page]:bg-accent">
          <a href={href} hrefLang={language} lang={language} aria-current={active ? 'page' : undefined} onClick={event => {
            event.currentTarget.href = href + location.search + location.hash;
            onNavigate?.(event);
          }}>
            {localeNames[language]}{active && <Check className="size-3.5" aria-hidden="true"/>}
          </a>
        </Button>;
      })}
    </div>
  </div>;
}
