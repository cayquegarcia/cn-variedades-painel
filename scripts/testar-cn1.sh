#!/usr/bin/env bash
# ============================================================================
# CN-1 · Contas a Prazo · roda toda a bateria na BASE FICTÍCIA
# Uso:
#   scripts/testar-cn1.sh caminho/para/cn1-schema-sanitizado-e-seed-sintetico.sql
# Requer psql/createdb/pg_dump apontando para um PostgreSQL LOCAL de teste
# (variáveis PGHOST/PGPORT/PGUSER). Nunca aponte para o Supabase real.
# A etapa 7 chama scripts/testar-cn1-concorrencia.sh (falha = bateria falha).
# ============================================================================
set -euo pipefail

SEED="${1:?Informe o caminho do seed sintético}"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
SQL="$DIR/sql"
BASE=cn1_teste_base
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

case "${PGHOST:-}" in
  *supabase*|*amazonaws*) echo "PGHOST parece remoto ($PGHOST). Abortado."; exit 1;;
esac

limpa() { for d in "$BASE" cn1_teste_mig cn1_teste_rb; do dropdb --if-exists "$d" >/dev/null 2>&1 || true; done; }
trap limpa EXIT
limpa

echo "1/7 Criando base fictícia a partir do seed..."
createdb "$BASE"
"${PSQL[@]}" -d "$BASE" -f "$SEED" >/dev/null 2>&1

echo "2/7 Dry-run somente leitura (antes x depois)..."
"${PSQL[@]}" -d "$BASE" -f "$SQL/03_dry_run_somente_leitura.sql"

echo "3/7 Aplicando migração numa cópia..."
createdb -T "$BASE" cn1_teste_mig
"${PSQL[@]}" -d cn1_teste_mig -f "$SQL/01_migracao_contas_a_prazo.sql" >/dev/null
"${PSQL[@]}" -d cn1_teste_mig -c "SELECT numero_pedido, status, total, valor_pago FROM public.vendas WHERE status <> 'Orcamento' ORDER BY 1"

echo "4/7 Testes dos 6 cenários..."
"${PSQL[@]}" -d cn1_teste_mig -f "$SQL/04_testes_6_cenarios.sql" 2>&1 | grep -E "OK:|FALHOU|ERROR|PASSARAM"

echo "5/7 Rollback: migra, desfaz e compara estrutura com a base original..."
createdb -T "$BASE" cn1_teste_rb
"${PSQL[@]}" -d cn1_teste_rb -f "$SQL/01_migracao_contas_a_prazo.sql" >/dev/null
"${PSQL[@]}" -d cn1_teste_rb -f "$SQL/02_rollback_contas_a_prazo.sql" >/dev/null
dump() { pg_dump -s -d "$1" -n public -n cn_privado --exclude-table='cn_privado.bkp_*' | grep -v '^\\\(un\)\?restrict'; }
if diff <(dump "$BASE") <(dump cn1_teste_rb) >/tmp/cn1_rollback.diff; then
  echo "OK: estrutura após rollback idêntica à original"
else
  echo "FALHOU: estrutura difere após rollback (ver /tmp/cn1_rollback.diff)"; exit 1
fi

echo "6/7 Reaplicando a migração depois do rollback..."
"${PSQL[@]}" -d cn1_teste_rb -f "$SQL/01_migracao_contas_a_prazo.sql" >/dev/null
echo "OK: migração reaplicada"

echo "7/7 Concorrência real: cancelamento x baixa em duas sessões (sem deadlock, sem dinheiro sumindo)..."
"$DIR/scripts/testar-cn1-concorrencia.sh" "$SEED" "$SQL/01_migracao_contas_a_prazo.sql" | tail -n 1
echo "BATERIA CN-1 CONCLUÍDA SEM FALHAS"
