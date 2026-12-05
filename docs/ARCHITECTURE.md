# Bankoid — guia rápido para quem for mexer

PWA de finanças pessoais, 100% no aparelho. Sem servidor: dados no IndexedDB e backup opcional no Google Drive (pasta oculta do app).

## Regras do projeto
- **Repositório público: nenhum dado pessoal.** Extratos, faturas, prints, planilhas e saldos reais nunca entram aqui (nem em testes, comentários ou histórico). Testes usam só dados inventados. Arquivos `*.local.test.ts`, `samples/`, `*.pdf` estão no `.gitignore`.
- O *client secret* do Google nunca é usado. O client ID (público) fica em `src/config.ts`.
- Interface em PT-BR, pouco texto, números sempre batendo. Nunca dizer "vermelho"/"falta" sem deixar claro se o dia a dia está incluído.
- Cor principal azul `#2456d6` (nunca verde). Tema escuro AMOLED com detalhes dourados. Vidro só na barra inferior.

## Stack
Vite + Preact + TypeScript, vite-plugin-pwa, vitest. pdfjs-dist (PDF), tesseract.js (OCR no aparelho, arquivos copiados para `public/ocr` por `scripts/copy-assets.mjs`), leitor xlsx mínimo com fflate.

## Comandos
- `npm run dev` / `npm run build` (faz `tsc --noEmit` antes) / `npx vitest run`
- Deploy: `.github/workflows/deploy.yml` publica no GitHub Pages a cada push em `main` (https://edugaspars.github.io/Bankoid/, `base: '/Bankoid/'`).

## Modelo de dados (`src/model/types.ts`)
- Dinheiro sempre em **centavos inteiros**; meses como `"AAAA-MM"`.
- `Account` (grupo `corrente` | `contas` "separado para contas" | `reserva`; `ignoreSpending` = conta só para pagar contas, fora do dia a dia).
- `Txn` (lançamento de extrato; `amount` negativo = saída; `key` evita duplicar; `oneOff` = pontual, fora da média).
- `CardBill` (uma por mês de vencimento, com `items`, `upcoming` = parcelas futuras informadas pelo banco). Reimportar o mesmo vencimento **substitui**.
- `Recurring` (contas fixas e entradas; `overrides` por mês; `match` = chave do estabelecimento para reconhecer no extrato).
- `Debt` (financiamento/entrada com parcelas mês a mês), `Pending` (lançado à mão, some quando o extrato/fatura chega), `Settings`.

## Lógica principal
- `src/model/projection.ts`: projeção mês a mês. Começa do saldo das contas fora da reserva; mês atual conta só o que ainda vai vencer; cartão pelo mês de vencimento.
- `src/model/savings.ts`: o que é gasto do dia a dia (tira transferências, cofrinho, fatura, parcelas, contas fixas, contas `ignoreSpending`), média dos 3 últimos meses completos, assinaturas e categorias.
- `src/model/categorize.ts`, `src/model/names.ts`: categorias e nomes bonitos.

## Importação (`src/import/`)
`read.ts` lê o arquivo → `itau.ts` / `parse.ts` / `schedule.ts` / `xlsx.ts` interpretam → `apply.ts` (`prepare` mostra a conferência sem duplicar; `commit` grava). `quick.ts` lê texto colado para lançamentos rápidos.

## Telas (`src/screens/`)
Início (`Home`), Projeção (`Projection`, `SimSheet`, `DayToDaySheet`), Economizar (`Savings`), Importar (`Import`), Ajustes (`Settings`), folhas de edição (`AccountSheet`, `RecurringSheet`, `DebtSheet`, `QuickSheet`, `EntriesSheet`). Componentes base em `src/ui/kit.tsx`; barra inferior em `src/ui/NavBar.tsx` (toque, arrastar com gota de lupa, pílula que estica) e vidro em `src/ui/LiquidGlass.tsx` (mapa de refração por lei de Snell + brilho especular em canvas; refração só em Chromium via `backdrop-filter: url()`, nos outros fica desfoque).

## Estado e sync
`src/store.ts` (estado único, `update(fn)`, `migrate()` para dados antigos), `src/sync/drive.ts` (OAuth no navegador, arquivo `bankoid.json` no appDataFolder, o mais recente vence, backup local antes de trocar).

## Ajustes sugeridos
Um assistente pode propor mudanças nos dados criando `bankoid-ajustes*.json` no Drive do usuário; o app valida, mostra antes/depois e só aplica com toque. Formato e passo a passo: `docs/AJUSTES.md`. Código: `src/adjust/ops.ts`.
