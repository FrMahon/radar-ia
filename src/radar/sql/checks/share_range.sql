-- Ningún porcentaje es menor que 0 ni mayor que 100
SELECT week, topic_id FROM mart_weekly_topics WHERE share < 0 OR share > 1 OR papers > total_papers
