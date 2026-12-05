import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { GlassFilter, displacementMap, specularMap, supportsRefraction } from './LiquidGlass';

export type NavTab<T extends string> = [T, string, preact.FunctionComponent];

interface Maps {
  w: number; h: number; bar: string; barSpec: string;
  dw: number; dh: number; drop: string; dropSpec: string;
}

const BAR_BEZEL = 22;
const DROP_BEZEL = 12;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Barra inferior em vidro líquido. Toque troca de aba; segurar e arrastar mostra uma gota de vidro
 * que aumenta o ícone embaixo e solta na aba mais próxima (como no iOS).
 */
export function NavBar<T extends string>({ tabs, route, go }: { tabs: NavTab<T>[]; route: string; go: (t: T) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const [maps, setMaps] = useState<Maps | null>(null);
  const [refract] = useState(supportsRefraction);
  const [drag, setDrag] = useState<{ x: number; moved: boolean } | null>(null);
  const start = useRef<{ id: number; x0: number; off: number } | null>(null);
  const swallowClick = useRef(false);

  const active = tabs.findIndex(([t]) => t === route);
  const pad = 6;

  // gera os mapas quando o tamanho muda
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    let last = '';
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (!w || !h || `${w}x${h}` === last) return;
      last = `${w}x${h}`;
      const tw = (w - pad * 2) / tabs.length;
      const dw = Math.round(tw + 20), dh = Math.round(h + 18);
      const dpr = Math.min(devicePixelRatio || 1, 3);
      setMaps({
        w, h, dw, dh,
        bar: refract ? displacementMap(w, h, BAR_BEZEL) : '',
        drop: refract ? displacementMap(dw, dh, DROP_BEZEL, 0.6) : '',
        barSpec: specularMap(w, h, BAR_BEZEL, dpr),
        dropSpec: specularMap(dw, dh, DROP_BEZEL, dpr),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tabs.length, refract]);

  // "esticada" da pílula ao trocar de aba, como uma gota de líquido
  const prev = useRef(active);
  useLayoutEffect(() => {
    if (prev.current !== active && prev.current >= 0 && active >= 0 && pill.current && !reducedMotion() && !drag) {
      pill.current.animate(
        [{ scale: '1 1' }, { scale: '1.28 0.86', offset: 0.35 }, { scale: '0.96 1.04', offset: 0.7 }, { scale: '1 1' }],
        { duration: 520, easing: 'ease-out' },
      );
    }
    prev.current = active;
  }, [active]);

  const tabW = maps ? (maps.w - pad * 2) / tabs.length : 0;
  const restX = active >= 0 ? active * tabW : 0;
  const x = drag ? drag.x : restX;

  const onDown = (e: PointerEvent) => {
    if (!maps || e.button > 0) return;
    const r = bar.current!.getBoundingClientRect();
    const local = e.clientX - r.left - pad;
    // começa a gota na aba ativa se o dedo estiver nela; senão, onde tocou
    const onActive = active >= 0 && local >= restX && local <= restX + tabW;
    const startX = onActive ? restX : clampX(local - tabW / 2);
    start.current = { id: e.pointerId, x0: e.clientX, off: startX - local };
    setDrag({ x: startX, moved: false });
  };
  const clampX = (v: number) => Math.max(0, Math.min(v, tabW * (tabs.length - 1)));
  const onMove = (e: PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const moved = drag?.moved || Math.abs(e.clientX - s.x0) > 8;
    if (moved && !drag?.moved) bar.current!.setPointerCapture(e.pointerId);
    const r = bar.current!.getBoundingClientRect();
    const local = e.clientX - r.left - pad;
    setDrag({ x: moved ? clampX(local + s.off) : drag!.x, moved });
  };
  const onUp = (e: PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    if (drag?.moved) {
      swallowClick.current = true;
      const i = Math.round(drag.x / tabW);
      setDrag(null);
      if (tabs[i] && tabs[i][0] !== route) go(tabs[i][0]);
    } else setDrag(null);
  };
  const onCancel = () => { start.current = null; setDrag(null); };

  return (
    <nav class="nav" aria-label="Principal">
      {maps && refract && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <GlassFilter id="lg-bar" w={maps.w} h={maps.h} map={maps.bar} scale={44} blur={2.2} />
          <GlassFilter id="lg-drop" w={maps.dw} h={maps.dh} map={maps.drop} scale={26} blur={0.3} aberration={0.025} />
        </svg>
      )}
      <div class="nav-wrap">
        <div
          ref={bar}
          class={`nav-in ${maps && refract ? 'lg' : ''}`}
          onPointerDown={onDown as any}
          onPointerMove={onMove as any}
          onPointerUp={onUp as any}
          onPointerCancel={onCancel}
          onClickCapture={(e) => { if (swallowClick.current) { swallowClick.current = false; e.stopPropagation(); e.preventDefault(); } }}
        >
          <span class="nav-tint" aria-hidden="true" />
          {active >= 0 && (
            <span
              ref={pill}
              class={`nav-lens ${drag ? 'hide' : ''}`}
              style={{ transform: `translateX(${restX}px)`, width: tabW ? `${tabW}px` : undefined }}
              aria-hidden="true"
            />
          )}
          {tabs.map(([t, label, Icon]) => (
            <button key={t} aria-current={route === t ? 'page' : undefined} onClick={() => go(t)}>
              <Icon />
              {label}
            </button>
          ))}
          {maps && <span class="nav-spec" style={{ backgroundImage: `url(${maps.barSpec})` }} aria-hidden="true" />}
        </div>
        {/* gota: fica fora da barra para "enxergar" (e aumentar) os ícones embaixo */}
        {maps && (
          <span
            class={`nav-drop ${drag ? 'on' : ''} ${drag?.moved ? 'moving' : ''} ${refract ? 'lg' : ''}`}
            style={{
              width: `${maps.dw}px`, height: `${maps.dh}px`,
              transform: `translate(${pad + x + tabW / 2 - maps.dw / 2}px, ${-(maps.dh - maps.h) / 2}px)`,
            }}
            aria-hidden="true"
          >
            <span class="nav-spec" style={{ backgroundImage: `url(${maps.dropSpec})` }} />
          </span>
        )}
      </div>
    </nav>
  );
}
