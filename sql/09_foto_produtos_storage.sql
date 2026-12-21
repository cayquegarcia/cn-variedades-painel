-- ============================================================================
-- Foto do produto pelo celular · MIGRAÇÃO (guarda as fotos dos produtos no Supabase Storage)
-- Branch: ajustes-visuais-celular   ·   Base: main f6bebd7
-- ----------------------------------------------------------------------------
-- NÃO APLICAR EM PRODUÇÃO (tino-painel) SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Este arquivo nunca foi aplicado em nenhum banco (nem no real, nem em cópia de teste).
-- Sem ele o app continua funcionando: o botão "Tirar foto" mostra um aviso amigável
-- e o produto pode ser salvo sem foto (ou com o endereço da foto colado à mão).
--
-- Em português simples, o que este arquivo faz (tudo numa transação: se algo falhar,
-- nada é gravado):
--   1. Cria o "balde" (bucket) de arquivos chamado  produtos-fotos.
--      * Público para LEITURA: qualquer pessoa com o link vê a foto. Isso é necessário
--        porque as fotos aparecem em telas do painel como imagem comum (<img>).
--        Não existe regra de listagem: quem não tem o link exato não consegue
--        listar nem navegar pelas fotos.
--      * Cada arquivo pode ter no máximo 2 MB.
--      * Só aceita imagem JPEG, PNG ou WebP.
--   2. Cria 3 regras (políticas) em storage.objects, valendo só para este balde e só
--      para a pasta 'cn-variedades/' (o app grava em  cn-variedades/<código>-<hora>.jpg):
--        * ENVIAR foto nova  -> só usuário logado com papel gerente ou dono.
--        * TROCAR foto       -> só usuário logado com papel gerente ou dono.
--        * APAGAR foto       -> só usuário logado com papel gerente ou dono.
--      Vendedor e visitante (sem login) não conseguem enviar, trocar nem apagar.
--      Isso acompanha o app: a aba Produtos (onde fica o cadastro/edição) só abre
--      para gerente e dono (isGestao()).
--
-- O que NÃO muda:
--   * Nenhuma tabela, função ou política existente é alterada. A coluna
--     public.produtos.foto_url continua igual (só passa a receber o endereço público
--     da foto enviada).
--   * Fotos antigas (endereços já salvos em foto_url) seguem funcionando.
--
-- Pode rodar de novo sem problema (idempotente): o balde é atualizado com os mesmos
-- valores e as 3 regras são recriadas.
--
-- Reversão: sql/10_rollback_foto_produtos_storage.sql
-- ============================================================================

BEGIN;

-- 0. Travas de segurança ----------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Supabase Storage não encontrado (storage.buckets / storage.objects). Nada foi alterado.';
  END IF;
  IF to_regprocedure('cn_privado.papel()') IS NULL THEN
    RAISE EXCEPTION 'cn_privado.papel() não encontrada. Nada foi alterado.';
  END IF;
  IF to_regprocedure('storage.foldername(text)') IS NULL THEN
    RAISE EXCEPTION 'storage.foldername(text) não encontrada. Nada foi alterado.';
  END IF;
END
$$;

-- 1. Balde público de fotos (2 MB, só imagens) -------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('produtos-fotos', 'produtos-fotos', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 2097152,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Regras de escrita: só gerente e dono, só na pasta do tenant ---------------------
-- (Leitura: o balde é público, então não precisa de regra de SELECT. Sem regra de
--  SELECT ninguém consegue LISTAR os arquivos pela API, só abrir pelo link.)
DROP POLICY IF EXISTS produtos_fotos_gestao_inserir ON storage.objects;
DROP POLICY IF EXISTS produtos_fotos_gestao_atualizar ON storage.objects;
DROP POLICY IF EXISTS produtos_fotos_gestao_apagar ON storage.objects;

CREATE POLICY produtos_fotos_gestao_inserir ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'produtos-fotos'
    AND (storage.foldername(name))[1] = 'cn-variedades'
    AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text]))
  );

CREATE POLICY produtos_fotos_gestao_atualizar ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated
  USING (
    bucket_id = 'produtos-fotos'
    AND (storage.foldername(name))[1] = 'cn-variedades'
    AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text]))
  )
  WITH CHECK (
    bucket_id = 'produtos-fotos'
    AND (storage.foldername(name))[1] = 'cn-variedades'
    AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text]))
  );

CREATE POLICY produtos_fotos_gestao_apagar ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated
  USING (
    bucket_id = 'produtos-fotos'
    AND (storage.foldername(name))[1] = 'cn-variedades'
    AND ((SELECT cn_privado.papel() AS papel) = ANY (ARRAY['gerente'::text, 'dono'::text]))
  );

COMMIT;
