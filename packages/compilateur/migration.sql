-- Base propre au compilateur : rien n'est écrit dans les tables de production.
-- Artefacts immuables, adressés par leur contenu : source, proposition, essais, rapport.
create table if not exists artefact (
  sha text primary key,
  genre text not null check (genre in ('source', 'proposition', 'essais', 'rapport')),
  corps jsonb not null,
  cree timestamptz not null default now()
);
-- File unique. `cle` décrit l'entrée exacte : le même travail demandé deux fois n'existe qu'une fois.
create table if not exists travail (
  cle text primary key,
  genre text not null check (genre in ('proposer', 'eprouver', 'verifier', 'reparer')),
  article text not null,
  categorie text not null,
  entree jsonb not null,
  priorite integer not null default 0,
  tentatives integer not null default 0,
  bail timestamptz,
  jeton uuid,
  sortie text references artefact (sha),
  echec text,
  cree timestamptz not null default now(),
  fini timestamptz
);
create index if not exists travail_file on travail (genre, priorite desc, cree) where fini is null;
-- État courant de chaque règle ; son histoire est dans `journal`.
create table if not exists regle (
  article text not null,
  cle text not null,
  empreinte text not null,
  etat text not null,
  motifs jsonb not null,
  rapport text not null references artefact (sha),
  primary key (article, cle)
);
create index if not exists regle_etat on regle (etat);
create table if not exists journal (
  id bigserial primary key,
  ts timestamptz not null default now(),
  type text not null,
  article text not null,
  sujet text,
  donnees jsonb not null
);
create or replace function journal_ajout_seul() returns trigger language plpgsql as $$
begin
  raise exception 'journal et artefacts : ajout seul';
end $$;
create or replace trigger journal_fige before update or delete on journal for each row execute function journal_ajout_seul();
create or replace trigger artefact_fige before update or delete on artefact for each row execute function journal_ajout_seul();
