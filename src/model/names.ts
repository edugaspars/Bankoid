/** Nomes legíveis para descrições de banco ("NETFLIX.COMSAO PAULOBR" -> "Netflix"). */

const KNOWN: [RegExp, string][] = [
  [/netflix/, 'Netflix'],
  [/youtube/, 'YouTube Premium'],
  [/googleone|googlestorage/, 'Google One'],
  [/anthropic|claude/, 'Claude'],
  [/openai|chatgpt/, 'ChatGPT'],
  [/spotify/, 'Spotify'],
  [/disney/, 'Disney+'],
  [/primevideo|amazonprime/, 'Prime Video'],
  [/totalpass/, 'TotalPass'],
  [/smartfit/, 'Smart Fit'],
  [/wellhub|gympass/, 'Wellhub'],
  [/ifood/, 'iFood'],
  [/99food/, '99Food'],
  [/keeta/, 'Keeta'],
  [/rappi/, 'Rappi'],
  [/99tecnologia|99app|99pop/, '99 (corridas)'],
  [/uber/, 'Uber'],
  [/mercadolivre|mercadolivr/, 'Mercado Livre'],
  [/shpp|shopee/, 'Shopee'],
  [/amazon/, 'Amazon'],
  [/aliexpress/, 'AliExpress'],
  [/shein/, 'Shein'],
  [/petz/, 'Petz'],
  [/petcenter|cobasi/, 'Pet shop'],
  [/claroflex|^claro/, 'Claro'],
  [/arcosdourados|mcdonald/, "McDonald's"],
  [/burgerking/, 'Burger King'],
  [/drogasil|drogaraia|raia/, 'Farmácia'],
  [/pagtosalario|salario/, 'Salário'],
  [/rendpago|rendimento/, 'Rendimento'],
  [/aplicacaocofrinhos|aplicautomat/, 'Guardado no cofrinho'],
  [/resgatecofrinhos/, 'Resgate do cofrinho'],
  [/faturapagaitau|itauunibancoholding/, 'Pagamento da fatura'],
];

const CITY = /\s*(sao\s*paulo\s*br|sao\s*paulob\s*r|sao\s*paulo|sao\s*pa(ulo)?|sao\s*pau|osasco|barueri|campinas|rio de jane\w*|br)$/i;

export function niceName(desc: string): string {
  const raw = desc.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const c = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [re, name] of KNOWN) if (re.test(c)) return name;
  let s = raw
    .replace(/^(mp|dl|pg|pag|ec|ebn|htm|pp)\s?\*\s?/i, '')
    .replace(/\s(ltda|s\.?a\.?|me|eireli|instituicao de pag\w*|instituicao|comercio( e)?|de pag)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (let i = 0; i < 3; i++) s = s.replace(CITY, '').trim();
  s = s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  return s || desc;
}
