import type { Route } from '../app';
import { IBack, IGear } from './icons';

export function Top({ title, go, back }: { title: string; go: (r: Route) => void; back?: Route }) {
  return (
    <header class="top">
      {back ? (
        <button class="icon-btn" aria-label="Voltar" onClick={() => go(back)} style={{ marginLeft: -10 }}><IBack /></button>
      ) : null}
      <h1 style={{ flex: 1 }}>{title}</h1>
      {!back && <button class="icon-btn" aria-label="Ajustes" onClick={() => go('ajustes')}><IGear /></button>}
    </header>
  );
}
