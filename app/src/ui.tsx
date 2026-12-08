import { createContext, useContext, type ReactNode } from 'react';
import { translate, type MessageKey } from './i18n';

export type Translate = (key: MessageKey) => string;

export const TranslateContext = createContext<Translate>((key) => translate('de', key));
export const useT = () => useContext(TranslateContext);

/** Seitenüberschrift; erhält nach Seitenwechsel den Fokus (Screenreader, Tastatur). */
export function Heading({ children }: { children: ReactNode }) {
  return <h1 tabIndex={-1}>{children}</h1>;
}
