import { useEffect, useState } from 'preact/hooks';
import { useData } from './store';
import { IChart, IHome, IPiggy, IUpload } from './ui/icons';
import { Home } from './screens/Home';
import { Projection } from './screens/Projection';
import { Savings } from './screens/Savings';
import { Import } from './screens/Import';
import { Settings } from './screens/Settings';
import { initSync } from './sync/drive';
import { LiquidGlassFilter, useLiquidGlass } from './ui/LiquidGlass';

export type Tab = 'inicio' | 'projecao' | 'economizar' | 'importar';
export type Route = Tab | 'ajustes';

const TABS: [Tab, string, preact.FunctionComponent][] = [
  ['inicio', 'Início', () => <IHome />],
  ['projecao', 'Projeção', () => <IChart />],
  ['economizar', 'Economizar', () => <IPiggy />],
  ['importar', 'Importar', () => <IUpload />],
];

export function App() {
  const data = useData();
  const [route, setRoute] = useState<Route>(() => (location.hash.slice(1) as Route) || 'inicio');

  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme;
  }, [data.settings.theme]);

  useEffect(() => {
    initSync();
    const h = () => setRoute((location.hash.slice(1) as Route) || 'inicio');
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);

  const glass = useLiquidGlass('.nav-in');

  const go = (r: Route) => {
    location.hash = r;
    scrollTo(0, 0);
  };

  return (
    <>
      <main class="app">
        {route === 'inicio' && <Home go={go} />}
        {route === 'projecao' && <Projection go={go} />}
        {route === 'economizar' && <Savings go={go} />}
        {route === 'importar' && <Import go={go} />}
        {route === 'ajustes' && <Settings go={go} />}
      </main>
      <nav class="nav" aria-label="Principal">
        {glass && <LiquidGlassFilter {...glass} />}
        <div class={`nav-in ${glass ? 'lg' : ''}`}>
          {(() => { const i = TABS.findIndex(([t]) => t === route); return i >= 0 ? <span class="nav-lens" style={{ transform: `translateX(${i * 100}%)` }} /> : null; })()}
          {TABS.map(([t, label, Icon]) => (
            <button key={t} aria-current={route === t ? 'page' : undefined} onClick={() => go(t)}>
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
