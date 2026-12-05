/**
 * Vidro líquido (estilo iOS 26) para a barra inferior.
 *
 * Como funciona:
 * - Um mapa de deslocamento (canvas) modela a borda da cápsula como uma lente convexa
 *   (perfil "squircle" + lei de Snell). O feDisplacementMap curva o que está atrás nas bordas.
 * - Cada canal de cor é deslocado um pouco diferente: leve franja colorida na borda (como vidro real).
 * - Um segundo mapa (brilho especular) desenha a luz batendo na borda curva, em cima à esquerda
 *   e embaixo à direita. Esse brilho é CSS puro, então aparece em qualquer navegador.
 * - A gota (lente que aparece ao segurar/arrastar) usa um mapa de lupa: aumenta o ícone embaixo.
 *
 * Só navegadores Chromium aplicam filtro SVG em backdrop-filter. Nos outros fica o desfoque comum.
 */

export const supportsRefraction = (): boolean =>
  typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#a)');

const N_GLASS = 1.5;

/** Perfil da superfície na borda: 0 na quina externa, 1 onde a lente fica plana. */
const height = (t: number) => Math.pow(1 - Math.pow(1 - t, 4), 1 / 4);

/** Deslocamento (0..1) de um raio vertical ao atravessar a borda curva, para t em [0,1]. */
function refractionProfile(samples = 128): Float32Array {
  const out = new Float32Array(samples);
  const eps = 1e-3;
  let max = 0;
  for (let i = 0; i < samples; i++) {
    const t = Math.min(Math.max(i / (samples - 1), eps), 1 - eps);
    const slope = (height(t + eps) - height(t - eps)) / (2 * eps);
    const incident = Math.atan(slope); // ângulo da normal com a vertical
    const refracted = Math.asin(Math.sin(incident) / N_GLASS);
    const d = Math.tan(incident - refracted) * (height(t) + 0.6);
    out[i] = d;
    if (d > max) max = d;
  }
  for (let i = 0; i < samples; i++) out[i] /= max || 1;
  return out;
}

const PROFILE = refractionProfile();
const sample = (t: number) => PROFILE[Math.round(Math.min(Math.max(t, 0), 1) * (PROFILE.length - 1))];

interface Geo { dx: number; dy: number; len: number; dist: number }

/** Geometria de cápsula: vetor do eixo central até o ponto e distância até a borda. */
function capsule(x: number, y: number, w: number, h: number): Geo {
  const r = h / 2;
  const px = Math.min(Math.max(x, r), w - r);
  const dx = x - px, dy = y - r;
  const len = Math.hypot(dx, dy) || 1e-6;
  return { dx, dy, len, dist: r - len };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx, img: ctx.createImageData(w, h) };
}

/**
 * Mapa de deslocamento. `zoom` (0..1) acrescenta efeito de lupa no meio (usado na gota).
 * R = deslocamento em x, G = deslocamento em y (128 = parado).
 */
export function displacementMap(w: number, h: number, bezel: number, zoom = 0): string {
  const { c, ctx, img } = canvas(w, h);
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const g = capsule(x + 0.5, y + 0.5, w, h);
      let vx = 0, vy = 0;
      if (g.dist > -1 && g.dist < bezel) {
        // aponta para dentro: a borda mostra o que está mais para o centro (lente convexa)
        const m = sample(Math.max(g.dist, 0) / bezel); // máximo na borda externa, zero (suave) no miolo
        vx = (-g.dx / g.len) * m;
        vy = (-g.dy / g.len) * m;
      }
      if (zoom) {
        vx += (-(x + 0.5 - cx) / cx) * zoom;
        vy += (-(y + 0.5 - cy) / cx) * zoom;
      }
      const i = (y * w + x) * 4;
      img.data[i] = 128 + Math.max(-1, Math.min(1, vx)) * 127;
      img.data[i + 1] = 128 + Math.max(-1, Math.min(1, vy)) * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** Brilho especular na borda curva: luz vindo de cima à esquerda (e reflexo embaixo à direita). */
export function specularMap(w: number, h: number, bezel: number, scale: number): string {
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const { c, ctx, img } = canvas(W, H);
  const lx = -0.55, ly = -0.83; // direção da luz
  const rim = Math.max(1.6, bezel * 0.28) * scale;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = capsule(x + 0.5, y + 0.5, W, H);
      if (g.dist < -0.5 || g.dist > rim) continue;
      const nx = g.dx / g.len, ny = g.dy / g.len;
      const facing = nx * lx + ny * ly; // 1 = de frente para a luz
      const lit = Math.pow(Math.abs(facing), 2.2) * (facing > 0 ? 1 : 0.55);
      const fall = Math.pow(1 - Math.max(g.dist, 0) / rim, 1.8);
      const edgeAA = Math.min(1, g.dist + 0.5); // antisserrilhado na borda externa
      const a = Math.min(1, (0.12 + lit * 0.88) * fall * edgeAA);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** Filtro SVG: desfoque leve + refração com separação de cor + saturação. */
export function GlassFilter({ id, w, h, map, scale, blur, aberration = 0.06 }: {
  id: string; w: number; h: number; map: string; scale: number; blur: number; aberration?: number;
}) {
  const ch = (k: number, m: string, res: string) => (
    <>
      <feDisplacementMap in="soft" in2="map" scale={scale * k} xChannelSelector="R" yChannelSelector="G" result={`${res}d`} />
      <feColorMatrix in={`${res}d`} type="matrix" values={m} result={res} />
    </>
  );
  return (
    <filter id={id} x="0" y="0" width={w} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feImage href={map} x="0" y="0" width={w} height={h} preserveAspectRatio="none" result="map" />
      <feGaussianBlur in="SourceGraphic" stdDeviation={blur} edgeMode="duplicate" result="soft" />
      {ch(1, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', 'r')}
      {ch(1 - aberration, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', 'g')}
      {ch(1 - aberration * 2, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', 'b')}
      <feBlend in="r" in2="g" mode="screen" result="rg" />
      <feBlend in="rg" in2="b" mode="screen" result="rgb" />
      <feColorMatrix in="rgb" type="saturate" values="1.5" />
    </filter>
  );
}
