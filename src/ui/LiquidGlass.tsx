import { useEffect, useState } from 'preact/hooks';

/**
 * Filtro SVG de "vidro líquido": um mapa de deslocamento em forma de cápsula faz o que está atrás
 * se curvar nas bordas (refração de lente), com leve separação de cores na borda (como vidro real).
 * Funciona no Chrome/Android (backdrop-filter com url()). Em outros navegadores fica o desfoque comum.
 */
function displacementMap(w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const r = h / 2;
  const bezel = Math.min(r, 24);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = Math.min(Math.max(x + 0.5, r), w - r);
      const dx = x + 0.5 - px, dy = y + 0.5 - r;
      const len = Math.hypot(dx, dy) || 1;
      const dist = r - len; // distância até a borda (por dentro)
      let vx = 0, vy = 0;
      if (dist < bezel && dist > -1) {
        const t = 1 - Math.max(dist, 0) / bezel;
        const mag = Math.pow(t, 2.4); // lente convexa: forte na borda, some no meio
        vx = (-dx / len) * mag;
        vy = (-dy / len) * mag;
      }
      const i = (y * w + x) * 4;
      img.data[i] = 128 + vx * 127;
      img.data[i + 1] = 128 + vy * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

export function useLiquidGlass(selector: string) {
  const [size, setSize] = useState<{ w: number; h: number; map: string } | null>(null);
  useEffect(() => {
    const el = document.querySelector(selector) as HTMLElement | null;
    // só navegadores Chromium aplicam filtro SVG no backdrop-filter (Safari/Firefox ficam com o desfoque)
    if (!el || !/Chrome\//.test(navigator.userAgent)) return;
    let last = '';
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      const k = `${w}x${h}`;
      if (!w || !h || k === last) return;
      last = k;
      setSize({ w, h, map: displacementMap(w, h) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [selector]);
  return size;
}

export function LiquidGlassFilter({ w, h, map }: { w: number; h: number; map: string }) {
  const S = 40;
  const ch = (scale: number, rgb: string, res: string) => (
    <>
      <feDisplacementMap in="soft" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" result={`${res}d`} />
      <feColorMatrix in={`${res}d`} type="matrix" values={rgb} result={res} />
    </>
  );
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="liquid-glass" x="0" y="0" width={w} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feImage href={map} x="0" y="0" width={w} height={h} preserveAspectRatio="none" result="map" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.8" result="soft" />
        {ch(S, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', 'r')}
        {ch(S + 3, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', 'g')}
        {ch(S + 6, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', 'b')}
        <feBlend in="r" in2="g" mode="screen" result="rg" />
        <feBlend in="rg" in2="b" mode="screen" result="rgb" />
        <feColorMatrix in="rgb" type="saturate" values="1.25" />
      </filter>
    </svg>
  );
}
