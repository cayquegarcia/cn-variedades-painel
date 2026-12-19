-- ============================================================================
-- CN-1 · Contas a Prazo · DRY-RUN 100% SOMENTE LEITURA
-- ----------------------------------------------------------------------------
-- Rodar ANTES de sql/01_migracao_contas_a_prazo.sql. Não grava nada:
-- a transação é READ ONLY e termina em ROLLBACK.
-- Mostra o "antes × depois" que a migração vai produzir.
-- Cada consulta repete o mesmo bloco WITH (em READ ONLY não dá para criar
-- views temporárias).
-- Projeção: primeiro pagamentos ligados a nota aberta, depois o total dos
-- avulsos em FIFO por cliente + empresa (mesma regra da migração).
-- ============================================================================

BEGIN TRANSACTION READ ONLY;

-- 0. Pré-checagens
SELECT 'pre_checagem' AS secao,
  (SELECT count(*) FROM public.vendas WHERE cliente_id = 'cn-variedades' AND total < 0) AS vendas_total_negativo_bloqueiam_check,
  (SELECT count(*) FROM public.vendas WHERE cliente_id = 'cn-variedades' AND status IN ('Em aberto','Vencido')) AS notas_abertas,
  (SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_id = 'cn-variedades') AS pagamentos_existentes,
  (SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_id = 'cn-variedades' AND venda_id IS NULL) AS pagamentos_avulsos,
  (SELECT count(*) FROM public.pagamentos_clientes WHERE cliente_id = 'cn-variedades' AND empresa_id IS NULL) AS pagamentos_sem_empresa,
  to_regprocedure('public.registrar_pagamento_cliente_cn(uuid,uuid,text,numeric,text,text)') IS NOT NULL AS rpc_v1_existe_sera_removida,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='vendas' AND column_name='valor_pago') AS ja_migrado;

-- 1. Notas em aberto: antes × depois
WITH hoje AS (SELECT (timezone('America/Sao_Paulo', now()))::date AS d),
abertas AS (
  SELECT v.id, v.numero_pedido, v.cliente_ref_id, v.cliente_nome, v.empresa_id, v.status, v.total,
         v.data_vencimento, v.fechada_em,
         row_number() OVER (PARTITION BY v.cliente_ref_id, v.empresa_id
                            ORDER BY v.data_vencimento ASC NULLS LAST, v.fechada_em ASC, v.id ASC) AS ordem_fifo
  FROM public.vendas v
  WHERE v.cliente_id = 'cn-variedades' AND v.status IN ('Em aberto', 'Vencido')
),
ligados_abertos AS (   -- pagamento ligado a nota em aberto (raro no sistema antigo)
  SELECT p.venda_id, sum(p.valor) AS valor
  FROM public.pagamentos_clientes p JOIN abertas a ON a.id = p.venda_id
  WHERE p.cliente_id = 'cn-variedades'
  GROUP BY p.venda_id
),
avulsos AS (           -- avulsos com a empresa que a migração vai atribuir
  SELECT p.id, p.cliente_ref_id, p.valor, p.data_pagamento, p.empresa_id AS empresa_original,
         COALESCE(p.empresa_id, (
           SELECT a.empresa_id FROM abertas a
           WHERE a.cliente_ref_id = p.cliente_ref_id AND a.empresa_id IS NOT NULL
           ORDER BY a.data_vencimento ASC NULLS LAST, a.fechada_em ASC, a.id ASC LIMIT 1)) AS empresa_destino
  FROM public.pagamentos_clientes p
  WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NULL AND p.cliente_ref_id IS NOT NULL AND p.valor > 0
),
pool AS (
  SELECT cliente_ref_id, empresa_destino AS empresa_id, sum(valor) AS valor
  FROM avulsos WHERE empresa_destino IS NOT NULL GROUP BY 1, 2
),
base AS (
  SELECT a.*, LEAST(a.total, COALESCE(l.valor, 0)) AS pago_ligado
  FROM abertas a LEFT JOIN ligados_abertos l ON l.venda_id = a.id
),
acum AS (
  SELECT b.*, COALESCE(sum(b.total - b.pago_ligado) OVER (
           PARTITION BY b.cliente_ref_id, b.empresa_id ORDER BY b.ordem_fifo
           ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS restante_antes_desta
  FROM base b
),
projecao AS (
  SELECT c.*, c.pago_ligado + LEAST(c.total - c.pago_ligado,
           GREATEST(0, COALESCE(pl.valor, 0) - c.restante_antes_desta)) AS valor_pago_projetado
  FROM acum c
  LEFT JOIN pool pl ON pl.cliente_ref_id = c.cliente_ref_id AND pl.empresa_id IS NOT DISTINCT FROM c.empresa_id
)
SELECT 'notas_abertas' AS secao, p.numero_pedido, p.cliente_nome, e.nome_fantasia AS empresa,
       p.status AS status_antes, p.total,
       p.valor_pago_projetado AS valor_pago_depois,
       p.total - p.valor_pago_projetado AS restante_depois,
       CASE WHEN round(p.valor_pago_projetado, 2) >= round(p.total, 2) THEN 'Pago'
            WHEN p.data_vencimento < (SELECT d FROM hoje) THEN 'Vencido'
            ELSE p.status END AS status_depois,
       (p.valor_pago_projetado > 0 AND p.valor_pago_projetado < p.total) AS ficara_parcial,
       p.data_vencimento
FROM projecao p LEFT JOIN public.empresas e ON e.id = p.empresa_id
ORDER BY p.cliente_nome, empresa, p.ordem_fifo;

-- 2. Pagamentos avulsos antigos: destino
WITH hoje AS (SELECT (timezone('America/Sao_Paulo', now()))::date AS d),
abertas AS (
  SELECT v.id, v.numero_pedido, v.cliente_ref_id, v.cliente_nome, v.empresa_id, v.status, v.total,
         v.data_vencimento, v.fechada_em,
         row_number() OVER (PARTITION BY v.cliente_ref_id, v.empresa_id
                            ORDER BY v.data_vencimento ASC NULLS LAST, v.fechada_em ASC, v.id ASC) AS ordem_fifo
  FROM public.vendas v
  WHERE v.cliente_id = 'cn-variedades' AND v.status IN ('Em aberto', 'Vencido')
),
ligados_abertos AS (   -- pagamento ligado a nota em aberto (raro no sistema antigo)
  SELECT p.venda_id, sum(p.valor) AS valor
  FROM public.pagamentos_clientes p JOIN abertas a ON a.id = p.venda_id
  WHERE p.cliente_id = 'cn-variedades'
  GROUP BY p.venda_id
),
avulsos AS (           -- avulsos com a empresa que a migração vai atribuir
  SELECT p.id, p.cliente_ref_id, p.valor, p.data_pagamento, p.empresa_id AS empresa_original,
         COALESCE(p.empresa_id, (
           SELECT a.empresa_id FROM abertas a
           WHERE a.cliente_ref_id = p.cliente_ref_id AND a.empresa_id IS NOT NULL
           ORDER BY a.data_vencimento ASC NULLS LAST, a.fechada_em ASC, a.id ASC LIMIT 1)) AS empresa_destino
  FROM public.pagamentos_clientes p
  WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NULL AND p.cliente_ref_id IS NOT NULL AND p.valor > 0
),
pool AS (
  SELECT cliente_ref_id, empresa_destino AS empresa_id, sum(valor) AS valor
  FROM avulsos WHERE empresa_destino IS NOT NULL GROUP BY 1, 2
),
base AS (
  SELECT a.*, LEAST(a.total, COALESCE(l.valor, 0)) AS pago_ligado
  FROM abertas a LEFT JOIN ligados_abertos l ON l.venda_id = a.id
),
acum AS (
  SELECT b.*, COALESCE(sum(b.total - b.pago_ligado) OVER (
           PARTITION BY b.cliente_ref_id, b.empresa_id ORDER BY b.ordem_fifo
           ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS restante_antes_desta
  FROM base b
),
projecao AS (
  SELECT c.*, c.pago_ligado + LEAST(c.total - c.pago_ligado,
           GREATEST(0, COALESCE(pl.valor, 0) - c.restante_antes_desta)) AS valor_pago_projetado
  FROM acum c
  LEFT JOIN pool pl ON pl.cliente_ref_id = c.cliente_ref_id AND pl.empresa_id IS NOT DISTINCT FROM c.empresa_id
)
SELECT 'pagamentos_avulsos' AS secao, a.id AS pagamento_id, c.nome AS cliente, a.valor, a.data_pagamento,
       eo.nome_fantasia AS empresa_antes, ed.nome_fantasia AS empresa_depois,
       CASE WHEN a.empresa_destino IS NULL THEN 'SEM DESTINO (cliente sem nota aberta com empresa): fica sem alocação'
            ELSE 'Rateado em FIFO nas notas da empresa' END AS destino
FROM avulsos a
LEFT JOIN public.clientes c ON c.id = a.cliente_ref_id
LEFT JOIN public.empresas eo ON eo.id = a.empresa_original
LEFT JOIN public.empresas ed ON ed.id = a.empresa_destino
ORDER BY cliente, a.data_pagamento;

-- 3. Pagamentos ligados a nota: tratamento
SELECT 'pagamentos_ligados' AS secao, v.status AS status_nota,
       CASE WHEN v.id IS NULL THEN 'nota inexistente: sem alocação'
            WHEN v.status = 'Cancelado' THEN 'nota cancelada: sem alocação'
            WHEN v.status = 'Pago' THEN 'nota já quitada: alocação só para auditoria'
            ELSE 'nota aberta: abate a nota, excesso segue FIFO' END AS tratamento,
       count(*) AS qtd, COALESCE(sum(p.valor), 0) AS valor
FROM public.pagamentos_clientes p LEFT JOIN public.vendas v ON v.id = p.venda_id
WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NOT NULL
GROUP BY 2, 3 ORDER BY 2;

-- 4. Sobra de avulso antigo que NÃO vira crédito na migração (decisão manual)
WITH hoje AS (SELECT (timezone('America/Sao_Paulo', now()))::date AS d),
abertas AS (
  SELECT v.id, v.numero_pedido, v.cliente_ref_id, v.cliente_nome, v.empresa_id, v.status, v.total,
         v.data_vencimento, v.fechada_em,
         row_number() OVER (PARTITION BY v.cliente_ref_id, v.empresa_id
                            ORDER BY v.data_vencimento ASC NULLS LAST, v.fechada_em ASC, v.id ASC) AS ordem_fifo
  FROM public.vendas v
  WHERE v.cliente_id = 'cn-variedades' AND v.status IN ('Em aberto', 'Vencido')
),
ligados_abertos AS (   -- pagamento ligado a nota em aberto (raro no sistema antigo)
  SELECT p.venda_id, sum(p.valor) AS valor
  FROM public.pagamentos_clientes p JOIN abertas a ON a.id = p.venda_id
  WHERE p.cliente_id = 'cn-variedades'
  GROUP BY p.venda_id
),
avulsos AS (           -- avulsos com a empresa que a migração vai atribuir
  SELECT p.id, p.cliente_ref_id, p.valor, p.data_pagamento, p.empresa_id AS empresa_original,
         COALESCE(p.empresa_id, (
           SELECT a.empresa_id FROM abertas a
           WHERE a.cliente_ref_id = p.cliente_ref_id AND a.empresa_id IS NOT NULL
           ORDER BY a.data_vencimento ASC NULLS LAST, a.fechada_em ASC, a.id ASC LIMIT 1)) AS empresa_destino
  FROM public.pagamentos_clientes p
  WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NULL AND p.cliente_ref_id IS NOT NULL AND p.valor > 0
),
pool AS (
  SELECT cliente_ref_id, empresa_destino AS empresa_id, sum(valor) AS valor
  FROM avulsos WHERE empresa_destino IS NOT NULL GROUP BY 1, 2
),
base AS (
  SELECT a.*, LEAST(a.total, COALESCE(l.valor, 0)) AS pago_ligado
  FROM abertas a LEFT JOIN ligados_abertos l ON l.venda_id = a.id
),
acum AS (
  SELECT b.*, COALESCE(sum(b.total - b.pago_ligado) OVER (
           PARTITION BY b.cliente_ref_id, b.empresa_id ORDER BY b.ordem_fifo
           ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS restante_antes_desta
  FROM base b
),
projecao AS (
  SELECT c.*, c.pago_ligado + LEAST(c.total - c.pago_ligado,
           GREATEST(0, COALESCE(pl.valor, 0) - c.restante_antes_desta)) AS valor_pago_projetado
  FROM acum c
  LEFT JOIN pool pl ON pl.cliente_ref_id = c.cliente_ref_id AND pl.empresa_id IS NOT DISTINCT FROM c.empresa_id
)
SELECT 'sobra_avulsos_sem_credito' AS secao, c.nome AS cliente, e.nome_fantasia AS empresa,
       pl.valor AS avulsos, COALESCE(x.divida, 0) AS divida_aberta, pl.valor - COALESCE(x.divida, 0) AS sobra
FROM pool pl
LEFT JOIN (SELECT cliente_ref_id, empresa_id, sum(total - pago_ligado) AS divida FROM base GROUP BY 1, 2) x
  ON x.cliente_ref_id = pl.cliente_ref_id AND x.empresa_id IS NOT DISTINCT FROM pl.empresa_id
LEFT JOIN public.clientes c ON c.id = pl.cliente_ref_id
LEFT JOIN public.empresas e ON e.id = pl.empresa_id
WHERE pl.valor > COALESCE(x.divida, 0);

-- 5. Clientes: saldo antes × depois
WITH hoje AS (SELECT (timezone('America/Sao_Paulo', now()))::date AS d),
abertas AS (
  SELECT v.id, v.numero_pedido, v.cliente_ref_id, v.cliente_nome, v.empresa_id, v.status, v.total,
         v.data_vencimento, v.fechada_em,
         row_number() OVER (PARTITION BY v.cliente_ref_id, v.empresa_id
                            ORDER BY v.data_vencimento ASC NULLS LAST, v.fechada_em ASC, v.id ASC) AS ordem_fifo
  FROM public.vendas v
  WHERE v.cliente_id = 'cn-variedades' AND v.status IN ('Em aberto', 'Vencido')
),
ligados_abertos AS (   -- pagamento ligado a nota em aberto (raro no sistema antigo)
  SELECT p.venda_id, sum(p.valor) AS valor
  FROM public.pagamentos_clientes p JOIN abertas a ON a.id = p.venda_id
  WHERE p.cliente_id = 'cn-variedades'
  GROUP BY p.venda_id
),
avulsos AS (           -- avulsos com a empresa que a migração vai atribuir
  SELECT p.id, p.cliente_ref_id, p.valor, p.data_pagamento, p.empresa_id AS empresa_original,
         COALESCE(p.empresa_id, (
           SELECT a.empresa_id FROM abertas a
           WHERE a.cliente_ref_id = p.cliente_ref_id AND a.empresa_id IS NOT NULL
           ORDER BY a.data_vencimento ASC NULLS LAST, a.fechada_em ASC, a.id ASC LIMIT 1)) AS empresa_destino
  FROM public.pagamentos_clientes p
  WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NULL AND p.cliente_ref_id IS NOT NULL AND p.valor > 0
),
pool AS (
  SELECT cliente_ref_id, empresa_destino AS empresa_id, sum(valor) AS valor
  FROM avulsos WHERE empresa_destino IS NOT NULL GROUP BY 1, 2
),
base AS (
  SELECT a.*, LEAST(a.total, COALESCE(l.valor, 0)) AS pago_ligado
  FROM abertas a LEFT JOIN ligados_abertos l ON l.venda_id = a.id
),
acum AS (
  SELECT b.*, COALESCE(sum(b.total - b.pago_ligado) OVER (
           PARTITION BY b.cliente_ref_id, b.empresa_id ORDER BY b.ordem_fifo
           ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS restante_antes_desta
  FROM base b
),
projecao AS (
  SELECT c.*, c.pago_ligado + LEAST(c.total - c.pago_ligado,
           GREATEST(0, COALESCE(pl.valor, 0) - c.restante_antes_desta)) AS valor_pago_projetado
  FROM acum c
  LEFT JOIN pool pl ON pl.cliente_ref_id = c.cliente_ref_id AND pl.empresa_id IS NOT DISTINCT FROM c.empresa_id
)
SELECT 'clientes' AS secao, c.nome AS cliente,
       c.valor_usado AS valor_usado_antes,
       COALESCE(sum(p.total - p.valor_pago_projetado) FILTER (WHERE round(p.valor_pago_projetado,2) < round(p.total,2)), 0) AS valor_usado_depois,
       c.valor_vencido AS valor_vencido_antes,
       COALESCE(sum(p.total - p.valor_pago_projetado) FILTER (
         WHERE round(p.valor_pago_projetado,2) < round(p.total,2)
           AND (p.status = 'Vencido' OR p.data_vencimento < (SELECT d FROM hoje))), 0) AS valor_vencido_depois
FROM public.clientes c LEFT JOIN projecao p ON p.cliente_ref_id = c.id
WHERE c.cliente_id = 'cn-variedades'
GROUP BY c.id, c.nome, c.valor_usado, c.valor_vencido
HAVING c.valor_usado <> 0 OR c.valor_vencido <> 0 OR count(p.id) > 0
ORDER BY c.nome;

-- 6. Totais
WITH hoje AS (SELECT (timezone('America/Sao_Paulo', now()))::date AS d),
abertas AS (
  SELECT v.id, v.numero_pedido, v.cliente_ref_id, v.cliente_nome, v.empresa_id, v.status, v.total,
         v.data_vencimento, v.fechada_em,
         row_number() OVER (PARTITION BY v.cliente_ref_id, v.empresa_id
                            ORDER BY v.data_vencimento ASC NULLS LAST, v.fechada_em ASC, v.id ASC) AS ordem_fifo
  FROM public.vendas v
  WHERE v.cliente_id = 'cn-variedades' AND v.status IN ('Em aberto', 'Vencido')
),
ligados_abertos AS (   -- pagamento ligado a nota em aberto (raro no sistema antigo)
  SELECT p.venda_id, sum(p.valor) AS valor
  FROM public.pagamentos_clientes p JOIN abertas a ON a.id = p.venda_id
  WHERE p.cliente_id = 'cn-variedades'
  GROUP BY p.venda_id
),
avulsos AS (           -- avulsos com a empresa que a migração vai atribuir
  SELECT p.id, p.cliente_ref_id, p.valor, p.data_pagamento, p.empresa_id AS empresa_original,
         COALESCE(p.empresa_id, (
           SELECT a.empresa_id FROM abertas a
           WHERE a.cliente_ref_id = p.cliente_ref_id AND a.empresa_id IS NOT NULL
           ORDER BY a.data_vencimento ASC NULLS LAST, a.fechada_em ASC, a.id ASC LIMIT 1)) AS empresa_destino
  FROM public.pagamentos_clientes p
  WHERE p.cliente_id = 'cn-variedades' AND p.venda_id IS NULL AND p.cliente_ref_id IS NOT NULL AND p.valor > 0
),
pool AS (
  SELECT cliente_ref_id, empresa_destino AS empresa_id, sum(valor) AS valor
  FROM avulsos WHERE empresa_destino IS NOT NULL GROUP BY 1, 2
),
base AS (
  SELECT a.*, LEAST(a.total, COALESCE(l.valor, 0)) AS pago_ligado
  FROM abertas a LEFT JOIN ligados_abertos l ON l.venda_id = a.id
),
acum AS (
  SELECT b.*, COALESCE(sum(b.total - b.pago_ligado) OVER (
           PARTITION BY b.cliente_ref_id, b.empresa_id ORDER BY b.ordem_fifo
           ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS restante_antes_desta
  FROM base b
),
projecao AS (
  SELECT c.*, c.pago_ligado + LEAST(c.total - c.pago_ligado,
           GREATEST(0, COALESCE(pl.valor, 0) - c.restante_antes_desta)) AS valor_pago_projetado
  FROM acum c
  LEFT JOIN pool pl ON pl.cliente_ref_id = c.cliente_ref_id AND pl.empresa_id IS NOT DISTINCT FROM c.empresa_id
)
SELECT 'totais' AS secao,
       (SELECT COALESCE(sum(total), 0) FROM abertas) AS total_notas_abertas_antes,
       (SELECT COALESCE(sum(total - valor_pago_projetado), 0) FROM projecao) AS restante_a_receber_depois,
       (SELECT COALESCE(sum(valor_usado), 0) FROM public.clientes WHERE cliente_id = 'cn-variedades') AS soma_valor_usado_antes,
       (SELECT count(*) FROM public.vendas WHERE cliente_id = 'cn-variedades'
          AND (status = 'Pago' OR (status = 'Cancelado' AND forma_pagamento <> 'A prazo'))) AS vendas_valor_pago_igual_total;

ROLLBACK;
