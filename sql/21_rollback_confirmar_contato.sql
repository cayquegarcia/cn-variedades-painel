-- Desfaz sql/20. Publique antes o app anterior. Os contatos já confirmados continuam no cadastro;
-- só se perde a marca de quem confirmou e quando (o histórico fica em public.auditoria).
BEGIN;
DROP FUNCTION public.confirmar_contato_cliente_cn(uuid, text, text, text);
ALTER TABLE public.clientes DROP COLUMN contato_confirmado_em;
ALTER TABLE public.clientes DROP COLUMN contato_confirmado_por;
COMMIT;
