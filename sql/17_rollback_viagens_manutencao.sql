-- ============================================================================
-- Rotas: viagens e manutenção · ROLLBACK
-- ----------------------------------------------------------------------------
-- Desfaz sql/16_viagens_manutencao.sql em UMA transação.
--
-- ATENÇÃO: apaga as fichas de viagem, as despesas, o histórico e as manutenções.
-- Por isso, se houver algum registro, o script PARA sem apagar nada. Para apagar
-- mesmo assim (depois de guardar uma cópia), rode antes, na mesma sessão:
--   set cn.apagar_viagens = 'sim';
--
-- As rotas não são alteradas. Sem estas tabelas o app volta a avisar que o controle
-- de viagens não foi ativado. Pode rodar de novo sem erro.
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Testado só em Postgres local com base fictícia; nunca aplicado no Supabase real.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  n bigint;
  total bigint := 0;
BEGIN
  FOREACH t IN ARRAY ARRAY['viagens_cn', 'viagem_despesas_cn', 'manutencoes_cn'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('select count(*) from public.%I', t) INTO n;
      RAISE NOTICE 'public.%: % registro(s)', t, n;
      total := total + n;
    END IF;
  END LOOP;
  IF total > 0 AND coalesce(current_setting('cn.apagar_viagens', true), '') <> 'sim' THEN
    RAISE EXCEPTION 'Há % registro(s) de viagem/manutenção. Nada foi apagado (veja o cabeçalho deste arquivo).', total;
  END IF;
END
$$;

DROP FUNCTION IF EXISTS public.encerrar_viagem_cn(uuid, date, integer, jsonb);
DROP TABLE IF EXISTS public.viagem_despesas_cn;
DROP TABLE IF EXISTS public.viagens_cn;
DROP TABLE IF EXISTS public.manutencoes_cn;

COMMIT;
