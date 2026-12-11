import type { FindingSignal, FindingType } from '@bugdeloi/core/findings'

/** Une version d'article (un LEGIARTI). Le contenu n'est chargé que pour les versions en vigueur. */
export interface Version {
  id: string
  textId: string
  /** Sigle du code (CGI, CSS, CCH). */
  code: string
  num: string | null
  /** Article rattaché à une annexe réglementaire du CGI. */
  /** null si le rattachement au sein du CGI est inconnu. */
  cgiAnnex?: boolean | null
  etat: string | null
  dateDebut: string | null
  dateFin: string | null
  /** Bloc VERSIONS de cette version : incomplet pour les anciennes versions (voir docs/notes/sweep.md). */
  versionIds: string[]
  textSha256: string
  inForce: boolean
  /** Texte normalisé (`normalizeLegalText`) — celui dont l'empreinte est `textSha256`. */
  contentText: string
  /** Vue de citation quand un saut HTML avec attributs joint deux mots dans contentText. */
  citationText?: string
  /** Alinéas (un par `<p>`), guillemets « » conservés. Vide hors vigueur. */
  paragraphs: string[]
  /** Segments supplémentaires quand une balise br LEGI porte des attributs. */
  paragraphsWithBreaks?: string[]
  /** Lecture complémentaire des marqueurs immédiatement après un tableau LEGI. */
  paragraphsAfterTables?: string[]
  /** Alinéas pour la lecture des phrases, avec les segments br internes à un p regroupés. */
  sentenceParagraphs?: Array<string | string[]>
}

/** Un article au sens juridique : ensemble des versions reliées entre elles par les blocs VERSIONS. */
export interface Lineage {
  /** Plus petit LEGIARTI du groupe (stable). */
  id: string
  textId: string
  code: string
  /** Versions connues en base, de la plus ancienne à la plus récente. */
  versions: Version[]
  /** Numéros normalisés portés par les versions. */
  nums: string[]
  inForce: Version[]
  /** Au moins une version commence après la date de projection (et n'est pas exclue par son état). */
  upcoming: boolean
  /** Dernière version connue (date de début la plus récente) : donne le « sous-type » de mort. */
  last: Version
}

export interface LinkRow {
  articleId: string
  typeLien: string
  sens: string
  targetId: string | null
  targetCid: string | null
  targetNum: string | null
  targetNature: string | null
  label: string | null
}

export interface CodeState {
  textId: string
  code: string
  title: string
  asOf: string
  archive: string
  archiveSha256: string
  /** `xmin` de la ligne `legi_state` au chargement : toute écriture ultérieure de l'ingestion le change. */
  rowVersion?: string
}

export interface SweepContext {
  codes: CodeState[]
  versions: Map<string, Version>
  lineageOf: Map<string, Lineage>
  lineages: Lineage[]
  /** Clé `<LEGITEXT>|<numéro normalisé>` → lignées portant ce numéro (une version suffit). */
  lineagesByNum: Map<string, Lineage[]>
  /** Versions en vigueur, avec contenu. */
  inForce: Version[]
  /** Liens `CITATION` de sens `source` (l'article cite la cible), par version en vigueur. */
  citations: Map<string, LinkRow[]>
  /** Liens de fin de vie (ABROGE, TRANSFERE, DEPLACE, PERIME, DISJOINT, …) par version. */
  endOfLife: Map<string, LinkRow[]>
  /** Liens réglementaires TNC hors CITATION (APPLICATION, VIST, TXT_SOURCE, SPEC_APPLI), chargés dans le même instantané. */
  tncRegulatoryLinks?: Map<string, LinkRow[]>
}

/** Un candidat produit par un détecteur, avant insertion. */
export interface Candidate {
  type: FindingType
  subtype: string
  /** Composants stables de l'empreinte (la version du détecteur n'en fait pas partie). */
  fingerprintParts: string[]
  claim: string
  /** `LEGIARTI…@<date de début>` */
  legalUnits: string[]
  /** Version en vigueur dans laquelle l'anomalie est lue : sert au rejeu. */
  sourceId: string
  /** Force de l'indice (AGENTS.md §4.4) : un constat faible est publié avec son libellé, jamais écarté. */
  signal?: FindingSignal
  /** Tout ce qui est déterministe : recalculable depuis la base. Hachée pour le rejeu. */
  proof: Record<string, unknown>
  certificateDetails?: {
    pinned?: Record<string, unknown>
    comparaisons?: Record<string, unknown>
  }
}

export interface ScanOptions {
  /** Restreint le balayage à ces versions (rejeu). */
  only?: ReadonlySet<string>
  /** Restreint aux articles de ces codes (sigles). Les cibles restent résolues dans tous les codes. */
  codes?: ReadonlySet<string>
  /** Recalcule sans cache (rejeu d'un détecteur qui exécute du code). */
  fresh?: boolean
}

export interface ScanResult {
  candidates: Candidate[]
  /** Dénombrements propres au détecteur (couverture, exclusions…). */
  stats: Record<string, number | Record<string, number>>
  /** Constats qui ne sont pas des findings (jamais insérés en base), p. ex. écarts lien LEGI / texte. */
  notes?: Record<string, Array<Record<string, unknown>>>
  /** Sources que l'exécution n'a pas entièrement couvertes : un rejeu sans correspondance n'y conclut rien. */
  incomplete?: string[]
  /**
   * Sources que l'exécution a entièrement couvertes, quand le détecteur ne lit pas toutes les versions en
   * vigueur (traductions Catala). Absent : toutes les sources des codes demandés sont couvertes. Un finding
   * dont la source n'y figure pas n'est ni retiré ni jugé introuvable.
   */
  covered?: string[]
}

export interface Detector {
  name: string
  version: string
  /** Famille d'empreinte : stable d'une version à l'autre du détecteur. */
  family: string
  types: FindingType[]
  describe: string
  /** Lancé seulement s'il est nommé dans `--detectors` (exécution longue en sandbox). */
  onDemand?: boolean
  /** Étape asynchrone préalable (exécution en sandbox) ; son résultat est passé à `scan`. */
  prepare?(ctx: SweepContext, options?: ScanOptions): Promise<unknown>
  scan(ctx: SweepContext, options?: ScanOptions, prepared?: unknown): ScanResult
}

/** Exécute un détecteur, avec son étape préalable s'il en a une. */
export async function runDetector(
  detector: Detector,
  ctx: SweepContext,
  options?: ScanOptions,
): Promise<ScanResult> {
  const prepared = detector.prepare ? await detector.prepare(ctx, options) : undefined
  return detector.scan(ctx, options, prepared)
}

export const detectorId = (d: Pick<Detector, 'name' | 'version'>) => `${d.name}@${d.version}`
