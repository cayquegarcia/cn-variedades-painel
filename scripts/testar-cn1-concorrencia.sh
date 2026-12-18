#!/usr/bin/env bash
# ============================================================================
# CN-1 · teste de CONCORRÊNCIA: cancelar_venda_cn x registrar_pagamento_cliente_v2_cn
# na mesma nota/cliente, em duas sessões de verdade. Somente BASE FICTÍCIA.
# Uso:
#   scripts/testar-cn1-concorrencia.sh <seed.sql> [migracao.sql]
# A ordem é FORÇADA (sem depender de sorte): uma 3ª sessão segura o cliente,
# a baixa entra na fila, o cancelamento entra depois. Com a ordem de travas
# antiga (nota -> cliente) isso dá "deadlock detected"; com a nova, não.
# Prova também: dinheiro não some nem duplica, e nunca fica nota Cancelado
# com valor_pago > 0.
# ============================================================================
set -euo pipefail
SEED="${1:?Informe o seed sintético}"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
MIG="${2:-$DIR/sql/01_migracao_contas_a_prazo.sql}"
DB=cn1_teste_conc
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")
case "${PGHOST:-}" in *supabase*|*amazonaws*) echo "PGHOST remoto ($PGHOST). Abortado."; exit 1;; esac
TMP="$(mktemp -d)"; trap 'dropdb --if-exists "$DB" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
"${PSQL[@]}" -f "$SEED" >/dev/null 2>&1
"${PSQL[@]}" -f "$MIG" >/dev/null
"${PSQL[@]}" -tAc "SELECT 1 FROM public.usuarios_painel WHERE email LIKE '%@exemplo.invalid' LIMIT 1" | grep -q 1 || { echo "Base não é a fictícia"; exit 1; }

DONO=00000000-0000-4000-8000-000000000001
CN=11111111-1111-4111-8111-111111111111
LOGIN="SET request.jwt.claim.sub = '$DONO'; SET role authenticated;"
FALHAS=0; OKS=0
ok(){ if [ "$1" = "1" ]; then OKS=$((OKS+1)); echo "OK: $2"; else FALHAS=$((FALHAS+1)); echo "FALHOU: $2"; fi; }

# cria cliente + 2 notas a prazo (N1 mais antiga, N2) e devolve "cli n1 n2"
fixture(){
  "${PSQL[@]}" -tA <<SQL
WITH c AS (INSERT INTO public.clientes (nome, limite_credito, exemplo) VALUES ('Conc $1', 100000, true) RETURNING id, nome),
n1 AS (INSERT INTO public.vendas (cliente_ref_id, cliente_nome, empresa_id, status, subtotal, total, forma_pagamento, prazo_dias, data_vencimento, fechada_em, criado_em)
       SELECT id, nome, '$CN', 'Em aberto', 800, 800, 'A prazo', 30, current_date + 5, now() - interval '3 days', now() - interval '3 days' FROM c RETURNING id),
n2 AS (INSERT INTO public.vendas (cliente_ref_id, cliente_nome, empresa_id, status, subtotal, total, forma_pagamento, prazo_dias, data_vencimento, fechada_em, criado_em)
       SELECT id, nome, '$CN', 'Em aberto', 500, 500, 'A prazo', 30, current_date + 20, now() - interval '2 days', now() - interval '2 days' FROM c RETURNING id)
SELECT (SELECT id FROM c) || ' ' || (SELECT id FROM n1) || ' ' || (SELECT id FROM n2);
SQL
}

# roda: segura cliente (sessão C) -> 1º comando entra na fila -> 2º entra na fila -> solta
corrida(){ # $1 cli  $2 sql_primeiro  $3 sql_segundo  $4 prefixo
  psql -X -q -d "$DB" -c "BEGIN; SELECT 1 FROM public.clientes WHERE id='$1' FOR UPDATE; SELECT pg_sleep(1.5); COMMIT;" >/dev/null 2>&1 &
  local pc=$!; sleep 0.4
  psql -X -q -d "$DB" -c "$LOGIN $2" >"$TMP/$4.1.out" 2>&1 & local p1=$!; sleep 0.4
  psql -X -q -d "$DB" -c "$LOGIN $3" >"$TMP/$4.2.out" 2>&1 & local p2=$!
  wait $pc $p1 $p2 || true
}

invariantes(){ # $1 cli  $2 rotulo
  local q
  q=$("${PSQL[@]}" -tA <<SQL
SELECT
  (SELECT count(*) FROM public.vendas WHERE cliente_ref_id='$1' AND status='Cancelado' AND valor_pago > 0) = 0,
  round(COALESCE((SELECT sum(valor) FROM public.pagamentos_clientes WHERE cliente_ref_id='$1'),0),2) =
  round(COALESCE((SELECT sum(a.valor_aplicado) FROM public.pagamento_alocacoes a JOIN public.pagamentos_clientes p ON p.id=a.pagamento_id WHERE p.cliente_ref_id='$1'),0)
      + COALESCE((SELECT sum(valor) FROM public.credito_cliente_movimentos WHERE cliente_ref_id='$1' AND tipo='credito_excedente'),0),2),
  (SELECT valor_usado FROM public.clientes WHERE id='$1') = COALESCE((SELECT sum(total-valor_pago) FROM public.vendas WHERE cliente_ref_id='$1' AND status IN ('Em aberto','Vencido')),0),
  NOT EXISTS (SELECT 1 FROM public.vendas v WHERE v.cliente_ref_id='$1' AND v.status IN ('Em aberto','Vencido','Pago') AND v.forma_pagamento='A prazo'
              AND v.valor_pago <> COALESCE((SELECT sum(valor_aplicado) FROM public.pagamento_alocacoes WHERE venda_id=v.id),0))
SQL
)
  IFS='|' read -r a b c d <<<"$q"
  ok $([ "$a" = t ] && echo 1 || echo 0) "$2: nenhuma nota Cancelado com valor_pago > 0"
  ok $([ "$b" = t ] && echo 1 || echo 0) "$2: dinheiro conferido (pago = aplicado em notas + crédito)"
  ok $([ "$c" = t ] && echo 1 || echo 0) "$2: valor_usado do cliente = restante das notas abertas"
  ok $([ "$d" = t ] && echo 1 || echo 0) "$2: valor_pago de cada nota = soma das alocações"
}
sem_deadlock(){ ! grep -qi deadlock "$TMP/$1".*.out; }

PAG="SELECT public.registrar_pagamento_cliente_v2_cn(%s, %s, 'conc', 1000, 'Pix', 'Banco teste', NULL, '$CN'::uuid, gen_random_uuid());"
CAN="SELECT public.cancelar_venda_cn('%s'::uuid, 'teste concorrência');"

echo "D1 baixa FIFO na fila primeiro, cancelamento da nota mais antiga logo depois (padrão do deadlock)"
read -r CLI N1 N2 <<<"$(fixture D1)"
corrida "$CLI" "$(printf "$PAG" "'$CLI'::uuid" "NULL")" "$(printf "$CAN" "$N1")" d1
ok $(sem_deadlock d1 && echo 1 || echo 0) "D1 sem deadlock"
ok $(grep -q "ERROR" "$TMP/d1.1.out" && echo 0 || echo 1) "D1 a baixa passou"
ok $(grep -q "pagamento registrado depois" "$TMP/d1.2.out" && echo 1 || echo 0) "D1 o cancelamento foi recusado com mensagem clara (a nota já recebeu)"
invariantes "$CLI" D1

echo "D2 baixa na nota escolhida primeiro, cancelamento da mesma nota depois"
read -r CLI N1 N2 <<<"$(fixture D2)"
corrida "$CLI" "$(printf "$PAG" "'$CLI'::uuid" "'$N1'::uuid")" "$(printf "$CAN" "$N1")" d2
ok $(sem_deadlock d2 && echo 1 || echo 0) "D2 sem deadlock"
ok $(grep -q "ERROR" "$TMP/d2.1.out" && echo 0 || echo 1) "D2 a baixa passou"
ok $(grep -q "pagamento registrado depois" "$TMP/d2.2.out" && echo 1 || echo 0) "D2 o cancelamento foi recusado com mensagem clara"
invariantes "$CLI" D2

echo "D3 cancelamento primeiro, baixa na mesma nota depois"
read -r CLI N1 N2 <<<"$(fixture D3)"
corrida "$CLI" "$(printf "$CAN" "$N1")" "$(printf "$PAG" "'$CLI'::uuid" "'$N1'::uuid")" d3
ok $(sem_deadlock d3 && echo 1 || echo 0) "D3 sem deadlock"
ok $(grep -q "ERROR" "$TMP/d3.1.out" && echo 0 || echo 1) "D3 o cancelamento passou"
ok $(grep -q "acabou de ser quitada ou alterada" "$TMP/d3.2.out" && echo 1 || echo 0) "D3 a baixa foi recusada com mensagem clara (nota cancelada)"
ok $([ "$("${PSQL[@]}" -tAc "SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_ref_id='$CLI'")" = 0 ] && echo 1 || echo 0) "D3 nenhum pagamento ficou gravado pela metade"
invariantes "$CLI" D3

echo "D4 cancelamento primeiro, baixa FIFO depois (vai para a nota que sobrou)"
read -r CLI N1 N2 <<<"$(fixture D4)"
corrida "$CLI" "$(printf "$CAN" "$N1")" "$(printf "$PAG" "'$CLI'::uuid" "NULL")" d4
ok $(sem_deadlock d4 && echo 1 || echo 0) "D4 sem deadlock"
ok $(! grep -q "ERROR" "$TMP"/d4.*.out && echo 1 || echo 0) "D4 as duas operações passaram"
ok $([ "$("${PSQL[@]}" -tAc "SELECT status||':'||valor_pago FROM public.vendas WHERE id='$N1'")" = "Cancelado:0.00" ] && echo 1 || echo 0) "D4 nota cancelada ficou com valor_pago 0"
ok $([ "$("${PSQL[@]}" -tAc "SELECT status||':'||valor_pago FROM public.vendas WHERE id='$N2'")" = "Pago:500.00" ] && echo 1 || echo 0) "D4 a baixa quitou a outra nota (500) e 500 virou crédito"
invariantes "$CLI" D4

echo "D5 corrida livre (sem ordem forçada), 8 rodadas"
DL=0
for i in 1 2 3 4 5 6 7 8; do
  read -r CLI N1 N2 <<<"$(fixture D5-$i)"
  psql -X -q -d "$DB" -c "$LOGIN $(printf "$CAN" "$N1")" >"$TMP/d5$i.1.out" 2>&1 &
  psql -X -q -d "$DB" -c "$LOGIN $(printf "$PAG" "'$CLI'::uuid" "NULL")" >"$TMP/d5$i.2.out" 2>&1 &
  wait
  sem_deadlock "d5$i" || DL=$((DL+1))
  invariantes "$CLI" "D5.$i" >"$TMP/d5$i.inv"; grep -q FALHOU "$TMP/d5$i.inv" && { cat "$TMP/d5$i.inv"; FALHAS=$((FALHAS+1)); }
done
ok $([ $DL = 0 ] && echo 1 || echo 0) "D5 nenhuma das 8 rodadas deu deadlock ($DL com deadlock)"

echo "Mensagens de erro devolvidas às sessões (esperadas):"
{ for f in "$TMP"/*.out; do grep -h "ERROR" "$f" | sed "s|^|   [$(basename "$f")] |" || true; done; } | sort -u | head -20
echo "CONCORRÊNCIA: $OKS OK, $FALHAS falha(s)"
[ $FALHAS = 0 ]
