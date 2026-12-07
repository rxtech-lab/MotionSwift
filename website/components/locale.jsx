'use client';
import {createContext, useContext} from 'react';

const Locale = createContext(null);

export function LocaleProvider({locale, copy, site, children}) {
  return <Locale.Provider value={{locale, copy, site}}>{children}</Locale.Provider>;
}

export function useLocale() {
  return useContext(Locale);
}
