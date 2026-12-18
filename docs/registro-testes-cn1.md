# CN-1 · Contas a Prazo · Registro de testes

Execução em 18/12/2026, **somente na base fictícia** (`cn1-schema-sanitizado-e-seed-sintetico.sql`)
num PostgreSQL 16 local e descartável. Nada foi aplicado no Supabase real.

## Como rodar

```bash
# 1) Banco: dry-run, migração, cenários C1–C7, rollback, reaplicação e concorrência
#    (precisa de psql/createdb/pg_dump apontando para um Postgres LOCAL de teste)
scripts/testar-cn1.sh caminho/para/cn1-schema-sanitizado-e-seed-sintetico.sql

# 2) Tela: contas de restante / parcial / FIFO / chave de idempotência (Node 18+)
node scripts/testar-cn1-tela.js app.js
node --check app.js && node --check sw.js
```

Ordem para produção (só com 2º aceite do Cayque): `03` (dry-run) → conferir → `01` (migração).
Se precisar desfazer: `02` (rollback).

## Resultado

| Etapa | Resultado |
|---|---|
| Seed sintético carregado | OK |
| `03_dry_run_somente_leitura.sql` (transação READ ONLY) | OK: PED-5001 projetado com pago 200, restante 3.500, Em aberto; avulso de R$ 200 vai para a CN Variedades; nenhuma sobra sem destino |
| `01_migracao_contas_a_prazo.sql` | OK: PED-5001 `total 3700`, `valor_pago 200`, Em aberto; cliente `valor_usado 3500`; 1 alocação de 200; pagamento ganhou `empresa_id` da CN |
| `04_testes_6_cenarios.sql` | OK: 51 verificações, 0 falhas |
| `02_rollback_contas_a_prazo.sql` | OK: estrutura (`pg_dump -s` de `public` e `cn_privado`) idêntica à original |
| Reaplicar `01` depois do rollback | OK |
| `node --check app.js` / `sw.js` | OK |
| `scripts/testar-cn1-tela.js` | OK: 12 verificações |

## Verificações dos 6 cenários (saída real)

- C1 nota fica Em aberto com 300 pago e total original 1000
- C1 valor_usado do cliente = 700 (restante)
- C1 uma alocação gravada
- C2 nota quitada vira Pago com valor_pago 1000
- C2 valor_usado do cliente = 0
- C2 quitação exata não gera crédito
- C2 nota quitada não aceita nova baixa
- C3 nota com vencimento passado é marcada Vencido no recálculo
- C3 valor_vencido continua 500
- C3 valor_usado = 500 + 400
- C3 nota vencida não foi tocada
- C3 nota escolhida recebeu 400
- C4 avulso sem empresa com notas em 2 empresas é recusado
- C4 nota CN mais antiga (vence antes) quitada com 400
- C4 segunda nota CN recebeu 200
- C4 nota Farias intocada (mesmo vencendo antes)
- C4 um único registro de pagamento
- C4 rateio em 2 alocações somando 600
- C4 pagamento gravado na empresa CN
- C4 valor_usado = 300 CN + 300 Farias
- C5 nota quitada
- C5 crédito de 200 registrado na empresa CN
- C5 movimento de crédito com saldo antes/depois e pagamento
- C5 auditoria do crédito gravada
- C5 nenhum crédito na Farias
- C5 crédito não reduz valor_usado abaixo de 0
- C5 segundo excedente soma 50 no mesmo saldo (250) com novo movimento
- C6 repetir a mesma chave devolve o mesmo pagamento
- C6 clique duplo não duplica baixa
- C6 RPC v1 registrar_pagamento_cliente_cn não existe mais
- C6 assinatura antiga de 8 argumentos da v2 não existe mais
- C6 vendedor não pode dar baixa
- C6 usuário sem papel não pode dar baixa
- C6 tabela de alocações não aceita escrita direta do painel
- C6 vendedor não enxerga créditos de clientes
- C6 dono enxerga créditos de clientes
- C6 cancelar nota com baixa parcial é bloqueado
- C6 cancelar PED-5001 (avulso migrado) é bloqueado
- C6 venda Pix à vista fechada pelo fluxo real
- C6 venda à vista nasce com valor_pago = total
- C6 venda à vista não mexe no valor_usado
- C6 venda à vista sem pagamento posterior pode ser cancelada
- C6 cancelamento devolve o estoque
- C6 cancelamento à vista não mexe no valor_usado
- C6 venda a prazo nasce Em aberto com valor_pago 0
- C6 venda a prazo soma 370 ao valor_usado (900 + 370)
- C6 cancelar nota a prazo sem pagamento volta valor_usado a 900
- C6 saldo anterior soma 250 ao valor_usado
- C6 resumo_receber_cn responde
- C6 valor_usado de todos os clientes = soma do restante das notas abertas
- C6 valor_pago das notas abertas = soma das alocações

## Observação do ambiente de teste

No seed sanitizado, `cn_privado.concluir_v2` só tem `EXECUTE` para `postgres` (já era assim antes
da CN-1; a migração não muda essa permissão). Por isso, nos testes de fechamento de venda pelo
`fechar_venda_v2_cn`, o login é simulado sem trocar o papel do banco. As baixas, cancelamentos,
saldo anterior e permissões são testados como `authenticated`, igual ao Supabase.

## Não testado aqui

- A tela no navegador contra um Supabase (não há projeto de teste com a migração); as contas da
  tela foram testadas isoladas em Node e a sintaxe do `app.js` foi checada.
- Corrida entre duas BAIXAS simultâneas no mesmo cliente (a corrida cancelamento x baixa foi testada na rodada 2;
  baixa x baixa usa a mesma trava do cliente e a chave de idempotência).

## Pontos que mudaram ou ficaram de fora em relação ao briefing v3

1. **Sobra de avulso antigo não vira crédito na migração.** Se um avulso antigo passar da dívida
   aberta, a sobra aparece no dry-run (seção 4) para decisão manual. Na base atual não há sobra.
2. **Avulso sem empresa:** se o cliente tiver notas abertas em uma só empresa, ela é usada;
   com notas em mais de uma (ou nenhuma), a RPC pede a empresa. A tela já manda a empresa escolhida.
3. **"Pagamento posterior" no cancelamento** = `criado_em >= fechada_em` da venda (em
   `pagamento_alocacoes` ou `pagamentos_clientes.venda_id`). Pagamentos antigos migrados ganham
   alocação com a data da migração, então notas que já tinham baixa ficam bloqueadas (ex.: PED-5001).
4. **`resumo_receber_cn` passa a somar o restante** (`total - valor_pago`). A tela de A receber
   agora soma o restante localmente para poder filtrar por empresa.
5. **Fechamento de venda a prazo recalcula o saldo antes de checar o limite.** Efeito: notas que
   venceram e ainda estavam "Em aberto" passam a contar como vencidas na hora da venda.
6. **Correção de segurança na v2:** usuário sem papel (papel nulo) agora é recusado explicitamente.
7. **Rollback mantém os saldos recalculados dos clientes** (os corretos pelo restante). Há um bloco
   comentado no `02` para voltar status e saldos ao retrato de backup, se for preciso.
8. **`CACHE_NAME` = `cn-painel-v19`**, porque a branch da CN-2 (`codex/pdv-mobile-layout`) já usa
   `v18`. Assim, qualquer ordem de merge força o navegador a baixar a versão nova.
9. **Card "Saúde financeira"** do Financeiro continua consolidado (todas as empresas), agora pelo
   restante; só a lista de A receber segue o filtro de empresa do topo.
10. Fora, como o briefing pede: uso do crédito no PDV, `fechamento_caixa_cn`, Visão Geral,
    idempotência do fechamento de venda e texto de cobrança do WhatsApp (ainda cita o total da nota).

## Achados fora do escopo (não alterados)

- `vendas` tem política `vendas_cn_baixa` (UPDATE para gerente/dono) e `pagamentos_clientes` tem
  política `gestao_cn` para todas as operações: dá para gravar direto pela API sem passar pela RPC.
  A trava `CHECK (valor_pago BETWEEN 0 AND total)` limita o estrago, mas vale revisar.
- No seed, `cn_privado.concluir_v2` não tem `EXECUTE` para `authenticated`; conferir no banco real
  se é só efeito da sanitização.

## Rodada 2 (pedido de revisão de 18/12/2026, decisões 1B e 2A)

### O que mudou

1. **Ordem de travas (deadlock).** `cancelar_venda_cn` agora lê o `cliente_ref_id` sem trava, trava
   o **cliente** (`FOR UPDATE`) e só depois trava a **venda**, conferindo de novo o status. Se o
   cliente da venda mudar no meio, recusa com "A venda mudou enquanto você cancelava". A devolução
   de estoque segue a ordem de código (igual ao `concluir_v2`).
   Conferido: `lancar_saldo_receber_cn`, `registrar_pagamento_cliente_v2_cn` e `concluir_v2` já
   travam o cliente antes de mexer em vendas/produtos; não precisaram mudar.
2. **Decisão 1B (vencido não bloqueia sem saída).** `concluir_v2` continua recalculando o saldo
   antes do limite, mas agora junta **motivos específicos** e devolve na mensagem:
   - "cliente com R$ X vencido em N nota(s)"; "limite de crédito estourado (disponível R$ X, venda R$ Y)";
   - "<produto> abaixo do preço mínimo"; "desconto de X% acima do permitido (Y%)"; "cliente bloqueado no cadastro".
   - Vendedor: "Venda precisa de liberação: … Chame o gerente para liberar."
   - Gerente/dono sem aprovar: "Venda precisa de aprovação: … Toque em "Aprovar esta venda"…".
   - Gerente/dono com aprovação: fecha, grava `abaixo_minimo_autorizado_por` e a auditoria
     `liberacao_venda` com `motivos`, `aprovado_por` e `papel_aprovador`.
3. **PDV:** aviso em destaque antes de finalizar ("Cliente com R$ X vencido em N nota(s)"), lista dos
   motivos, botão "Aprovar esta venda" para gerente/dono ("Fica registrado quem aprovou") e, para
   vendedor, "Chame o gerente para liberar" (ou guardar rascunho).
4. **Decisão 2A:** políticas `vendas_cn_baixa` / `gestao_cn` **não** foram mexidas (tarefa separada).

### Testes novos

- **C7 (14 verificações)** em `04_testes_6_cenarios.sql`: vendedor bloqueado com a mensagem certa
  (R$ 750,50 vencido em 2 notas) e nada gravado; dono sem aprovação recebe o pedido de aprovação;
  dono com aprovação fecha e o aprovador fica gravado na venda e na auditoria; mensagens específicas
  de preço mínimo, desconto e limite (esta sem citar vencido).
- **`scripts/testar-cn1-concorrencia.sh`** (etapa 7/7 da bateria): duas sessões reais, ordem forçada
  por uma 3ª sessão que segura o cliente. Cenários D1 (baixa FIFO → cancela), D2 (baixa na nota →
  cancela), D3 (cancela → baixa na nota), D4 (cancela → baixa FIFO) e D5 (8 corridas livres).
  Invariantes: nenhuma nota Cancelado com `valor_pago > 0`; pagamentos = alocações + crédito;
  `valor_usado` = restante; `valor_pago` = alocações.
- **Contraprova:** o mesmo script com a migração da rodada 1 (`365a064`) dá "deadlock detected" em
  D1/D2 e em 7 de 8 corridas do D5. Ou seja, o teste pega o problema e a correção resolve.

### Resultado da rodada 2

| Etapa | Resultado |
|---|---|
| `scripts/testar-cn1.sh` (7 etapas) | OK: dry-run, migração, C1–C7 **65 verificações, 0 falhas**, rollback idêntico, reaplicação |
| Concorrência (etapa 7) | OK: **63 verificações, 0 falhas**, 0 deadlocks |
| Contraprova com a migração antiga | deadlock em D1, D2 e 7/8 do D5 (esperado) |
| `node scripts/testar-cn1-tela.js app.js` | OK: 17 verificações |
| `node --check app.js` / `sw.js` | OK |
