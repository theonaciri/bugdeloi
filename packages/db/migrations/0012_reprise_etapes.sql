-- Reprise des dépôts antérieurs au relevé des étapes. La fiche garde une phrase de provenance écrite par le serveur :
-- elle dit quelle étape l'a produite. Une copie du même contenu est une validation sans changement.
with lignes as (
  select s.id,
    row_number() over (partition by s.task_id order by s.id) as rang,
    exists (
      select 1 from work_submission o where o.task_id = s.task_id and o.id < s.id and o.content = s.content
    ) as copie
  from work_submission s
  where s.role = 'analyst' and s.step is null
)
update work_submission s
set step = case
    when l.copie then 'approbation'
    when s.content like '%guichet BugDeLoi : révision critique par %' then 'critique'
    when s.content like '%guichet BugDeLoi : correction après relecture par %' then 'correction'
    when s.content ~ 'guichet BugDeLoi : version [0-9]+ par ' then 'revision'
    when s.content like '%guichet BugDeLoi : arbitrage de deux lectures par %' then 'arbitrage'
    when s.content like '%guichet BugDeLoi : deux lectures concordantes, %' then 'seconde_lecture'
    when l.rang = 1 then 'lecture'
    else 'seconde_lecture'
  end
from lignes l
where l.id = s.id;
--> statement-breakpoint
-- La session d'une validation est celle du relecteur : ses autres dépôts disent quel modèle il est. Son temps de travail
-- n'a pas été gardé : début égal à la fin, donc écarté des durées.
update work_submission s
set reviewer_model = r.model, reviewer_family = r.family, started_at = s.created_at
from (
  select distinct on (session) session, model, family
  from work_submission
  where step is not null and step <> 'approbation'
  order by session, id desc
) r
where s.step = 'approbation' and s.reviewer_model is null and r.session = s.session;
--> statement-breakpoint
update work_submission set started_at = created_at where step = 'approbation' and reviewer_model is null;
