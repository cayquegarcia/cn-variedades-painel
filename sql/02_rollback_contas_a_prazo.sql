-- ============================================================================
-- CN-1 · Contas a Prazo · ROLLBACK (reversão segura)
-- ----------------------------------------------------------------------------
-- Desfaz sql/01_migracao_contas_a_prazo.sql em UMA transação:
--   * restaura as 6 funções originais a partir de cn_privado.bkp_20261217_funcoes
--     (inclusive a RPC v1 e a assinatura antiga da v2, com as permissões);
--   * remove pagamento_alocacoes, creditos_clientes, credito_cliente_movimentos,
--     a chave de idempotência, o gatilho e a coluna vendas.valor_pago;
--   * devolve pagamentos_clientes.empresa_id ao valor de antes da migração.
--
-- O que NÃO é desfeito de propósito:
--   * clientes.valor_usado / valor_vencido continuam com o valor recalculado
--     (é o valor realmente devido; o sistema antigo usa o mesmo significado).
--     Para voltar ao retrato exato de antes, rode o bloco OPCIONAL no final.
--   * Pagamentos registrados depois da migração continuam em pagamentos_clientes
--     (dinheiro recebido nunca é apagado).
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('cn_privado.bkp_20261217_funcoes') IS NULL THEN
    RAISE EXCEPTION 'Backup cn_privado.bkp_20261217_funcoes não encontrado. Rollback abortado.';
  END IF;
  IF (SELECT count(*) FROM cn_privado.bkp_20261217_funcoes) < 5 THEN
    RAISE EXCEPTION 'Backup de funções incompleto. Rollback abortado.';
  END IF;
END
$$;

-- 1. Funções: remove a v2 nova (9 parâmetros) e restaura as originais
DROP FUNCTION IF EXISTS public.registrar_pagamento_cliente_v2_cn(uuid, uuid, text, numeric, text, text, jsonb, uuid, uuid);

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT assinatura, definicao FROM cn_privado.bkp_20261217_funcoes LOOP
    EXECUTE f.definicao;  -- CREATE OR REPLACE FUNCTION ... (definição original)
  END LOOP;
END
$$;

-- Permissões das funções que foram removidas/recriadas (espelho do tino-painel)
DO $$ BEGIN
  IF to_regprocedure('public.registrar_pagamento_cliente_cn(uuid,uuid,text,numeric,text,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.registrar_pagamento_cliente_cn(uuid, uuid, text, numeric, text, text) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE 'REVOKE ALL ON FUNCTION public.registrar_pagamento_cliente_cn(uuid, uuid, text, numeric, text, text) FROM anon';
      EXECUTE 'GRANT EXECUTE ON FUNCTION public.registrar_pagamento_cliente_cn(uuid, uuid, text, numeric, text, text) TO authenticated, service_role';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.registrar_pagamento_cliente_v2_cn(uuid, uuid, text, numeric, text, text, jsonb, uuid) TO anon, authenticated, service_role';
  END IF;
END $$;

DROP FUNCTION IF EXISTS cn_privado.aplicar_pagamento_notas(uuid, uuid, uuid, uuid, numeric);
DROP FUNCTION IF EXISTS cn_privado.recalcular_saldo_cliente(uuid);

-- 2. Estrutura nova
DROP TABLE IF EXISTS public.credito_cliente_movimentos;
DROP TABLE IF EXISTS public.creditos_clientes;
DROP TABLE IF EXISTS public.pagamento_alocacoes;

DROP INDEX IF EXISTS public.pagamentos_clientes_idempotency_key_uidx;
ALTER TABLE public.pagamentos_clientes DROP COLUMN IF EXISTS idempotency_key;

DROP TRIGGER IF EXISTS vendas_cn_valor_pago_inicial ON public.vendas;
DROP FUNCTION IF EXISTS cn_privado.vendas_valor_pago_inicial();
ALTER TABLE public.vendas DROP CONSTRAINT IF EXISTS vendas_valor_pago_check;
ALTER TABLE public.vendas DROP COLUMN IF EXISTS valor_pago;

-- 3. Dados: empresa dos pagamentos antigos volta ao que era
UPDATE public.pagamentos_clientes p
  SET empresa_id = b.empresa_id
  FROM cn_privado.bkp_20261217_pagamentos_clientes b
  WHERE b.id = p.id AND p.empresa_id IS DISTINCT FROM b.empresa_id;

-- 4. OPCIONAL (deixe comentado salvo decisão do Cayque):
--    volta status das notas e saldos dos clientes ao retrato EXATO de antes da
--    migração. Atenção: apaga o efeito de vendas/baixas feitas depois dela.
-- UPDATE public.vendas v SET status = b.status
--   FROM cn_privado.bkp_20261217_vendas b WHERE b.id = v.id AND v.status IS DISTINCT FROM b.status;
-- UPDATE public.clientes c SET valor_usado = b.valor_usado, valor_vencido = b.valor_vencido
--   FROM cn_privado.bkp_20261217_clientes b WHERE b.id = c.id;

-- 5. Backups: renomeados (não apagados) para permitir nova migração no futuro
ALTER TABLE cn_privado.bkp_20261217_funcoes             RENAME TO bkp_20261217_funcoes_revertido;
ALTER TABLE cn_privado.bkp_20261217_vendas              RENAME TO bkp_20261217_vendas_revertido;
ALTER TABLE cn_privado.bkp_20261217_clientes            RENAME TO bkp_20261217_clientes_revertido;
ALTER TABLE cn_privado.bkp_20261217_pagamentos_clientes RENAME TO bkp_20261217_pagamentos_clientes_revertido;

COMMIT;
