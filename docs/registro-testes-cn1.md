# CN-1 · Contas a Prazo · Registro de testes

Execução em 18/12/2026, **somente na base fictícia** (`cn1-schema-sanitizado-e-seed-sintetico.sql`)
num PostgreSQL 16 local e descartável. Nada foi aplicado no Supabase real.

## Como rodar

```bash
# 1) Banco: dry-run, migração, 6 cenários, rollback e reaplicação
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
- Corrida real entre duas baixas simultâneas (o código usa trava por chave e `FOR UPDATE` no cliente).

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
