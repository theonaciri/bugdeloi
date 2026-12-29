/**
 * Schéma Postgres de BugDeLoi — contrat partagé entre ingestion, worker et web.
 * Postgres est l'établi de travail et un index dérivé : tout doit pouvoir être reconstruit
 * depuis DILA + Git (docs/PLAN.md §5). Les tables `event` et `finding` sont publiques et
 * append-only dans l'esprit (on ajoute, on ne réécrit pas l'historique).
 */
import { REVIEW_CLOSURES, REVIEW_FAILURES, REVIEW_OUTCOMES, REVIEW_SLOTS } from '@bugdeloi/core/observations'
import type { ReasoningLevel } from '@bugdeloi/core/work-profile'
import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/** Type `ltree` (extension Postgres) : chemin hiérarchique code › livre › titre › … */
export const ltree = customType<{ data: string }>({
  dataType: () => 'ltree',
})

/** Type `tsvector` pour la recherche plein texte (configuration `french`). */
const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
})

// ---------------------------------------------------------------------------
// Ingestion DILA
// ---------------------------------------------------------------------------

export const ingestRun = pgTable('ingest_run', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  source: text('source').notNull(), // ex. 'LEGI'
  archive: text('archive').notNull(), // ex. 'Freemium_legi_global_20261108-140000.tar.gz'
  archiveSha256: text('archive_sha256'),
  scope: text('scope').array().notNull().default(sql`'{}'::text[]`), // LEGITEXT ingérés
  asOf: date('as_of'), // date de projection de l’arbre LEGI
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  status: text('status').notNull().default('running'), // running | success | failed
  stats: jsonb('stats').$type<Record<string, number>>().notNull().default({}),
  error: text('error'),
})

/** Un texte LEGI (un code, une loi). */
export const legalText = pgTable('legal_text', {
  id: text('id').primaryKey(), // LEGITEXT…
  title: text('title').notNull(),
  shortTitle: text('short_title'), // ex. 'CGI'
  nature: text('nature'), // CODE, LOI, DECRET…
  etat: text('etat'),
  dateDebut: date('date_debut'),
  dateFin: date('date_fin'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Dernier lot DILA appliqué par code, avancé dans la même transaction que son contenu. */
export const legiState = pgTable('legi_state', {
  textId: text('text_id')
    .primaryKey()
    .references(() => legalText.id),
  archive: text('archive').notNull(),
  archiveSha256: text('archive_sha256').notNull(),
  asOf: date('as_of').notNull(),
})

export type LegiChild = {
  kind: 'article' | 'section'
  id: string
  etat: string | null
  dateDebut: string | null
  dateFin: string | null
  title: string | null
}

/** Documents de structure LEGI, y compris les sections hors de l'arbre projeté. */
export const legiStructure = pgTable(
  'legi_structure',
  {
    textId: text('text_id')
      .notNull()
      .references(() => legalText.id),
    id: text('id').notNull(), // LEGITEXT pour le document racine, LEGISCTA pour une section
    title: text('title'),
    children: jsonb('children').$type<LegiChild[]>().notNull().default([]),
  },
  (t) => [primaryKey({ columns: [t.textId, t.id] })],
)

/**
 * Section (LEGISCTA) dans l'arbre en vigueur à la date d'ingestion.
 * `path` = <LEGITEXT>.<LEGISCTA>.<LEGISCTA>… (labels ltree valides : alphanumériques).
 */
export const legalSection = pgTable(
  'legal_section',
  {
    id: text('id').primaryKey(), // LEGISCTA…
    textId: text('text_id')
      .notNull()
      .references(() => legalText.id),
    parentId: text('parent_id'), // null = racine du texte
    path: ltree('path').notNull(),
    depth: integer('depth').notNull(),
    position: integer('position').notNull().default(0), // ordre parmi les frères
    title: text('title').notNull(),
    etat: text('etat'),
    dateDebut: date('date_debut'),
    dateFin: date('date_fin'),
    lastRunId: integer('last_run_id'),
  },
  (t) => [
    index('legal_section_path_gist').using('gist', t.path),
    index('legal_section_text_idx').on(t.textId),
    index('legal_section_parent_idx').on(t.parentId),
  ],
)

/** Une version d'article (chaque LEGIARTI est une version datée). */
export const legalArticle = pgTable(
  'legal_article',
  {
    id: text('id').primaryKey(), // LEGIARTI…
    textId: text('text_id')
      .notNull()
      .references(() => legalText.id),
    sectionId: text('section_id'), // section parente dans l'arbre en vigueur (null si hors arbre)
    num: text('num'), // ex. '197', 'L521-1'
    /** Regroupe les versions d'un même article : `<LEGITEXT>:<num>`. */
    articleKey: text('article_key'),
    etat: text('etat'), // VIGUEUR, ABROGE, MODIFIE, VIGUEUR_DIFF, …
    type: text('type'), // AUTONOME, ENTIEREMENT_MODIF, …
    dateDebut: date('date_debut'),
    dateFin: date('date_fin'), // 2999-01-01 = sans fin connue (convention DILA)
    position: integer('position').notNull().default(0),
    contentHtml: text('content_html').notNull().default(''),
    /** Texte normalisé par `normalizeLegalText` (@bugdeloi/core). */
    contentText: text('content_text').notNull().default(''),
    /** sha256 de `contentText` : base du contrôle N1. */
    textSha256: text('text_sha256').notNull(),
    notaHtml: text('nota_html'),
    /** Identifiants LEGIARTI de toutes les versions connues de cet article (bloc VERSIONS). */
    versionIds: text('version_ids').array().notNull().default(sql`'{}'::text[]`),
    search: tsvector('search').generatedAlwaysAs(
      sql`to_tsvector('french', coalesce(num, '') || ' ' || content_text)`,
    ),
    lastRunId: integer('last_run_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('legal_article_text_num_idx').on(t.textId, t.num),
    index('legal_article_section_idx').on(t.sectionId),
    index('legal_article_key_idx').on(t.articleKey),
    index('legal_article_etat_idx').on(t.etat),
    index('legal_article_in_force_idx').on(t.textId, t.dateDebut, t.dateFin, t.etat, t.id),
    index('legal_article_search_gin').using('gin', t.search),
  ],
)

/** Lien LEGI d'un article vers un autre texte/article (bloc LIENS). */
export const legalLink = pgTable(
  'legal_link',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    articleId: text('article_id')
      .notNull()
      .references(() => legalArticle.id, { onDelete: 'cascade' }),
    typeLien: text('type_lien').notNull(), // CITATION, MODIFIE, CREE, ABROGE, CODIFIE, …
    sens: text('sens').notNull(), // 'source' | 'cible'
    targetId: text('target_id'), // LEGIARTI / LEGITEXT / JORFTEXT / …
    targetCid: text('target_cid'), // cidtexte
    targetNum: text('target_num'), // numéro d'article cité
    targetTextNum: text('target_text_num'), // numtexte
    targetNature: text('target_nature'),
    targetNor: text('target_nor'), // nortexte
    targetDate: date('target_date'), // datesignatexte
    label: text('label'), // contenu textuel du lien
  },
  (t) => [index('legal_link_article_idx').on(t.articleId), index('legal_link_target_idx').on(t.targetId)],
)

// ---------------------------------------------------------------------------
// Formalisation et preuve
// ---------------------------------------------------------------------------

/**
 * Niveau de preuve courant d'un article (clé = LEGIARTI). Niveaux et drapeaux : @bugdeloi/core.
 * `evidence` résume les contrôles qui justifient le niveau (liens vers certificats et runs CI).
 */
export const articleStatus = pgTable(
  'article_status',
  {
    articleId: text('article_id')
      .primaryKey()
      .references(() => legalArticle.id, { onDelete: 'cascade' }),
    level: text('level').notNull().default('N0'),
    flags: text('flags').array().notNull().default(sql`'{}'::text[]`),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('article_status_level_idx').on(t.level),
    index('article_status_level_article_idx').on(t.level, t.articleId),
  ],
)

/**
 * Couverture par une formalisation de référence externe (ex. catala-examples d'Inria).
 * Distincte d'`article_status` : couvrir un article ne vaut ★ que si la suite de tests est rejouée.
 */
export const referenceCoverage = pgTable(
  'reference_coverage',
  {
    source: text('source').notNull(), // ex. 'inria/catala-examples'
    sourceCommit: text('source_commit').notNull(),
    legiarti: text('legiarti').notNull(), // tel que cité par la source (peut être une ancienne version)
    file: text('file').notNull(), // chemin dans la source
    line: integer('line'),
    heading: text('heading'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.source, t.legiarti, t.file] }),
    index('reference_coverage_legiarti_idx').on(t.legiarti),
  ],
)

/** Rejeu d'une suite de tests de référence (C0.1) ou de tout harness d'étalonnage. */
export const replicationRun = pgTable('replication_run', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  kind: text('kind').notNull(), // 'C0.1-inria-replay', 'C0.3-blind-af', …
  subject: text('subject').notNull(), // ex. 'catala-examples@<sha>/allocations_familiales'
  catalaVersion: text('catala_version'),
  imageDigest: text('image_digest'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  status: text('status').notNull().default('running'), // running | passed | failed | error
  summary: jsonb('summary').$type<Record<string, unknown>>().notNull().default({}),
  logUrl: text('log_url'),
})

/**
 * Balayage mécanique (C0.2, `@bugdeloi/sweep`) : un lancement des détecteurs déterministes.
 * Distinct de `replication_run` (rejeux de référence) pour ne pas mêler deux natures de contrôle.
 * `stats` contient des dénombrements de candidats **non qualifiés** : le site public ne le lit jamais
 * (il n'affiche que date, détecteurs, périmètre et nombre d'articles contrôlés).
 */
export const sweepRun = pgTable(
  'sweep_run',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    status: text('status').notNull().default('running'), // running | success | failed
    codes: text('codes').array().notNull().default(sql`'{}'::text[]`), // sigles balayés (CGI, CSS, CCH)
    detectors: jsonb('detectors').$type<Record<string, string>>().notNull().default({}), // nom → version
    /** code → date de projection (`legi_state.as_of`) au moment du balayage. */
    asOf: jsonb('as_of').$type<Record<string, string>>().notNull().default({}),
    /** code → { archive, sha256 } : dernier lot DILA appliqué au moment du balayage. */
    archives: jsonb('archives')
      .$type<Record<string, { archive: string; sha256: string }>>()
      .notNull()
      .default({}),
    /** code → nombre de versions en vigueur contrôlées. */
    articlesChecked: jsonb('articles_checked').$type<Record<string, number>>().notNull().default({}),
    stats: jsonb('stats').$type<Record<string, unknown>>().notNull().default({}),
    durationMs: integer('duration_ms'),
    error: text('error'),
  },
  (t) => [index('sweep_run_started_idx').on(t.startedAt)],
)

/** Anomalie (finding). Types et statuts : @bugdeloi/core, définitions AGENTS.md §4.4. */
export const finding = pgTable(
  'finding',
  {
    id: text('id').primaryKey(), // F-2026-0001
    type: text('type').notNull(),
    status: text('status').notNull().default('candidate'),
    claim: text('claim').notNull(),
    legalUnits: text('legal_units').array().notNull().default(sql`'{}'::text[]`),
    certificate: jsonb('certificate').$type<Record<string, unknown>>().notNull(),
    detector: text('detector').notNull(), // nom@version du détecteur
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('finding_type_status_idx').on(t.type, t.status)],
)

/** Journal public append-only : alimente le flux temps réel, les histogrammes et /feed.atom. */
export const event = pgTable(
  'event',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
    type: text('type').notNull(), // ex. 'ingest.finished', 'replication.passed', 'finding.candidate'
    actor: text('actor').notNull(), // 'system:ingest', 'github:<handle>', …
    subject: text('subject'), // id concerné (LEGIARTI, finding, run…)
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index('event_ts_brin').using('brin', t.ts), index('event_type_idx').on(t.type)],
)

/**
 * Observation déposée sans compte sur une fiche. Aucune donnée sur l'auteur : ni nom, ni adresse.
 * Privé : `explanation` et `requestKey`, effacés après 12 mois (scripts/effacer-observations.ts).
 * Le reste est public et contrôlé par programme. Voir docs/notes/observations.md.
 */
export const observation = pgTable(
  'observation',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    findingId: text('finding_id')
      .notNull()
      .references(() => finding.id),
    kind: text('kind').notNull(),
    /** Article et passage : facultatifs pour un problème de rejeu, présents sinon. */
    articleId: text('article_id'),
    /** Début de la version citée, relevé dans LEGI. */
    versionStart: date('version_start'),
    /** Date de contrôle du constat, et sa provenance : jamais la date d'enregistrement. */
    checkedOn: date('checked_on'),
    checkedFrom: text('checked_from', { enum: ['certificat', 'inconnue'] }).notNull(),
    /** Version signalée en vigueur par LEGI à `checkedOn`. Null : non déterminé. */
    inForce: boolean('in_force'),
    /** sha256 du texte LEGI lu au dépôt : dit si cette version a changé depuis. */
    textSha256: text('text_sha256'),
    /** Passage recopié depuis `legal_article.content_text`. */
    passage: text('passage'),
    explanation: text('explanation'),
    /** Accord donné avant l'envoi pour que des modèles d'IA lisent l'explication. */
    aiConsent: boolean('ai_consent').notNull().default(false),
    /** Suite donnée à l'accord, à la réception : examen programmé, ou raison de ne pas le programmer. */
    reviewSlot: text('review_slot', { enum: REVIEW_SLOTS }),
    /** Énoncé et preuve du constat contesté, au moment du dépôt. */
    claimSha256: text('claim_sha256'),
    proofSha256: text('proof_sha256'),
    /** Clé aléatoire du navigateur : un renvoi du même envoi garde son numéro. Sans lien avec le contenu. */
    requestKey: text('request_key'),
    state: text('state', { enum: ['recue', 'examinee'] })
      .notNull()
      .default('recue'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('observation_finding_idx').on(t.findingId, t.id),
    index('observation_created_idx').on(t.createdAt),
    uniqueIndex('observation_request_key_uq').on(t.requestKey),
  ],
)

/**
 * Examen quotidien d'une observation (scripts/examiner-observations.ts). Valeurs de listes fermées et passages
 * relus dans LEGI : aucun texte écrit par un modèle. `outcome` nul : pas encore de réponse.
 */
export const observationReview = pgTable('observation_review', {
  observationId: bigint('observation_id', { mode: 'number' })
    .primaryKey()
    .references(() => observation.id),
  attempts: integer('attempts').notNull().default(0),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
  /** Fin sans examen : un texte lu a changé. */
  closed: text('closed', { enum: REVIEW_CLOSURES }),
  /** Cause fermée du dernier essai sans réponse. */
  lastFailure: text('last_failure', { enum: REVIEW_FAILURES }),
  outcome: text('outcome', { enum: REVIEW_OUTCOMES }),
  reason: text('reason'),
  /** Objection déjà essayée que les deux familles ont désignée, recopiée du contrôle indépendant. */
  objection: jsonb('objection').$type<{ hypothese: string; resultat: string }>(),
  passages: jsonb('passages').$type<{ article: string; passage: string }[]>().notNull().default([]),
  families: text('families').array().notNull().default(sql`'{}'::text[]`),
  /** Un essai par entrée : consigne, empreintes envoyées, avis structuré de chaque famille. Non publié, sans texte libre. */
  runs: jsonb('runs').$type<Record<string, unknown>[]>().notNull().default([]),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
})

/** Clé de dédoublonnage pour les findings détectés automatiquement. */
export const findingFingerprint = pgTable(
  'finding_fingerprint',
  {
    fingerprint: text('fingerprint').notNull(),
    findingId: text('finding_id')
      .notNull()
      .references(() => finding.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('finding_fingerprint_uq').on(t.fingerprint)],
)

export const DESK_ROLES = [
  'analyst',
  'translate',
  'oracle',
  'redteam',
  'backtranslate',
  'judge',
  'doctrine',
  'reduce',
] as const

export const DESK_FAMILIES = [
  'anthropic',
  'openai',
  'google',
  'mistral',
  'meta',
  'deepseek',
  'qwen',
  'local-autre',
  'humain',
] as const

export const DESK_RELEASE_REASONS = [
  'submitted',
  'text_mismatch',
  'ambiguous_text',
  'missing_dependency',
  'interface_too_weak',
  'needs_reduction',
  'out_of_time',
  'other',
] as const

/** Article lié à une analyse, en extrait ; une projection ne remplace jamais la version citée. */
export interface ArticleLie {
  legiarti: string
  num: string
  code: string
  dateDebut: string | null
  sha256: string
  texte: string
  /** `cite` : l'article y renvoie. `voisin` : un article de la même section renvoie à lui. */
  lien: 'cite' | 'voisin'
  /** Cible effective du lien LEGI lorsqu'elle diffère de l'extrait, notamment une projection. */
  vise?: string
  dateFin?: string | null
  enVigueur?: boolean | null
  integriteIncertaine?: boolean
  /** Cible officielle non chargée : aucune empreinte ni aucun extrait disponible. */
  cibleNonChargee?: boolean
  /** Identifiant officiel non chargé ; l'extrait est l'article de même code et même numéro, seul en vigueur sur toute la version lue. */
  parCodeEtNumero?: string
  /** Présent uniquement pour un autre texte de même numéro ; pas nécessairement la même lignée. */
  projection?: 'meme_lignee' | 'identite_incertaine'
}

/** Uniquement les métadonnées du bail qui vient de rendre un travail (pas celles du texte recopié). */
export interface WorkTelemetry {
  reasoning: ReasoningLevel
  /** Pseudo du déposant, y compris celui qui a seulement relu le texte d’un autre auteur. */
  actorHandle?: string
  /** Total USD rapporté par le client pour ce bail, en millionièmes ; absent si non mesuré. */
  costMicros?: number
  /** Empreinte de l'interface effectivement remise et cycle de reprise, si connus. */
  contract?: string
  cycle?: string
  /** Reprise d’un article publié, même si le programme doit être réécrit avant les tests aveugles. */
  rework?: boolean
  /** Ancien rôle explicitement demandé, pour reprendre une réponse perdue sans changer de profil. */
  requestedRole?: 'analyst' | 'translate'
  requestedTri?: boolean
  /** Un classement sans calcul écrit directement une fiche (step=lecture). */
  classified?: boolean
}

export type DeskLeaseContext = {
  session: string
  model: string
  reasoning?: ReasoningLevel
  /** Motif du choix automatique, maintenu si la réponse de prise est perdue. */
  recommendation?: string
  directives: number[]
  refusals: number
  /** Empreinte de l'interface remise pour une traduction : une fiche v2 arrivée entre-temps annule le dépôt. */
  contrat?: string
  /** Travail demandé par l'agent. */
  role?: 'analyst' | 'translate'
  /** Classement seul demandé explicitement ; false pour les nouveaux baux de rédaction. */
  tri?: boolean
  /** Pseudo déclaré d'un dépôt reçu par /api/traductions, sans compte. */
  origine?: string
}

export type DeskTaskPayload = {
  node: string
  legal_units: {
    legiarti: string
    date_debut: string
    date_fin: string | null
    text: string
    text_sha256: string
    source_url: string
  }[]
  interface: string | null
  /** Nom du module Catala cible (`> Module ...`) pour les tâches `oracle`, ou `null` si inclusion sans module. */
  module?: string | null
  context_pack: {
    objective: string
    code_title: string
    article_number: string | null
    /** Note officielle LEGI de la version (absente quand l'article n'en a pas). */
    nota?: string
    /** Chemin hiérarchique des sections Légifrance, du livre à la section parente (absent si vide). */
    section_path?: string[]
    /** Autres versions LEGI du même article, par date de début (absent des tâches créées avant le 27/11/2026). */
    other_versions?: {
      legiarti: string
      date_debut: string | null
      date_fin: string | null
      source_url: string
    }[]
  }
  blind_to: string[]
  allowed_paths: string[]
  /** Tâche `analyst` qui remplace une fiche fusionnée : version à écrire et défaut à corriger. */
  /** Extraits joints au premier agent, gardés pour toutes les étapes d'une même fiche. */
  lies?: ArticleLie[]
  /** `publie` : motif écrit dans la fiche quand `motif` est un signalement non vérifié, réservé au rédacteur. */
  /** `exclusion` : relecture d'un ancien classement hors périmètre. Un petit modèle peut la commencer. */
  revision?: { version: number; motif: string; publie?: string; exclusion?: boolean }
  /** Traduction suspendue : version minimale à servir avant de rouvrir, même si une version intermédiaire arrive. */
  revisionAttendue?: number
  /**
   * Tâche `translate` dont l'article est déjà publié : la nouvelle traduction remplace l'ancienne. `depuis` : date de la
   * réouverture ; les dépôts antérieurs sont clos. `base` : empreinte du fichier publié dont la reprise est partie, écrite
   * par le guichet ; l'intégrateur ne remplace que ce fichier-là.
   */
  retraduction?: { motif?: string; depuis?: string; base?: string }
}

/** Une ligne par tâche et au plus un bail actif. Le client seul reçoit l'identifiant brut du bail. */
export const deskTask = pgTable(
  'desk_task',
  {
    id: text('id').primaryKey(),
    role: text('role', { enum: DESK_ROLES }).notNull(),
    payload: jsonb('payload').$type<DeskTaskPayload>().notNull(),
    leaseDigest: text('lease_digest').unique(),
    leaseHandle: text('lease_handle'),
    leaseFamily: text('lease_family', { enum: DESK_FAMILIES }),
    leaseStartedAt: timestamp('lease_started_at', { withTimezone: true }),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    releaseReason: text('release_reason', { enum: DESK_RELEASE_REASONS }),
    /** Empreinte du dernier bail rendu « submitted » : un dépôt rejoué sous ce jeton est confirmé, pas refusé. */
    submittedLeaseDigest: text('submitted_lease_digest'),
    /** Dernière prise ou libération : une tâche rendue ou abandonnée repasse après les autres, sans quitter le stock. */
    touchedAt: timestamp('touched_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** Au-dessus de 0 : suite d'un travail commencé (rédaction, critique, correction), servie par le guichet MCP seul. */
    priority: integer('priority').notNull().default(0),
    /** Session, modèle et consignes du bail en cours (guichet MCP). */
    leaseContext: jsonb('lease_context').$type<DeskLeaseContext>(),
  },
  (t) => [
    index('desk_task_session_idx')
      .on(sql`(${t.leaseContext}->>'session')`)
      .where(sql`${t.leaseDigest} is not null`),
    index('desk_task_priority_idx')
      .on(t.role, t.priority.desc(), t.touchedAt, t.id)
      .where(sql`${t.completedAt} is null and ${t.priority} > 0`),
    // Ordre de distribution : jamais prises d'abord, puis la prise ou libération la plus ancienne.
    index('desk_task_open_idx')
      .on(t.role, t.touchedAt.asc().nullsFirst(), t.id)
      .where(sql`${t.completedAt} is null`),
    // Filtre anti-doublon par article dans `newDeskTaskFilter` (sans cet index, l'anti-join sur
    // `payload->>'node'` dégénère en Nested Loop + Seq Scan sur `desk_task` et dépasse le timeout).
    index('desk_task_role_node_idx').on(t.role, sql`(${t.payload}->>'node')`),
    // Rejeu d'un dépôt (reprise d'un lot) : recherche par empreinte du jeton rendu « submitted ».
    index('desk_task_submitted_lease_idx')
      .on(t.submittedLeaseDigest)
      .where(sql`${t.submittedLeaseDigest} is not null`),
  ],
)

/** Suite d'un dépôt : lecture en attente d'une seconde, fiche en attente d'un critique, texte retenu, texte écarté, puis parcours dans une PR. */
export const SUBMISSION_STATUSES = [
  'lecture',
  'a_critiquer',
  'retenue',
  'ecartee',
  'en_pr',
  'integree',
  'refusee',
] as const

/**
 * Étape faite par un dépôt. `approbation` est la copie d'un texte qu'un relecteur a validé sans rien changer : son
 * auteur garde `model`, et le relecteur est dans `reviewerModel`.
 */
export const WORK_STEPS = [
  'tri',
  'lecture',
  'seconde_lecture',
  'arbitrage',
  'critique',
  'correction',
  'revision',
  'traduction',
  'tests',
  'approbation',
] as const

/** Dépôts du guichet MCP. Le serveur écrit le fichier ; l'intégrateur le porte dans une PR. */
export const workSubmission = pgTable(
  'work_submission',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    taskId: text('task_id').notNull(),
    role: text('role', { enum: DESK_ROLES }).notNull(),
    node: text('node').notNull(),
    textSha256: text('text_sha256').notNull(),
    session: text('session').notNull(),
    handle: text('handle').notNull(),
    family: text('family', { enum: DESK_FAMILIES }).notNull(),
    model: text('model').notNull(),
    /** `null` : dépôt antérieur au relevé des étapes, que la reprise n'a pas pu classer. */
    step: text('step', { enum: WORK_STEPS }),
    reviewerFamily: text('reviewer_family', { enum: DESK_FAMILIES }),
    reviewerModel: text('reviewer_model'),
    status: text('status', { enum: SUBMISSION_STATUSES }).notNull(),
    form: jsonb('form').notNull(),
    path: text('path').notNull(),
    content: text('content').notNull(),
    /** Écarts entre les lectures, tranchés par l'arbitre. */
    divergences: jsonb('divergences').$type<string[]>().notNull().default([]),
    directives: jsonb('directives').$type<number[]>().notNull().default([]),
    refusals: integer('refusals').notNull().default(0),
    /** Passages de critique déjà faits sur cette version. */
    reviewRound: integer('review_round').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    prNumber: integer('pr_number'),
    /** Fusion constatée par l'intégrateur. `null` : pas encore fusionné, ou fusionné avant ce relevé. */
    integratedAt: timestamp('integrated_at', { withTimezone: true }),
    /** Branche du train, écrite avant tout envoi à GitHub : elle permet de reprendre un passage interrompu. */
    train: text('train'),
    /** Empreinte du bail : un dépôt rejoué après une réponse perdue est reconnu. */
    leaseDigest: text('lease_digest'),
    note: text('note'),
    /** Null pour les anciens dépôts et les clients qui n’avaient pas encore cette instrumentation. */
    telemetry: jsonb('telemetry').$type<WorkTelemetry>(),
  },
  (t) => [
    index('work_submission_task_idx').on(t.taskId),
    index('work_submission_session_idx').on(t.session),
    index('work_submission_status_idx').on(t.status, t.id),
    index('work_submission_lease_idx').on(t.leaseDigest),
    index('work_submission_train_idx').on(t.train),
  ],
)

/** Reçus privés et immuables des dépôts/rendus avec clé d'idempotence. Aucune capacité brute persistée. */
export const workReceipt = pgTable('work_receipt', {
  id: text('id').primaryKey(),
  leaseDigest: text('lease_digest').notNull(),
  fingerprint: text('fingerprint').notNull(),
  verdict: jsonb('verdict').notNull(),
  /** Remise suivante scellée (AES-GCM), dans la même transaction que le nouveau bail. */
  continuation: text('continuation'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Registre des erreurs : un refus du guichet ou une remarque de relecture, sous un code stable. Append-only. */
export const workError = pgTable(
  'work_error',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
    source: text('source', { enum: ['guichet', 'relecture', 'ci'] }).notNull(),
    taskId: text('task_id').notNull(),
    role: text('role', { enum: DESK_ROLES }).notNull(),
    session: text('session'),
    model: text('model'),
    code: text('code').notNull(),
    message: text('message').notNull(),
    directives: jsonb('directives').$type<number[]>().notNull().default([]),
  },
  (t) => [index('work_error_code_idx').on(t.code, t.ts), index('work_error_task_idx').on(t.taskId)],
)

/** Consignes courtes jointes aux tâches concernées. « essai » : donnée à la moitié des tâches, pour la mesurer. */
export const directive = pgTable('directive', {
  id: serial('id').primaryKey(),
  /** Code d'erreur que la consigne doit faire baisser. */
  code: text('code').notNull(),
  body: text('body').notNull(),
  role: text('role', { enum: DESK_ROLES }).notNull(),
  /** Expression régulière sur le texte de l'article ; nulle : toutes les tâches du rôle. */
  pattern: text('pattern'),
  status: text('status', { enum: ['essai', 'active', 'retiree'] }).notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Piste du noyau, isolée des fiches et des trains. Une ligne par bail, y compris les abandons. */
export const kernelProposal = pgTable(
  'kernel_proposal',
  {
    digest: text('digest').primaryKey(),
    article: text('article').notNull(),
    hash: text('hash').notNull(),
    abstention: text('abstention').notNull(),
    family: text('family').notNull(),
    model: text('model').notNull(),
    session: text('session').notNull(),
    author: text('author').notNull(),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    form: jsonb('form'),
    outcome: text('outcome'),
    reason: text('reason'),
    /** Anciennes propositions sans mesure de durée ou profil : null, aucune estimation. */
    startedAt: timestamp('started_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    telemetry: jsonb('telemetry').$type<WorkTelemetry>(),
  },
  (t) => [index('kernel_proposal_article').on(t.article), index('kernel_proposal_session').on(t.session)],
)
