-- Corpus de calibration rétrospectif. Garder les verdicts hors du contexte des agents.
WITH articles AS (
  SELECT DISTINCT w.node, w.text_sha256, a.date_debut,
    CASE WHEN length(a.content_text)<500 THEN 'court' WHEN length(a.content_text)<1500 THEN 'moyen' ELSE 'long' END AS strate
  FROM work_submission w JOIN legal_article a ON a.id=w.node AND a.text_sha256=w.text_sha256
  WHERE w.role='analyst' AND w.model='subq-savant-1.4-free' AND w.status IN ('integree','refusee')
    AND w.created_at < '2026-12-22 11:10:00+00'
), tirage AS (
  SELECT *,row_number() OVER (PARTITION BY strate ORDER BY md5('bdl-economie-v1/' || node || text_sha256), node) AS rang
  FROM articles
)
SELECT node, text_sha256, date_debut, strate FROM tirage
WHERE rang <= CASE strate WHEN 'long' THEN 4 ELSE 13 END ORDER BY strate,rang;
