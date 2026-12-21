-- ============================================================================
-- Contas vencidas no Início · ROLLBACK (reversão segura)
-- ----------------------------------------------------------------------------
-- Desfaz sql/11_adiar_vencimento.sql em UMA transação:
--   * remove a função public.adiar_vencimento_cn(uuid, date, text).
--     Sem ela, o botão "Adiar" do app mostra "O adiamento de vencimento ainda não
--     foi ativado no sistema. Avise o suporte." e não altera nada.
--
-- O que NÃO é desfeito de propósito:
--   * Os vencimentos já adiados continuam com a nova data (nenhuma nota é revertida).
--     Para voltar uma nota específica, use a auditoria abaixo e ajuste caso a caso.
--   * As linhas de public.auditoria com acao = 'adiamento_vencimento' continuam lá,
--     como histórico de quem adiou, quando, de qual data para qual, e o motivo.
--     Este script NÃO apaga nenhuma linha de auditoria (só informa quantas existem).
--
-- Pode ser rodado de novo sem erro: se a função já não existe, só avisa e segue.
--
-- Para consultar os adiamentos feitos:
--   select usuario_email, registro_id, detalhes
--   from public.auditoria where acao = 'adiamento_vencimento' order by id desc;
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Este arquivo foi testado só em Postgres local descartável com base fictícia; nunca aplicado no Supabase real.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  n bigint := 0;
BEGIN
  IF to_regclass('public.auditoria') IS NOT NULL THEN
    EXECUTE $q$select count(*) from public.auditoria where acao = 'adiamento_vencimento'$q$ INTO n;
  END IF;
  IF to_regprocedure('public.adiar_vencimento_cn(uuid,date,text)') IS NULL THEN
    RAISE NOTICE 'public.adiar_vencimento_cn não existe. Nada a desfazer.';
  END IF;
  RAISE NOTICE 'Linhas de auditoria de adiamento preservadas: %', n;
END
$$;

DROP FUNCTION IF EXISTS public.adiar_vencimento_cn(uuid, date, text);

COMMIT;
