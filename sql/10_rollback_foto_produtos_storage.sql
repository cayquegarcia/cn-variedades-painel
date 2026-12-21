-- ============================================================================
-- Foto do produto pelo celular · ROLLBACK (reversão segura)
-- ----------------------------------------------------------------------------
-- Desfaz sql/09_foto_produtos_storage.sql:
--   * remove as 3 regras (enviar, trocar e apagar) do balde produtos-fotos.
--     Depois disso ninguém envia foto nova pelo app (o botão "Tirar foto" mostra o
--     aviso amigável; o cadastro segue possível sem foto ou com o endereço colado).
--   * tenta remover o balde produtos-fotos SOMENTE se ele estiver vazio.
--     Se já tiver fotos, o balde e as fotos FICAM como estão (nenhuma foto é apagada
--     por este arquivo) e aparece um aviso. As fotos já salvas em public.produtos.foto_url
--     continuam abrindo normalmente, porque o balde segue público.
--     Se o Supabase não deixar apagar o balde por SQL, o aviso diz para apagar
--     pelo painel (Storage), se for mesmo necessário.
--
-- Antes de rodar: publique o app anterior (sem o botão "Tirar foto"), embora o app
-- novo funcione mesmo sem o balde (só mostra o aviso).
--
-- NÃO RODAR EM PRODUÇÃO SEM O ACEITE EXPLÍCITO DO CAYQUE.
-- Este arquivo nunca foi aplicado em nenhum banco.
-- Pode rodar mais de uma vez sem problema.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS produtos_fotos_gestao_inserir ON storage.objects;
DROP POLICY IF EXISTS produtos_fotos_gestao_atualizar ON storage.objects;
DROP POLICY IF EXISTS produtos_fotos_gestao_apagar ON storage.objects;

DO $$
DECLARE
  qtd bigint;
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE NOTICE 'storage.buckets não encontrada. Só as regras foram removidas.';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'produtos-fotos') THEN
    RAISE NOTICE 'Balde produtos-fotos não existe. Nada a remover.';
    RETURN;
  END IF;
  SELECT count(*) INTO qtd FROM storage.objects WHERE bucket_id = 'produtos-fotos';
  IF qtd > 0 THEN
    RAISE NOTICE 'Balde produtos-fotos tem % foto(s): foi MANTIDO (nenhuma foto apagada). Só as regras de escrita foram removidas.', qtd;
    RETURN;
  END IF;
  BEGIN
    DELETE FROM storage.buckets WHERE id = 'produtos-fotos';
    RAISE NOTICE 'Balde produtos-fotos (vazio) removido.';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'O Supabase não permitiu apagar o balde por SQL (%). Se quiser, apague pelo painel em Storage. As regras já foram removidas.', SQLERRM;
  END;
END
$$;

COMMIT;
