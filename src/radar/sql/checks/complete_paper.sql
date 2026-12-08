-- Todos los estudios tienen título y fecha
SELECT paper_id FROM stg_papers
WHERE coalesce(title, '') = '' OR published_date IS NULL
