-- Isolated synthetic corpus. Only temporary relations are created.
BEGIN;
SET LOCAL statement_timeout = '120s';
SET LOCAL maintenance_work_mem = '128MB';
SELECT setseed(0.42);
CREATE TEMP TABLE bench_docs AS
SELECT i AS id, 'demo'::text AS session_id, 'ready'::text AS status FROM generate_series(1,500) i;
CREATE TEMP TABLE bench_chunks AS
SELECT n AS id, 1 + n % 500 AS document_id,
  ARRAY(SELECT random() + n*0 FROM generate_series(1,256))::vector(256) AS embedding
FROM generate_series(1,50000) n;
CREATE INDEX bench_hnsw ON bench_chunks USING hnsw (embedding vector_cosine_ops);
ANALYZE bench_chunks;
ANALYZE bench_docs;
SELECT embedding AS v FROM bench_chunks WHERE id=13 \gset
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.id FROM bench_chunks c JOIN bench_docs d ON c.document_id=d.id
WHERE d.session_id='demo' AND d.status='ready' AND 1-(embedding <=> :'v') > 0.45
ORDER BY 1-(embedding <=> :'v') DESC LIMIT 6;
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.id FROM bench_chunks c JOIN bench_docs d ON c.document_id=d.id
WHERE d.session_id='demo' AND d.status='ready' AND 1-(embedding <=> :'v') > 0.45
ORDER BY embedding <=> :'v' LIMIT 6;
ROLLBACK;
