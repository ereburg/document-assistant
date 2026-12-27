-- PostgreSQL 17. Run with psql in a disposable database.
BEGIN;
CREATE TEMP TABLE usage_logs AS
SELECT i id, i%4 user_id, now() - (i/4%120)*interval '1 day' created_at,
       'provider'||(i%5) provider, CASE WHEN i%3=0 THEN 'chat' ELSE 'embed' END kind,
       0.12::float8 cost_rub, 100 input_tokens, 10 output_tokens
FROM generate_series(1,100000) i;
CREATE INDEX ON usage_logs(user_id,created_at);
ANALYZE usage_logs;

CREATE TEMP TABLE timings(variant text,ms float);
DO $$
DECLARE
  started timestamptz;
  period text;
  grp text;
  variant text;
  midnight timestamptz := date_trunc('day',now() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow';
BEGIN
  FOR i IN 1..36 LOOP
    FOREACH variant IN ARRAY ARRAY['previous','grouped'] LOOP
      started := clock_timestamp();
      IF variant='previous' THEN
        FOREACH period IN ARRAY ARRAY['',' AND (created_at AT TIME ZONE ''Europe/Moscow'')::date >= (now() AT TIME ZONE ''Europe/Moscow'')::date'] LOOP
          PERFORM sum(cost_rub) FROM usage_logs WHERE user_id=1
            AND (created_at AT TIME ZONE 'Europe/Moscow')::date=(now() AT TIME ZONE 'Europe/Moscow')::date;
          PERFORM sum(cost_rub) FROM usage_logs WHERE user_id=1;
          PERFORM sum(cost_rub) FROM usage_logs WHERE user_id=1 AND provider='openai-compatible'
            AND (created_at AT TIME ZONE 'Europe/Moscow')::date=(now() AT TIME ZONE 'Europe/Moscow')::date;
          FOREACH grp IN ARRAY ARRAY['provider','kind','to_char(created_at AT TIME ZONE ''Europe/Moscow'',''YYYY-MM-DD'')'] LOOP
            EXECUTE 'SELECT '||grp||',sum(cost_rub),count(*),sum(input_tokens+output_tokens)
                     FROM usage_logs WHERE user_id=1 '||period||' GROUP BY 1 ORDER BY 2';
          END LOOP;
        END LOOP;
      ELSE
        PERFORM provider,kind,
          CASE WHEN created_at >= midnight - interval '144 hours'
            THEN to_char(created_at AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD') END AS day,
          sum(cost_rub), count(*), sum(input_tokens+output_tokens)
        FROM usage_logs WHERE user_id=1 GROUP BY 1,2,3;
      END IF;
      IF i>1 THEN
        INSERT INTO timings VALUES(variant,extract(epoch FROM clock_timestamp()-started)*1000);
      END IF;
    END LOOP;
  END LOOP;
END $$;
SELECT variant, percentile_cont(.95) WITHIN GROUP (ORDER BY ms) AS p95_ms FROM timings GROUP BY variant;
ROLLBACK;
