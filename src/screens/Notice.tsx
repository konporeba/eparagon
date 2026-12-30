import type { ReactNode } from 'react';
import gonek from '../assets/gonek-alarm.svg';
import { LanguageSwitch, Logo, TornHeader } from '../components/ui';

/** A full-screen message with a worried Gonek. */
export function Notice({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="screen">
      <TornHeader>
        <Logo />
        <img className="gonek" src={gonek} alt="" width="204" height="240" />
      </TornHeader>
      <main>
        <div className="stack">
          <h1>{title}</h1>
          <p>{text}</p>
          {children}
        </div>
        <LanguageSwitch />
      </main>
    </div>
  );
}
