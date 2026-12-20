-- ============================================================================
-- Primeiro limite de crédito · ROLLBACK (reversão segura)
-- ----------------------------------------------------------------------------
-- Desfaz sql/07_primeiro_limite.sql em UMA transação:
--   * remove a função public.definir_primeiro_limite_cn(uuid, numeric).
--     Sem ela, o vendedor volta a não conseguir cadastrar limite; gerente e dono
--     continuam alterando pela tela de edição do cliente, como sempre.
--
-- O que NÃO é desfeito de propósito:
--   * Os limites já cadastrados continuam nos clientes (nenhum limite é apagado
--     nem zerado).
--   * As linhas de public.auditoria com acao = 'primeiro_limite_credito'
--     continuam lá, como histórico de quem cadastrou, quando e qual valor.
--
-- Antes de rodar: publique o app anterior (sem a pergunta do limite no PDV).
-- Se o app novo continuar no ar, a venda não é afetada: a pergunta aparece, a
-- gravação do limite falha, o app mostra um aviso e a venda segue normalmente.
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Este arquivo foi testado só em Postgres local com base fictícia; nunca aplicado no Supabase real.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.definir_primeiro_limite_cn(uuid,numeric)') IS NULL THEN
    RAISE EXCEPTION 'public.definir_primeiro_limite_cn não encontrada. Rollback abortado (nada a desfazer).';
  END IF;
END
$$;

DROP FUNCTION public.definir_primeiro_limite_cn(uuid, numeric);

COMMIT;
