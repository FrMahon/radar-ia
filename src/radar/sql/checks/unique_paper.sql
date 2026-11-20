-- Ningún estudio está repetido
SELECT paper_id FROM stg_papers GROUP BY paper_id HAVING count(*) > 1
