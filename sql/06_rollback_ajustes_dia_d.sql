-- ============================================================================
-- Ajustes do Dia D · ROLLBACK (reversão segura)
-- ----------------------------------------------------------------------------
-- Desfaz sql/05_ajustes_dia_d.sql em UMA transação:
--   * restaura cn_privado.concluir_v2 como estava (a partir de cn_privado.bkp_20261220_funcoes),
--     ou seja, o limite de crédito volta a travar a venda a prazo;
--   * remove a chave cn_privado.trava_limite_credito_ativa();
--   * remove as funções e a tabela do convite da equipe.
--
-- O que NÃO é desfeito de propósito:
--   * Pessoas que já pediram acesso pelo convite continuam em usuarios_painel
--     (pendentes ou aprovadas). O dono decide caso a caso na tela Equipe.
--   * Vendas a prazo fechadas acima do limite enquanto a trava estava desligada.
--
-- Antes de rodar: tire do ar a Edge Function solicitar-acesso-cn (ela passa a
-- responder erro sem a função de validação) e publique o app anterior.
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Este arquivo foi testado só em Postgres local com base fictícia pelo revisor; nunca aplicado no Supabase real.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('cn_privado.bkp_20261220_funcoes') IS NULL THEN
    RAISE EXCEPTION 'Backup cn_privado.bkp_20261220_funcoes não encontrado. Rollback abortado.';
  END IF;
  IF (SELECT count(*) FROM cn_privado.bkp_20261220_funcoes) <> 1 THEN
    RAISE EXCEPTION 'Backup de funções incompleto. Rollback abortado.';
  END IF;
END
$$;

-- 1. concluir_v2 volta à definição original (CREATE OR REPLACE mantém dono e permissões)
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT assinatura, definicao FROM cn_privado.bkp_20261220_funcoes LOOP
    EXECUTE f.definicao;
  END LOOP;
END
$$;

-- 2. Chave do limite (só depois de restaurar a função que a usava)
DROP FUNCTION IF EXISTS cn_privado.trava_limite_credito_ativa();

-- 3. Convite da equipe
DROP FUNCTION IF EXISTS public.validar_convite_equipe_cn(text);
DROP FUNCTION IF EXISTS public.cancelar_convite_equipe_cn();
DROP FUNCTION IF EXISTS public.convite_equipe_atual_cn();
DROP FUNCTION IF EXISTS public.gerar_convite_equipe_cn();
DROP FUNCTION IF EXISTS cn_privado.cancelar_convite_equipe();
DROP FUNCTION IF EXISTS cn_privado.convite_equipe_atual();
DROP FUNCTION IF EXISTS cn_privado.gerar_convite_equipe();
DROP TABLE IF EXISTS cn_privado.convites_equipe;

-- 4. Backup: renomeado (não apagado) para permitir nova migração no futuro.
--    Se já houver um backup revertido de um ciclo anterior (aplicar -> reverter -> aplicar -> reverter),
--    ele sai para dar lugar a este, que é o mais recente.
DROP TABLE IF EXISTS cn_privado.bkp_20261220_funcoes_revertido;
ALTER TABLE cn_privado.bkp_20261220_funcoes RENAME TO bkp_20261220_funcoes_revertido;

COMMIT;
