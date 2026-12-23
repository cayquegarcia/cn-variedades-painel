BEGIN;
DROP TRIGGER IF EXISTS clientes_rota_incluido_em ON public.clientes;
DROP FUNCTION IF EXISTS cn_privado.marcar_rota_incluido_em();
ALTER TABLE public.clientes DROP COLUMN IF EXISTS rota_incluido_em;
COMMIT;
