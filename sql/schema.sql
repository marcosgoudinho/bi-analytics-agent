-- Modelo analitico de exemplo para o Agentic BI Analyst.
-- Substitua por seu proprio modelo — o catalogo em src/catalog/schema-catalog.ts
-- e o unico ponto que precisa acompanhar a mudanca.

-- Ordem de DROP: filhas antes das pais (nao usamos CASCADE de proposito, para
-- que uma dependencia esquecida falhe alto em vez de derrubar objetos calados).
DROP TABLE IF EXISTS devolucoes;
DROP TABLE IF EXISTS inventario;
DROP TABLE IF EXISTS vendas;
DROP TABLE IF EXISTS produtos;
DROP TABLE IF EXISTS clientes;

CREATE TABLE clientes (
  id            SERIAL PRIMARY KEY,
  nome          TEXT NOT NULL,
  segmento      TEXT NOT NULL CHECK (segmento IN ('B2B', 'B2C', 'Governo')),
  cidade        TEXT NOT NULL,
  estado        CHAR(2) NOT NULL,
  data_cadastro DATE NOT NULL
);

CREATE TABLE produtos (
  id           SERIAL PRIMARY KEY,
  nome         TEXT NOT NULL,
  categoria    TEXT NOT NULL,
  subcategoria TEXT NOT NULL,
  custo        NUMERIC(12, 2) NOT NULL CHECK (custo >= 0)
);

CREATE TABLE vendas (
  id            SERIAL PRIMARY KEY,
  data_venda    DATE NOT NULL,
  cliente_id    INTEGER NOT NULL REFERENCES clientes (id),
  produto_id    INTEGER NOT NULL REFERENCES produtos (id),
  canal         TEXT NOT NULL CHECK (canal IN ('ecommerce', 'loja_fisica', 'marketplace', 'televendas')),
  regiao        TEXT NOT NULL CHECK (regiao IN ('Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul')),
  status        TEXT NOT NULL CHECK (status IN ('concluida', 'pendente', 'cancelada')),
  quantidade    INTEGER NOT NULL CHECK (quantidade > 0),
  valor_unitario NUMERIC(12, 2) NOT NULL CHECK (valor_unitario >= 0),
  desconto      NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  valor_total   NUMERIC(12, 2) NOT NULL CHECK (valor_total >= 0)
);

CREATE INDEX idx_vendas_data     ON vendas (data_venda);
CREATE INDEX idx_vendas_produto  ON vendas (produto_id);
CREATE INDEX idx_vendas_cliente  ON vendas (cliente_id);
CREATE INDEX idx_vendas_canal    ON vendas (canal);
CREATE INDEX idx_vendas_regiao   ON vendas (regiao);

-- Devolucoes. O grao e UMA devolucao por venda — garantido pelo UNIQUE em
-- venda_id, que nao e um detalhe de modelagem e sim a razao pela qual o
-- LEFT JOIN a partir de `vendas` nao multiplica linhas. Sem ele, qualquer
-- consulta que misturasse `faturamento` com uma dimensao de devolucao passaria
-- a somar a mesma venda varias vezes. Devolucao parcial e representada pela
-- quantidade devolvida, nunca por uma segunda linha.
CREATE TABLE devolucoes (
  id                   SERIAL PRIMARY KEY,
  venda_id             INTEGER NOT NULL UNIQUE REFERENCES vendas (id),
  data_devolucao       DATE NOT NULL,
  motivo               TEXT NOT NULL CHECK (motivo IN (
                         'defeito', 'tamanho_incorreto', 'nao_era_o_esperado',
                         'avaria_transporte', 'arrependimento')),
  quantidade_devolvida INTEGER NOT NULL CHECK (quantidade_devolvida > 0),
  valor_reembolso      NUMERIC(12, 2) NOT NULL CHECK (valor_reembolso >= 0)
);

CREATE INDEX idx_devolucoes_data   ON devolucoes (data_devolucao);
CREATE INDEX idx_devolucoes_motivo ON devolucoes (motivo);

-- Inventario. O grao e UM registro por produto (posicao atual de estoque), o que
-- torna o LEFT JOIN a partir de `vendas` um N:1 igual ao de `produtos`. Um
-- historico de snapshots (varias linhas por produto) multiplicaria as linhas da
-- venda e corromperia todas as metricas — se for preciso versionar o estoque,
-- ele tem de entrar por outro caminho, nao por este JOIN.
CREATE TABLE inventario (
  produto_id           INTEGER PRIMARY KEY REFERENCES produtos (id),
  centro_distribuicao  TEXT NOT NULL,
  quantidade_disponivel INTEGER NOT NULL CHECK (quantidade_disponivel >= 0),
  quantidade_minima    INTEGER NOT NULL CHECK (quantidade_minima >= 0),
  data_atualizacao     DATE NOT NULL
);

CREATE INDEX idx_inventario_cd ON inventario (centro_distribuicao);

-- ---------------------------------------------------------------- seed ------

INSERT INTO clientes (nome, segmento, cidade, estado, data_cadastro)
SELECT
  'Cliente ' || g,
  (ARRAY['B2B', 'B2C', 'B2C', 'Governo'])[1 + (g % 4)],
  (ARRAY['Sao Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Curitiba', 'Recife',
         'Porto Alegre', 'Salvador', 'Fortaleza', 'Manaus', 'Goiania'])[1 + (g % 10)],
  (ARRAY['SP', 'RJ', 'MG', 'PR', 'PE', 'RS', 'BA', 'CE', 'AM', 'GO'])[1 + (g % 10)],
  DATE '2023-01-01' + ((g * 7) % 700)
FROM generate_series(1, 240) AS g;

INSERT INTO produtos (nome, categoria, subcategoria, custo)
SELECT
  (ARRAY['Notebook Pro', 'Monitor 27', 'Teclado Mecanico', 'Camiseta Basica',
         'Jaqueta Corta-Vento', 'Cafeteira Expresso', 'Panela Antiaderente',
         'Tenis Runner', 'Mochila Urbana', 'Fone Bluetooth', 'Smartwatch Fit',
         'Luminaria LED'])[1 + (g % 12)] || ' v' || (1 + g / 12),
  (ARRAY['Eletronicos', 'Eletronicos', 'Eletronicos', 'Vestuario', 'Vestuario',
         'Casa', 'Casa', 'Calcados', 'Acessorios', 'Eletronicos', 'Eletronicos',
         'Casa'])[1 + (g % 12)],
  (ARRAY['Notebooks', 'Monitores', 'Perifericos', 'Camisetas', 'Casacos',
         'Cozinha', 'Cozinha', 'Esportivo', 'Bolsas', 'Audio', 'Wearables',
         'Iluminacao'])[1 + (g % 12)],
  ROUND((40 + (g * 37 % 900))::NUMERIC, 2)
FROM generate_series(1, 60) AS g;

INSERT INTO vendas (
  data_venda, cliente_id, produto_id, canal, regiao, status,
  quantidade, valor_unitario, desconto, valor_total
)
SELECT
  d.dia,
  1 + ((s * 17) % 240),
  1 + ((s * 29) % 60),
  (ARRAY['ecommerce', 'ecommerce', 'loja_fisica', 'marketplace', 'televendas'])[1 + (s % 5)],
  (ARRAY['Sudeste', 'Sudeste', 'Sudeste', 'Sul', 'Nordeste', 'Centro-Oeste', 'Norte'])[1 + (s % 7)],
  (ARRAY['concluida', 'concluida', 'concluida', 'concluida', 'concluida',
         'concluida', 'concluida', 'concluida', 'pendente', 'cancelada'])[1 + (s % 10)],
  q.quantidade,
  q.preco,
  ROUND((q.quantidade * q.preco * (CASE WHEN s % 6 = 0 THEN 0.10 ELSE 0 END))::NUMERIC, 2),
  ROUND((q.quantidade * q.preco * (1 - CASE WHEN s % 6 = 0 THEN 0.10 ELSE 0 END))::NUMERIC, 2)
FROM generate_series(DATE '2024-01-01', DATE '2025-12-31', INTERVAL '1 day') AS d (dia)
CROSS JOIN generate_series(1, 12) AS s
CROSS JOIN LATERAL (
  SELECT
    1 + ((s * 3 + EXTRACT(DAY FROM d.dia)::INT) % 5) AS quantidade,
    ROUND((90 + ((s * 53 + EXTRACT(DOY FROM d.dia)::INT * 7) % 1600))::NUMERIC, 2) AS preco
) AS q;

-- Uma posicao de estoque por produto. O modulo 13 forca alguns produtos
-- esgotados e o minimo variavel deixa outros abaixo do ponto de reposicao, para
-- que `situacao_estoque` tenha as tres classes povoadas.
INSERT INTO inventario (
  produto_id, centro_distribuicao, quantidade_disponivel, quantidade_minima, data_atualizacao
)
SELECT
  p.id,
  (ARRAY['CD Sudeste', 'CD Sul', 'CD Nordeste', 'CD Centro-Oeste'])[1 + (p.id % 4)],
  CASE WHEN p.id % 13 = 0 THEN 0 ELSE (p.id * 37) % 400 END,
  40 + (p.id % 60),
  DATE '2025-12-31'
FROM produtos AS p;

-- ~6% das vendas concluidas voltam (1 em 17). O reembolso e proporcional a
-- fracao devolvida, entao nunca ultrapassa o valor da venda.
INSERT INTO devolucoes (
  venda_id, data_devolucao, motivo, quantidade_devolvida, valor_reembolso
)
SELECT
  v.id,
  v.data_venda + (3 + (v.id % 25)),
  (ARRAY['defeito', 'tamanho_incorreto', 'nao_era_o_esperado',
         'avaria_transporte', 'arrependimento'])[1 + (v.id % 5)],
  d.devolvida,
  ROUND(v.valor_total * d.devolvida / v.quantidade, 2)
FROM vendas AS v
CROSS JOIN LATERAL (SELECT GREATEST(1, v.quantidade / 2) AS devolvida) AS d
WHERE v.status = 'concluida' AND v.id % 17 = 0;

ANALYZE clientes;
ANALYZE produtos;
ANALYZE vendas;
ANALYZE inventario;
ANALYZE devolucoes;
