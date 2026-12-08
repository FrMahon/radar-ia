-- Hay al menos 8 semanas completas de estudios (nunca se publica una página a medias)
SELECT 1 WHERE (SELECT count(DISTINCT week) FROM mart_weekly_topics) < 8
