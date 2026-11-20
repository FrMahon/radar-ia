-- Hay estudios para mostrar (nunca se publica una página vacía)
SELECT 1 WHERE (SELECT count(*) FROM stg_papers) = 0
