-- PostgreSQL 17 with pgvector. Use a disposable database with room for the index.
-- Set n to 6000 for a smoke test. All tables are temporary.
\if :{?n}
\else
\set n 24000
\endif
BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
SET LOCAL random_page_cost = 1.1;
CREATE TEMP TABLE docs(id int PRIMARY KEY, owner int, ready boolean);
INSERT INTO docs SELECT i, i%4, true FROM generate_series(1,100) i;
CREATE TEMP TABLE chunks(id int PRIMARY KEY, doc int, model int, v vector(1024));
SELECT setseed(0.42);
INSERT INTO chunks
SELECT i, 1+i%100, i%3,
       ARRAY(SELECT (random()-0.5)::real FROM generate_series(1,1024) WHERE i>0)::vector
FROM generate_series(1,6000) i;
CREATE INDEX ON chunks(doc);
CREATE INDEX ON chunks USING hnsw(v vector_cosine_ops);
SELECT setseed(0.21);
INSERT INTO chunks
SELECT i, 1+i%100, i%3,
       ARRAY(SELECT (random()-0.5)::real FROM generate_series(1,1024) WHERE i>0)::vector
FROM generate_series(6001,:n) i;
ANALYZE docs;
ANALYZE chunks;
CREATE TEMP TABLE timings(scope text, variant text, ms float, recall float);
DO $$
DECLARE
  q vector;
  cmd text;
  ordering text;
  baseline int[];
  got int[];
  started timestamptz;
  variant text;
  plan json;
BEGIN
  FOR scenario IN 1..3 LOOP
    FOR i IN 1..35 LOOP
      SELECT v INTO q FROM chunks WHERE id=i*127;
      FOREACH variant IN ARRAY ARRAY['exact','index','deep'] LOOP
        PERFORM set_config('hnsw.ef_search',CASE WHEN variant='deep' THEN '200' ELSE '40' END,true);
        ordering := CASE WHEN variant='exact' THEN '1-(v <=> $1) DESC' ELSE 'v <=> $1 ASC' END;
        cmd := 'SELECT array_agg(id) FROM (
          SELECT c.id FROM chunks c JOIN docs d ON c.doc=d.id
          WHERE d.ready AND c.model=1 AND 1-(v <=> $1)>-1 ' ||
          CASE scenario WHEN 1 THEN '' WHEN 2 THEN 'AND owner=1 ' ELSE 'AND owner=1 AND doc=1 ' END ||
          'ORDER BY '||ordering||' LIMIT 6) x';
        IF i=1 THEN
          EXECUTE 'EXPLAIN(ANALYZE,BUFFERS,FORMAT JSON) '||cmd INTO plan USING q;
          RAISE NOTICE '% % %',scenario,variant,plan;
        END IF;
        started := clock_timestamp();
        EXECUTE cmd INTO got USING q;
        IF variant='exact' THEN baseline := got; END IF;
        INSERT INTO timings VALUES(scenario,variant,extract(epoch FROM clock_timestamp()-started)*1000,
          (SELECT count(*)/6.0 FROM unnest(got) a WHERE a=ANY(baseline)));
      END LOOP;
    END LOOP;
  END LOOP;
END $$;
SELECT scope, variant, round(percentile_cont(.95) WITHIN GROUP (ORDER BY ms)::numeric,2) AS p95_ms,
       round(avg(recall)::numeric,3) AS recall_at_6
FROM timings GROUP BY 1,2 ORDER BY 1,2;
ROLLBACK;
