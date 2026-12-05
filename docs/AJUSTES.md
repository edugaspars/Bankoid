# Ajustes sugeridos (arquivo `bankoid-ajustes*.json`)

Um jeito de propor mudanças nos dados do Bankoid sem mexer neles direto. O app acha o arquivo no Drive do usuário, mostra cada item com **antes → depois**, e só muda algo quando ele toca em **Aplicar** (pode deixar itens de fora ou descartar tudo). Código: `src/adjust/ops.ts` (validação, prévia, aplicação), `src/sync/drive.ts` (`checkAdjustments`), `src/screens/AdjustSheet.tsx`.

## Como entregar um arquivo (para o assistente)

1. Leia os dados atuais em `Meu Drive/Bankoid/bankoid-diagnostico.json` (o usuário gera em Ajustes → "Enviar cópia para diagnóstico"). Dali saem os `id` e nomes exatos.
2. Crie **um arquivo novo** com o conector do Google Drive (`create_file`):
   - `title`: `bankoid-ajustes-AAAAMMDD-HHMM.json` (precisa começar com `bankoid-ajustes`)
   - `parentId`: a pasta `Bankoid` (opcional, mas organiza)
   - `contentMimeType`: `application/json`, `disableConversionToGoogleType`: `true`, `textContent`: o JSON
3. O usuário abre o app: aparece "Há ajustes sugeridos" no Início (se a permissão de leitura já foi dada) ou ele toca em Ajustes → **Ajustes sugeridos**. Na primeira vez o Google pede permissão de leitura do Drive (`drive.readonly`; o app só procura arquivos com esse nome e nunca altera nada lá).
4. Aplicado ou descartado, o app guarda o id do arquivo e o `id` interno em `adjustDone` e não mostra de novo. Para mudar algo depois, crie outro arquivo com outro `id`. Pode apagar o arquivo antigo (`trash_file`) se quiser.

Nunca coloque dados reais deste usuário no repositório (este documento usa só exemplos inventados).

## Formato

```json
{
  "bankoid": "ajustes",
  "version": 1,
  "id": "2026-12-05-contas",
  "createdAt": "2026-12-05T22:30:00Z",
  "note": "Texto curto que aparece no topo (opcional)",
  "ops": [ ... ]
}
```

Regras (o app recusa o arquivo inteiro se alguma falhar):
- **Valores sempre em centavos, número inteiro**: R$ 1.340,35 → `134035`. `1340.35` é recusado.
- Meses `"AAAA-MM"`, datas `"AAAA-MM-DD"`, dias 1 a 31.
- Campos desconhecidos são recusados. Textos até 80 caracteres (`note` do item até 140). Até 100 itens, arquivo até 256 KB.
- Cada item pode ter `"note"`: uma linha que aparece embaixo dele.
- `target` é `{"id": "..."}` (melhor, vem do diagnóstico) ou `{"name": "..."}` (nome exato, sem diferenciar maiúsculas e acentos). Se não achar, ou achar mais de um, o item aparece como "Não dá" e é pulado.
- Itens são aplicados em ordem; um item pode mexer no que um anterior criou.

## Tipos de item (`op`)

### `recurring.add` — nova conta fixa ou entrada
`Recurring` do app. Parcelamento fora do cartão = conta fixa com `until`. Entrada de um mês só (ex.: 13º) = `from` igual a `until`.
```json
{ "op": "recurring.add", "name": "Pessoa Exemplo", "type": "saida", "amount": 25000, "day": 4, "from": "2026-12", "until": "2027-01", "note": "PIX mensal" }
```
Campos: `name`, `type` (`"entrada"`|`"saida"`), `amount`, `day`, `from`, opcionais `until`, `match` (como aparece no extrato, para não contar como dia a dia).

### `recurring.update` — mudar conta fixa/entrada
```json
{ "op": "recurring.update", "target": { "name": "Internet" }, "set": { "amount": 12000, "until": null }, "overrides": { "2027-02": 0, "2027-03": null } }
```
`set` (todos opcionais): `name`, `amount`, `day`, `from`, `until` (`null` = sem fim), `match` (`null` = tira). `overrides`: valor diferente num mês; `null` apaga a exceção daquele mês.

### `recurring.remove`
```json
{ "op": "recurring.remove", "target": { "id": "abc123" } }
```

### `debt.add` — nova dívida com valor mês a mês
```json
{ "op": "debt.add", "name": "Empréstimo Exemplo", "group": "outra", "day": 10, "payments": { "2027-01": 50000, "2027-02": 50000 } }
```

### `debt.update` — mudar valores de uma dívida (financiamento, entrada)
```json
{ "op": "debt.update", "target": { "name": "Entrada Exemplo" }, "fill": { "from": "2026-12", "to": "2028-04", "amount": 134035 }, "payments": { "2027-06": 0 } }
```
`fill` = mesmo valor em todos os meses do período (inclusive). `payments` = mês a mês, aplicado depois do `fill`; `null` apaga o mês. `set`: `name`, `day`.

### `account.setBalance` — saldo de uma conta
```json
{ "op": "account.setBalance", "target": { "name": "Cofrinho Exemplo" }, "balance": 150000, "date": "2026-12-05" }
```
Saldo pode ser negativo.

### `entry.mark` — marcar lançamentos (extrato e fatura)
```json
{ "op": "entry.mark", "match": { "description": "PET SHOP", "from": "2026-09-01", "to": "2026-11-30", "amount": 19990 }, "oneOff": true, "category": "Pets" }
```
`match.description` = trecho da descrição (sem diferenciar maiúsculas/acentos); opcionais `date`, `from`, `to`, `amount` (centavos, positivo = gasto). `oneOff: true` = pontual (sai da média do dia a dia), `false` = volta para a média. `category` opcional. Precisa achar de 1 a 200 lançamentos.

## Exemplo completo (inventado)
```json
{
  "bankoid": "ajustes", "version": 1, "id": "exemplo-1",
  "note": "Contas combinadas na conversa",
  "ops": [
    { "op": "recurring.add", "name": "Pessoa Exemplo", "type": "saida", "amount": 25000, "day": 4, "from": "2026-12", "until": "2027-01" },
    { "op": "recurring.add", "name": "Ração", "type": "saida", "amount": 10000, "day": 15, "from": "2026-12" },
    { "op": "debt.update", "target": { "name": "Entrada Exemplo" }, "fill": { "from": "2026-12", "to": "2028-04", "amount": 134035 } }
  ]
}
```
