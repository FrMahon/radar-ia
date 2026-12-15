-- Taxonomía de temas y etiquetado de papers por expresiones regulares sobre el título.
-- Solo el título: en los resúmenes casi todos dicen "benchmark" o "agent" de pasada, y eso infla los temas.
-- shortcut: reglas por palabras clave (sin modelo de lenguaje) para que corra en segundos y con poca RAM;
-- si hiciera falta más precisión, reemplazar fct_paper_topics por un clasificador con embeddings.

DROP TABLE IF EXISTS dim_topics;
CREATE TABLE dim_topics (topic_id TEXT PRIMARY KEY, name TEXT NOT NULL, pattern TEXT NOT NULL, description TEXT NOT NULL);
INSERT INTO dim_topics VALUES
    ('agentes',     'Agentes',                '\bagent(s|ic)?\b|multi-agent|tool[- ]use|tool[- ]calling',
                    'Sistemas que planifican y usan herramientas por su cuenta.'),
    ('razonamiento','Razonamiento',           '\breasoning\b|chain[- ]of[- ]thought|test[- ]time (compute|scaling)',
                    'Modelos que resuelven problemas paso a paso.'),
    ('rag',         'Búsqueda y RAG',         'retriev|\bRAG\b|GraphRAG|\bre-?rank|search engine|\bweb search|agentic search',
                    'Encontrar la información correcta y responder apoyándose en ella.'),
    -- Quedan afuera "safety-critical" y la seguridad laboral, aérea, vial, médica o de alimentos: no hablan de la seguridad del modelo.
    ('seguridad',   'Seguridad y alineación', '(?<!occupational )(?<!aviation )(?<!traffic )(?<!road )(?<!food )(?<!workplace )(?<!patient )(?<!view of )\bsafe(ty|r|ly)?\b(?![- ]critical)|guardrail|backdoor|decepti(on|ve)|\b(value|preference|AI|LLM|language model)[- ]alignment\b|\balignment[- ]faking|misalignment|jailbreak|red[- ]teaming|\bRLHF\b|harmful',
                    'Que los modelos hagan lo que se espera y no causen daño.'),
    ('imagen',      'Imágenes',               '\bimages?\b|\bimaging\b|segmentation|object detection',
                    'Entender y generar imágenes.'),
    ('video',       'Video',                  '\bvideos?\b',
                    'Entender y generar video.'),
    ('escenas3d',   'Escenas 3D',             '\b[34]D\b|gaussian splatting|\bNeRFs?\b|point cloud',
                    'Reconstruir y generar el mundo en tres dimensiones.'),
    ('refuerzo',    'Aprendizaje por refuerzo', 'reinforcement[- ](learning|fine-?tuning)|\bRL\b|\bGRPO\b|\bPPO\b|policy (gradient|optimi[sz]ation)|\bbandits?\b|Q-learning',
                    'Modelos que aprenden por prueba, error y recompensa.'),
    ('medicina',    'Medicina y salud',       'clinical|medical|patient|disease|cancer|radiolog|biomedical|healthcare|\bhealth\b|\bEHR\b|patholog|\bMRI\b|tumou?r',
                    'IA para diagnosticar, tratar y cuidar la salud.'),
    ('grafos',      'Grafos',                 '\bgraphs?\b|\bGNNs?\b',
                    'Modelos que aprenden de redes de conexiones: moléculas, personas, conocimiento.'),
    ('multimodal',  'Multimodal',             'multi-?modal|vision[- ]language|\b(VLM|LVLM|MLLM|VLA)s?\b',
                    'Modelos que combinan texto con imágenes, video o audio.'),
    ('eficiencia',  'Eficiencia',             'quantiz|pruning|distillation|\bLoRA\b|speculative decoding|\bKV[- ]cache',
                    'Modelos más chicos, rápidos o baratos de correr.'),
    ('difusion',    'Difusión',               '\bdiffusion\b',
                    'Generación de imágenes, video y más con modelos de difusión.'),
    ('robotica',    'Robótica',               '\brobot|embodied',
                    'IA que actúa en el mundo físico.'),
    ('evaluacion',  'Evaluación',             '\bbenchmark|\bevaluat|leaderboard',
                    'Cómo se mide lo que un modelo sabe hacer.'),
    ('audio',       'Voz y audio',            '\bspeech\b|\baudio\b|\bASR\b|\bTTS\b|\bvoices?\b|\bspeaker (recognition|verification|diarization)',
                    'Reconocimiento y síntesis de voz y sonido.');

DROP TABLE IF EXISTS fct_paper_topics;
CREATE TABLE fct_paper_topics AS
SELECT p.paper_id, t.topic_id
FROM stg_papers AS p
JOIN dim_topics AS t ON p.title REGEXP t.pattern;

CREATE INDEX ix_fct_paper_topics ON fct_paper_topics (paper_id);
