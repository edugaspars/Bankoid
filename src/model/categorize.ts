/** Categorias por palavras-chave. Sem IA: regras simples e previsíveis, editáveis na conferência. */

export const CATEGORIES = [
  'Assinaturas', 'Delivery', 'Restaurantes', 'Mercado', 'Transporte', 'Combustível',
  'Compras online', 'Compras no PIX', 'Pet', 'Farmácia e saúde', 'Casa', 'Lazer', 'Educação', 'PIX para pessoas', 'Outros',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categorias que normalmente não dá para cortar (aparecem por último em "Onde economizar") */
export const ESSENTIAL: ReadonlySet<string> = new Set(['Mercado', 'Farmácia e saúde', 'Casa', 'Educação', 'Combustível', 'Pet']);
/** Não entra na sugestão de corte (não é consumo direto) */
export const NO_CUT: ReadonlySet<string> = new Set(['PIX para pessoas']);

const RULES: [Category, RegExp][] = [
  ['Assinaturas', /netflix|spotify|youtube|google ?one|google storage|claude|anthropic|openai|chatgpt|disney|hbo|\bmax\b|prime ?video|amazon ?prime|apple\.com|icloud|deezer|globoplay|paramount|crunchyroll|xbox|playstation|psn|steam|microsoft ?365|adobe|canva|notion|github|dropbox|tidal|kindle unl|audible|skeelo|smart ?fit|total ?pass|gympass|wellhub/i],
  ['Pet', /petz|cobasi|pet ?center|petshop|pet shop|ra[cç][aã]o/i],
  ['Delivery', /ifood|99 ?food|rappi|ze ?delivery|z[eé] delivery|aiqfome|james ?delivery|keeta/i],
  ['Transporte', /uber|\b99\b|99 ?app|99 ?pop|99 ?taxi|cabify|indrive|metr[oô]|sptrans|bilhete|pedagio|ped[aá]gio|sem ?parar|conectcar|veloe|estacion/i],
  ['Combustível', /posto|shell|ipiranga|petrobras|\bbr\b mania|combust|auto ?posto/i],
  ['Mercado', /supermerc|mercado(?! ?livre| ?pago)|atacad|assa[ií]|carrefour|p[aã]o de a[cç]ucar|extra hiper|sonda|dia ?%|hortifruti|oba hort|savegnago|condor|muffato|angeloni|zaffari|giassi|bistek|tenda|makro|sams ?club|padaria|a[cç]ougue/i],
  ['Restaurantes', /restaur|lanch|burger|mc ?donald|bk |burger ?king|subway|pizza|outback|madero|coco bambu|habib|spoleto|china in box|giraffas|starbucks|cafe|caf[eé]|sorvet|a[cç]a[ií]|\bbar\b|choperia|boteco/i],
  ['Compras online', /mercado ?livre|mercadolivre|shopee|amazon|aliexpress|shein|magalu|magazine ?luiza|americanas|casas bahia|kabum|temu|netshoes|centauro/i],
  ['Farmácia e saúde', /drogasil|droga ?raia|raia|pague ?menos|panvel|drogaria|farm[aá]c|s[aã]o jo[aã]o farm|hospital|cl[ií]nica|laborat|odonto|dentist|unimed|amil|hapvida|bradesco sa[uú]de|sulam[eé]rica/i],
  ['Casa', /leroy|telhanorte|c&c|madeira ?madeira|tok ?stok|camicado|etna|mobly|ferragens|material de constr|eletrica|enel|light|cemig|copel|sabesp|cedae|comg[aá]s|naturgy|vivo|claro|tim\b|oi fibra|net servi/i],
  ['Lazer', /cinema|cinemark|uci|kinoplex|ingresso|sympla|eventim|ticket|parque|show|teatro|livraria|saraiva|cultura/i],
  ['Educação', /escola|faculdade|universid|curso|udemy|alura|coursera|duolingo|col[eé]gio|mensalidade/i],
];

export function categorize(description: string, memo?: string): Category {
  for (const [cat, re] of RULES) if (re.test(description)) return cat;
  const m = (memo ?? '').toLowerCase();
  if (/pix qr|qr code|pagamento de pix/.test(m) || /marketplace|pagseguro|pay2all|pagar ?me|instituicao de pag|mercado ?pago|picpay|stone|cielo|getnet|sumup|infinitepay/i.test(description)) return 'Compras no PIX';
  if (/pix enviado|pix agendado|ted|transf/.test(m) && /^[A-Za-zÀ-ú ]+$/.test(description.trim()) && description.trim().split(/\s+/).length >= 2) return 'PIX para pessoas';
  return 'Outros';
}

/** Normaliza descrição para comparar (sem acento, sem números de parcela, sem espaços extras) */
export function normalizeDesc(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ') // parcela 03/10
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Nome "amigável" do estabelecimento para agrupar assinaturas (ex.: "NETFLIX.COM SAO PAULO" -> "netflix com sao paulo") */
export function merchantKey(s: string): string {
  return normalizeDesc(s).split(' ').filter((w) => w.length > 1 && !/^\d+$/.test(w)).slice(0, 2).join(' ');
}
