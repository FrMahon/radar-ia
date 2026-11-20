-- Ninguna semana tiene muchos menos estudios de lo normal (sería que algo no se descargó)
WITH weeks AS (SELECT DISTINCT week, total_papers FROM mart_weekly_topics)
SELECT week FROM weeks WHERE total_papers < 0.4 * (SELECT avg(total_papers) FROM weeks)
