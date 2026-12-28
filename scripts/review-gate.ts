#!/usr/bin/env bun
/**
 * Garde de relecture : CodeRabbit pour les contrôles, revue indépendante pour le reste.
 *
 *   bun scripts/review-gate.ts
 *
 * « DRY_RUN=true » affiche les verdicts sans rien écrire.
 *
 * Exécuté par `.github/workflows/review-gate.yml` depuis la branche principale : le code d'une PR n'est
 * jamais exécuté. Pour chaque PR ouverte, le script
 * 1. publie le statut `coderabbit-gate` (exigé par la protection de branche) ;
 * 2. arme la fusion automatique d'une PR admise qui n'ajoute que des fichiers du corpus, si `POLICY` le permet ;
 *    sinon retire celle qu'il avait armée.
 *
 * « --request-reviews » fait seulement une autre tâche : redemander la revue (« @coderabbitai review ») d'un
 * commit non relu (limite horaire, pause ou panne), une PR par passage. CodeRabbit ignore les demandes des
 * robots : ce mode tourne sous le compte du mainteneur, par une minuterie locale
 * (`infra/systemd/bugdeloi-review-requests.*`).
 */

export const GATE_CONTEXT = 'coderabbit-gate'
const REVIEWER = 'coderabbitai'
const REVIEWER_APP_ID = 347564
const ACTIONS_APP_ID = 15368
/** Seule branche protégée : les fusions sans humain n'ont lieu que vers elle. */
const PROTECTED_BRANCH = 'main'
const REQUEST = '@coderabbitai review'
/** Délai laissé à la revue automatique d'un commit, puis entre deux demandes pour une même PR. */
const GRACE_MS = 10 * 60_000
const RETRY_MS = 20 * 60_000

/** Règles de la garde que le mainteneur peut suspendre sans retirer leur code ni la configuration de CodeRabbit. */
export interface Policy {
  /** CodeRabbit relit les PR de contrôle ; sinon elles exigent la revue indépendante. */
  coderabbit: boolean
  /** Une PR du corpus seul exige une revue consignée (statut `bugdeloi/local-review` ou approbation). */
  corpusReview: boolean
  /** Une PR de documentation ou de mesures (`SANS_RISQUE`) exige une revue consignée. */
  lowRiskReview: boolean
  /** Le robot arme la fusion automatique des PR admises qui n'ajoutent que des fichiers du corpus. */
  autoMergeCorpus: boolean
  /** Le robot arme la fusion automatique d'une PR admise, relue par une autre famille et sans garde-fou modifié. */
  autoMergeReviewed: boolean
}

/** Règles d'avant le 14/12/2026 : il suffit de les remettre dans `POLICY` pour les réactiver. */
export const PREVIOUS_POLICY: Policy = {
  coderabbit: true,
  corpusReview: true,
  lowRiskReview: true,
  autoMergeCorpus: true,
  autoMergeReviewed: false,
}

/**
 * Règles en vigueur (décisions du mainteneur des 14, 26 et 28/12/2026) : CodeRabbit en pause, sa configuration gardée ;
 * les PR du corpus seul passent la garde sans revue. La CI fusionne seule quand toutes les conditions sont réunies : revue
 * d'une autre famille consignée sur le commit, contrôles exigés verts, fils clos. Sans cette revue, la fusion reste à la
 * main. Les PR qui touchent aux garde-fous ou aux contrôles exigent une revue indépendante et restent fusionnées à la main.
 * Changer cette constante modifie un garde-fou : la PR reste soumise à cette revue.
 */
export const POLICY: Policy = {
  coderabbit: false,
  corpusReview: false,
  lowRiskReview: false,
  autoMergeCorpus: false,
  autoMergeReviewed: true,
}

export interface PullState {
  id: string
  number: number
  isDraft: boolean
  /** Branche source : une réception publique ne peut jamais être fusionnée, même sortie du brouillon. */
  branch?: string
  head: string
  headDate: string
  /** Branche visée. */
  base: string
  /** Le contrôle « corpus-check » a réussi sur ce commit. */
  corpusPassed: boolean
  /** Qui a armé la fusion automatique, s'il y en a une. */
  autoMergeBy: string | null
  /** Fichiers de la PR ; « previousPath » est l'ancien chemin d'un fichier renommé. */
  files: { path: string; previousPath?: string; status: string; mode?: string }[]
  changedFiles: number
  contribution?: { author: string; messages: string[] | null }
  reviews: {
    peerFamily?: string
    /** Famille consignée par la dernière ligne « BugDeLoi-Local-Review: <famille> » d'une revue jamais modifiée. */
    localLine?: string
    /** La revue a un texte : une réponse dans un fil n'en a pas. */
    written?: boolean
    author: string
    bot: boolean
    state: string
    commit: string | null
    submittedAt: string
  }[]
  /**
   * Statuts du contexte `bugdeloi/local-review` posés sur le commit jugé, dans un ordre quelconque. Absent : aucun
   * statut lu.
   */
  localStatuses?: {
    state: string
    description: string | null
    author: string
    bot: boolean
    createdAt: string
  }[]
  /** Statuts du contexte `bugdeloi/noyau-auto` : le programme de suivi y signe le commit qu'il a engendré. */
  generatedStatuses?: PullState['localStatuses']
  threads: { openedBy: string; resolved: boolean; resolvedBy: string | null }[]
  /** Commentaires et corps de revue, avec leurs versions antérieures. */
  comments: { author: string; bodies: string[]; createdAt: string }[]
  deletedComments: { author: string }[]
  /** Contrôle « CodeRabbit » du commit courant. */
  check: { status: string; title: string } | null
  /** Une liste n'a pas pu être lue en entier. */
  truncated: boolean
}

export interface Verdict {
  state: 'success' | 'pending' | 'failure'
  reason: string
}

const isReviewer = (login: string | null) => login?.replace(/\[bot\]$/, '') === REVIEWER

/** Fichiers qui règlent la relecture elle-même : la tête d'une PR peut changer ses propres règles. */
export function isGuardFile(path: string): boolean {
  return (
    path === '.coderabbit.yaml' ||
    path === '.coderabbit.yml' ||
    path.startsWith('.github/') ||
    path.startsWith('scripts/review-gate')
  )
}

// La minuterie utilise une copie autonome. Un test impose la même liste dans .coderabbit.yaml.
export const VERIFICATION_PATHS = [
  '.coderabbit.yaml',
  '.coderabbit.yml',
  '.github/**',
  'AGENTS.md',
  'docs/notes/review-gate.md',
  'docs/agents/**',
  'docs/review/**',
  'apps/web/src/lib/join-text.ts',
  'apps/web/src/routes/join.txt/**',
  'apps/web/src/lib/server/text-check*.ts',
  'apps/web/src/lib/server/interfaces*.ts',
  'apps/web/src/lib/server/c03-verifications*.ts',
  'scripts/review-*',
  'scripts/check-*',
  'scripts/noyau*.ts',
  'scripts/audit-*',
  'scripts/corpus-sheet.ts',
  'scripts/*-corpus.ts',
  'scripts/run-n4.ts',
  'scripts/lib/**',
  'scripts/impeccable-*',
  'scripts/smoke-web.ts',
  'tools/bdl.*',
  'tools/stage-corpus.sh',
  'packages/core/**',
  'packages/noyau/**',
  'packages/compilateur/**',
  'packages/runner/**',
  'packages/compare/**',
  'packages/sweep/**',
  'replications/**',
  'infra/catala/**',
  'infra/mlang/**',
  'infra/systemd/bugdeloi-review-*',
  'infra/systemd/bugdeloi-guidance.*',
  'infra/systemd/bugdeloi-noyau.*',
  'corpus/README.md',
  'corpus/CATALA.md',
  'corpus/clerk.toml',
  'corpus/interfaces/**',
  'package.json',
  'bun.lock',
  'biome.json',
  'tsconfig.base.json',
]
const checks = VERIFICATION_PATHS.map((pattern) => new Bun.Glob(pattern))

/**
 * Notes de travail que rien ne consomme (décision du mainteneur du 26/12/2026) : ni le site, ni un contrôle, ni une preuve, ni les
 * consignes des agents. Liste nominative, car un dossier entier laisserait passer un test exécuté par la CI, un verdict publié par le
 * site ou un critère de preuve. Un test refuse toute note que le code ou les consignes se mettent à citer. La CI reste exigée.
 */
export const SANS_RISQUE: readonly string[] = [
  'docs/notes/audit-antigravity-2026-12-26.md',
  'docs/notes/ci.md',
  'docs/notes/eclairage-croisement-et-colonnes.md',
  'docs/notes/freins-production-taches.md',
  'docs/notes/lecons-usine-locale.md',
  'docs/notes/page-impact.md',
  'docs/notes/parlement.md',
  'docs/notes/web.md',
]

/** Seule passe la modification d'un fichier ordinaire de la liste : ni ajout, ni renommage, ni lien, ni fichier exécutable. */
export function lowRisk(pull: PullState): boolean {
  return (
    pull.files.length > 0 &&
    pull.files.every(
      (f) =>
        SANS_RISQUE.includes(f.path) &&
        f.previousPath === undefined &&
        f.status === 'modified' &&
        f.mode === '100644',
    )
  )
}

export function requiresCodeRabbit(pull: PullState): boolean {
  const matches = (path: string) => isGuardFile(path) || checks.some((glob) => glob.match(path))
  return pull.files.some((file) => matches(file.path) || (!!file.previousPath && matches(file.previousPath)))
}

// Ajouter un relecteur exige une revue indépendante du garde-fou sur main.
const TRUSTED = new Set(['theonaciri'])
const FAMILY = /^(anthropic|openai|google|mistral|meta|deepseek|qwen|local-autre|humain)$/
/**
 * Familles qui peuvent consigner la revue locale d'une PR du corpus qu'elles ont seulement corrigée
 * (décision du mainteneur du 14/12/2026). La garde tourne depuis main : une PR ne peut pas étendre
 * cette liste pour elle-même, et la changer passe par la revue requise d'une autre famille.
 */
export const SELF_CORRECTION_FAMILIES: readonly string[] = ['anthropic']
const CORRECTION_ROLE = /^BugDeLoi-Role:\s*correction\s*$/im

/**
 * Statut de commit par lequel une revue locale se consigne, sans message dans la conversation de la PR. C'est la
 * seule forme admise (décision du mainteneur du 14/12/2026) : une revue GitHub qui porte la même ligne ne vaut
 * rien.
 */
export const LOCAL_REVIEW_CONTEXT = 'bugdeloi/local-review'

/** Signature d'un commit engendré par `scripts/noyau-auto.ts`, depuis le compte d'un mainteneur. */
export const GENERATED_CONTEXT = 'bugdeloi/noyau-auto'

/** Décision retenue par la garde ; « localFamily » ne vient que d'un statut `bugdeloi/local-review`. */
type Decision = PullState['reviews'][number] & { localFamily?: string }

/**
 * Revue locale consignée par un statut de commit du contexte `bugdeloi/local-review`. Seul compte le plus récent
 * statut de ce contexte : un statut posé après, quel que soit son état, retire le précédent, et deux statuts du
 * même instant ne valent rien. Il doit réussir, venir d'un compte de personne et porter pour toute description
 * `BugDeLoi-Local-Review: <famille>`. Il vaut alors une décision de son auteur sur le commit jugé, et les
 * autres conditions de la garde (auteur de confiance, règles de famille, correctifs seuls, fils clos)
 * s'appliquent comme aux revues. Un statut ne se modifie pas : il n'a pas d'historique à contrôler.
 */
export function localStatusReview(pull: PullState): Decision | undefined {
  const [last, previous] = [...(pull.localStatuses ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )
  const status = previous?.createdAt === last?.createdAt ? undefined : last
  if (status?.state !== 'success' || status.bot || !status.author) return undefined
  const family = /^BugDeLoi-Local-Review: ([a-z-]+)$/.exec(status.description ?? '')?.[1]
  if (!family) return undefined
  return {
    localFamily: family,
    author: status.author,
    bot: false,
    state: 'COMMENTED',
    commit: pull.head,
    submittedAt: status.createdAt,
  }
}

/** Famille déclarée par un message de commit, ou null si la ligne manque, est répétée ou inconnue. */
function declaredFamily(message: string): string | null {
  const lines = message.split(/\r?\n/).filter((line) => /^BugDeLoi-Family:/i.test(line))
  const family = lines[0]?.slice('BugDeLoi-Family:'.length).trim()
  return lines.length === 1 && family && FAMILY.test(family) ? family : null
}

/**
 * Vrai si la famille du relecteur n'a fait que corriger une PR du corpus écrite par une autre famille :
 * chacun de ses commits porte « BugDeLoi-Role: correction », au moins un commit vient d'une autre famille
 * et tous les fichiers relèvent du corpus seul, anciens chemins compris (hors contrôles).
 */
function correctedOnly(pull: PullState, messages: string[], reviewer: string): boolean {
  if (!SELF_CORRECTION_FAMILIES.includes(reviewer)) return false
  if (!corpusOnly(pull)) return false
  let author = false
  for (const message of messages) {
    if (declaredFamily(message) !== reviewer) author = true
    else if (!CORRECTION_ROLE.test(message)) return false
  }
  return author
}

/**
 * Revue locale écrite dans une revue GitHub, pour un relecteur qui peut commenter mais pas poser de statut : seule compte
 * la dernière revue rédigée d'un compte de confiance sur ce commit. Une revue plus récente sans la ligne la retire.
 */
export function localLineReview(pull: PullState): Decision | undefined {
  const redigees = pull.reviews
    .filter((r) => r.written && !r.bot && TRUSTED.has(r.author.toLowerCase()) && r.commit === pull.head)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
  const last = redigees.at(-1)
  const previous = redigees.at(-2)
  if (!last?.localLine || last.state !== 'COMMENTED' || previous?.submittedAt === last.submittedAt)
    return undefined
  return { ...last, localFamily: last.localLine }
}

export function peerApproved(pull: PullState): boolean {
  const info = pull.contribution
  if (!info?.author || !info.messages?.length || pull.threads.some((t) => !t.resolved)) return false
  const messages = info.messages
  const families = new Set<string>()
  for (const message of messages) {
    const family = declaredFamily(message)
    if (!family) return false
    families.add(family)
  }
  const trusted = (r: Decision) => !r.bot && TRUSTED.has(r.author.toLowerCase()) && r.commit === pull.head
  // Les revues GitHub ne portent jamais de revue locale : seul le statut `bugdeloi/local-review` en consigne une.
  const line = localLineReview(pull)
  // Un statut posé sur le commit l'emporte sur la ligne d'une revue : il peut la retirer.
  const status = pull.localStatuses?.length ? localStatusReview(pull) : line
  const decisions: Decision[] = [
    ...pull.reviews
      .filter((r) => trusted(r) && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
      .map(({ peerFamily, author, bot, state, commit, submittedAt }) => ({
        peerFamily,
        author,
        bot,
        state,
        commit,
        submittedAt,
      })),
    ...(status && trusted(status) ? [status] : []),
  ]
  if (
    decisions.some(
      (r) =>
        r.state === 'CHANGES_REQUESTED' &&
        !decisions.some(
          (later) =>
            later.author === r.author && later.state === 'APPROVED' && later.submittedAt > r.submittedAt,
        ),
    )
  )
    return false
  return decisions.some((r) => {
    if (
      decisions.some(
        (other) => other !== r && other.author === r.author && other.submittedAt >= r.submittedAt,
      )
    )
      return false
    // Le mainteneur peut consigner la revue d’un autre modèle depuis son propre compte.
    // Une simple approbation par l’auteur ou une déclaration de revue humaine ne suffit jamais ici.
    if (r.author.toLowerCase() === info.author.toLowerCase()) {
      return (
        r.state === 'COMMENTED' &&
        !!r.localFamily &&
        r.localFamily !== 'humain' &&
        FAMILY.test(r.localFamily) &&
        (!families.has(r.localFamily) || correctedOnly(pull, messages, r.localFamily))
      )
    }
    return (
      r.state === 'APPROVED' &&
      !!r.peerFamily &&
      FAMILY.test(r.peerFamily) &&
      (r.peerFamily === 'humain' || !families.has(r.peerFamily))
    )
  })
}

/**
 * PR du corpus seul : tous ses fichiers, anciens chemins compris, sont sous `corpus/` et aucun ne relève des
 * contrôles (`VERIFICATION_PATHS`, qui couvre par exemple `corpus/README.md` et `corpus/interfaces/`).
 */
export function corpusOnly(pull: PullState): boolean {
  const inCorpus = (path: string) => path.startsWith('corpus/')
  return (
    pull.files.length > 0 &&
    !requiresCodeRabbit(pull) &&
    pull.files.every((f) => inCorpus(f.path) && (f.previousPath === undefined || inCorpus(f.previousPath)))
  )
}

/**
 * PR de certificats engendrée par le programme de suivi : tous ses fichiers, anciens chemins compris, sont sous
 * `certificats/`, et le statut le plus récent du contexte `bugdeloi/noyau-auto`, posé par un compte de confiance, réussit sur
 * ce commit. `corpus-check` recalcule les certificats présents mais ne peut pas dire qu'il en manque : une PR écrite à la main
 * reste donc soumise à la revue. Une demande de changements ou un fil ouvert suspendent l'exemption.
 */
export function generatedCertificates(pull: PullState): boolean {
  const dedans = (path: string) => path.startsWith('certificats/')
  const [last, previous] = [...(pull.generatedStatuses ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )
  return (
    pull.files.length > 0 &&
    pull.files.every((f) => dedans(f.path) && (f.previousPath === undefined || dedans(f.previousPath))) &&
    last?.state === 'success' &&
    last.createdAt !== previous?.createdAt &&
    !last.bot &&
    TRUSTED.has(last.author.toLowerCase()) &&
    pull.threads.every((t) => t.resolved) &&
    !pull.reviews.some((r) => r.state === 'CHANGES_REQUESTED')
  )
}

/** Commande qui obtient une approbation ou clôt des remarques sans que la revue le décide. */
const OVERRIDE = /^\s*@coderabbit(?:ai)?\s+(?:approve|resolve)\b/im

export function evaluate(pull: PullState, policy: Policy = POLICY): Verdict {
  const fail = (reason: string): Verdict => ({ state: 'failure', reason })
  const wait = (reason: string): Verdict => ({ state: 'pending', reason })
  if (
    pull.truncated ||
    !pull.files.length ||
    pull.files.some((f) => f.status === 'renamed' && !f.previousPath) ||
    pull.files.length !== pull.changedFiles
  )
    return fail('PR trop grande pour être contrôlée en entier.')
  if (pull.comments.some((c) => !isReviewer(c.author) && c.bodies.some((body) => OVERRIDE.test(body))))
    return fail('Commande « approve » ou « resolve » adressée à CodeRabbit : ouvrir une nouvelle PR.')
  if (pull.deletedComments.some((c) => !isReviewer(c.author) && c.author !== 'github-actions'))
    return fail('Un commentaire a été supprimé : son contenu ne peut plus être contrôlé.')
  if (pull.threads.some((t) => isReviewer(t.openedBy) && t.resolved && !isReviewer(t.resolvedBy)))
    return fail('Une remarque de CodeRabbit a été close par un autre : la rouvrir.')
  if (pull.branch?.startsWith('reception/'))
    return fail(
      'Proposition publique : seule une PR de train issue des contrôles du guichet peut partir vers main.',
    )
  if (pull.isDraft) return wait('PR en brouillon.')
  if (!policy.corpusReview && corpusOnly(pull)) {
    if (pull.base !== PROTECTED_BRANCH) return wait('La garde vise main.')
    return { state: 'success', reason: 'PR du corpus : vérifiée et fusionnée à la main, sans revue exigée.' }
  }
  if (!policy.lowRiskReview && lowRisk(pull)) {
    if (pull.base !== PROTECTED_BRANCH) return wait('La garde vise main.')
    return { state: 'success', reason: 'Documentation ou mesures seules : CI exigée, sans revue.' }
  }
  if (generatedCertificates(pull)) {
    if (pull.base !== PROTECTED_BRANCH) return wait('La garde vise main.')
    return {
      state: 'success',
      reason: 'Certificats engendrés et signés par le suivi automatique, recalculés par corpus-check.',
    }
  }
  if (!policy.coderabbit || !requiresCodeRabbit(pull)) {
    if (pull.base !== PROTECTED_BRANCH) return wait('La revue indépendante vise main.')
    return peerApproved(pull)
      ? { state: 'success', reason: 'Revue indépendante consignée sur ce commit.' }
      : wait('Revue indépendante attendue sur ce commit. Voir docs/notes/review-gate.md.')
  }
  // CodeRabbit lit la configuration de la branche proposée : elle ne peut se substituer à une revue distincte
  // de la garde elle-même, même lorsque CodeRabbit est réactivé.
  const guarded = pull.files.some(
    (f) => isGuardFile(f.path) || (f.previousPath !== undefined && isGuardFile(f.previousPath)),
  )
  if (guarded && !peerApproved(pull))
    return wait('Garde-fous modifiés : revue indépendante attendue sur ce commit.')
  const decision = pull.reviews
    .filter((r) => r.bot && isReviewer(r.author))
    .filter((r) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .at(-1)
  if (decision?.state === 'APPROVED' && decision.commit === pull.head)
    return { state: 'success', reason: 'Approuvé par CodeRabbit sur ce commit.' }
  if (decision?.state === 'CHANGES_REQUESTED') return wait('CodeRabbit demande des changements.')
  return wait("En attente de l'approbation de CodeRabbit sur ce commit.")
}

/** Vrai si la revue du commit courant manque et qu'il est temps de la redemander. */
export function needsReview(pull: PullState, now: number, policy: Policy = POLICY): boolean {
  if (!policy.coderabbit) return false
  if (pull.isDraft || pull.truncated || pull.files.length !== pull.changedFiles || !requiresCodeRabbit(pull))
    return false
  if (
    pull.reviews.some(
      (r) => r.bot && isReviewer(r.author) && r.commit === pull.head && r.state !== 'COMMENTED',
    )
  )
    return false
  if (pull.check && pull.check.status !== 'completed') return false
  if (now - Date.parse(pull.headDate) < GRACE_MS) return false
  // Revue menée à terme avec des remarques ouvertes : à l'auteur d'agir.
  if (pull.check?.title === 'Review completed' || pull.check?.title === 'Finished') {
    if (pull.threads.some((t) => isReviewer(t.openedBy) && !t.resolved)) return false
  }
  // La demande d'un robot reste sans effet : elle ne retarde pas celle d'un compte.
  return !pull.comments.some(
    (c) =>
      c.author !== 'github-actions' &&
      c.bodies[0]?.trim() === REQUEST &&
      now - Date.parse(c.createdAt) < RETRY_MS,
  )
}

/** La fusion sans revue ne prend que des fichiers nouveaux du corpus. */
export function autoMergeable(pull: PullState): boolean {
  return (
    pull.files.length > 0 &&
    pull.files.length === pull.changedFiles &&
    pull.files.every(
      (f) =>
        f.status === 'added' &&
        ((f.path.startsWith('corpus/') && f.path.endsWith('.catala_fr')) ||
          /^corpus\/analyses\/[^/]+\.md$/.test(f.path)),
    )
  )
}

/**
 * La fusion après revue exige la revue d'une autre famille sur le commit, et ne prend aucun garde-fou ni contrôle : une
 * PR qui change les règles de sa propre fusion reste au mainteneur.
 */
export function reviewedMergeable(pull: PullState): boolean {
  return (
    pull.files.length > 0 &&
    pull.files.length === pull.changedFiles &&
    !requiresCodeRabbit(pull) &&
    peerApproved(pull)
  )
}

/** Une PR telle que la juge un passage. */
export interface Judged {
  id: string
  head: string
  /** Qui a armé la fusion automatique : lu avec la PR, sinon dans la liste des PR ouvertes. */
  autoMergeBy: string | null
  /** Absent si la PR n'a pas pu être lue. */
  pull: PullState | null
  verdict: Verdict
}

/**
 * Fusion sans humain : armée pour une PR admise qui n'ajoute que du corpus, vise la branche protégée et a
 * réussi le contrôle du corpus ; retirée, si le robot l'a armée, dès qu'une condition manque ou que la PR est
 * illisible.
 */
export function mergeAction(
  { autoMergeBy, pull }: Pick<Judged, 'autoMergeBy' | 'pull'>,
  verdict: Verdict,
  policy: Policy = POLICY,
): 'arm' | 'disarm' | 'none' {
  const allowed =
    pull !== null &&
    verdict.state === 'success' &&
    pull.base === PROTECTED_BRANCH &&
    pull.corpusPassed &&
    ((policy.autoMergeCorpus && autoMergeable(pull)) || (policy.autoMergeReviewed && reviewedMergeable(pull)))
  if (robotArmed(autoMergeBy) && !allowed) return 'disarm'
  return allowed && autoMergeBy === null ? 'arm' : 'none'
}

export interface Effects {
  disarm(id: string): Promise<void>
  disarmIfStillRobotOwned(id: string): Promise<void>
  /** keepFailure : un refus déjà publié sur ce commit n'est jamais remplacé (commit hors du passage). */
  publish(head: string, verdict: Verdict, keepFailure?: boolean): Promise<void>
  arm(pull: PullState): Promise<void>
  report(error: unknown): void
  /**
   * Commit de tête actuel de chaque PR ouverte (identifiant de nœud), jugée ou non, relu juste avant de publier.
   * Échoue si la liste ne peut pas être lue en entier.
   */
  openHeads?(): Promise<Map<string, string>>
}

const MOVED: Verdict = {
  state: 'pending',
  reason: 'Une PR a changé de commit pendant le passage ; nouvel essai au prochain passage.',
}

function robotArmed(autoMergeBy: string | null): boolean {
  return autoMergeBy?.replace(/\[bot\]$/, '') === 'github-actions'
}

function gateVerdict(judged: Judged[], head: string, listTruncated: boolean): Verdict {
  const verdict = strictest(judged.filter((j) => j.head === head).map((j) => j.verdict))
  if (listTruncated && verdict.state !== 'failure') {
    return {
      state: 'failure',
      reason: 'Liste des PR ouvertes incomplète ; nouvel essai au prochain passage.',
    }
  }
  return verdict
}

/**
 * Applique un passage : retire d'abord les fusions que le robot ne doit plus porter, puis publie les statuts et
 * arme. Un retrait qui échoue met le commit en échec et fait retirer les autres fusions du robot sur ce commit,
 * avant toute publication. Sur une liste tronquée, les retraits et les statuts bloquants avancent
 * indépendamment. Rien n'est armé sans statut publié.
 */
export async function apply(
  judged: Judged[],
  effects: Effects,
  listTruncated = false,
  policy: Policy = POLICY,
) {
  const stuck = new Set<string>()
  // Commits d'une PR déplacée pendant le passage (rempli avant les retraits, sur une liste complète).
  const moved = new Set<string>()
  const verdictOf = (head: string, incomplete = false): Verdict => {
    if (stuck.has(head))
      return { state: 'failure', reason: 'La fusion armée par le robot n’a pas pu être retirée.' }
    const verdict = gateVerdict(judged, head, incomplete)
    return moved.has(head) && verdict.state !== 'failure' ? MOVED : verdict
  }
  const tried = new Set<Judged>()
  // robotOnly : le propriétaire de la fusion armée est relu avant de la retirer (valeur lue en début de passage
  // possiblement périmée) ; une fusion armée depuis par un mainteneur est laissée intacte.
  const withdraw = async (entries: Judged[], incomplete = false, robotOnly = incomplete) => {
    for (const entry of entries) {
      if (tried.has(entry) || mergeAction(entry, verdictOf(entry.head, incomplete), policy) !== 'disarm')
        continue
      tried.add(entry)
      const disarm = robotOnly ? effects.disarmIfStillRobotOwned : effects.disarm
      await disarm(entry.id).catch((error) => {
        stuck.add(entry.head)
        effects.report(error)
      })
    }
  }
  if (listTruncated) {
    const publishFailures = async () => {
      const published = new Set<string>()
      // Chaque PR peut donner une nouvelle tentative jusqu'à la confirmation du statut du commit.
      for (const { head } of judged) {
        if (published.has(head)) continue
        try {
          await effects.publish(head, gateVerdict(judged, head, true))
          published.add(head)
        } catch (error) {
          effects.report(error)
        }
      }
    }
    const withdrawIncomplete = async () => {
      // Traiter d'abord les retraits que la garde aurait aussi faits avec une liste complète.
      await withdraw(judged)
      await withdraw(judged)
      await withdraw(judged, true)
    }
    await Promise.all([publishFailures(), withdrawIncomplete()])
    return
  }
  // 1. Retraits des refus déjà connus (second tour : les PR vues avant un échec de retrait, sur un commit désormais
  // en échec), puis publication de tous les verdicts bloquants déjà connus (refus et attentes) : la relecture des
  // têtes ne peut pas en faire un succès, elle ne les retarde donc pas (délai de cinq minutes de GitHub Actions).
  await withdraw(judged)
  await withdraw(judged)
  // Une tentative par PR ; la publication finale ne la renouvelle que si le verdict a changé depuis (attente devenue
  // refus après un retrait impossible).
  const published = new Map<Judged, Verdict>()
  for (const entry of judged) {
    const verdict = verdictOf(entry.head)
    if (verdict.state === 'success') continue
    published.set(entry, verdict)
    await effects.publish(entry.head, verdict).catch((error) => effects.report(error))
  }
  // 2. Une PR lue sur un commit puis déplacée avant la publication : son verdict ne compte plus pour aucun des deux
  // commits. Ils passent en attente (un refus reste un refus) et rien n'est armé ; le passage suivant les rejuge.
  // Si la relecture échoue, tous les commits non refusés passent en attente.
  // Une PR non jugée (écartée par un passage ciblé, ou ouverte depuis la liste) qui porte maintenant un commit jugé
  // en partage le verdict sans avoir été lue : ce commit passe aussi en attente.
  const destinations: string[] = []
  // PR non jugées qui portent un commit jugé : une fusion qu'y aurait armée le robot est retirée elle aussi.
  const strays: string[] = []
  if (effects.openHeads) {
    const heads = new Set(judged.map((j) => j.head))
    try {
      const now = await effects.openHeads()
      const judgedIds = new Set(judged.map((j) => j.id))
      for (const j of judged) {
        const current = now.get(j.id)
        if (current === undefined || current === j.head) continue
        moved.add(j.head).add(current)
        if (!heads.has(current) && !destinations.includes(current)) destinations.push(current)
      }
      // PR non jugées sur un commit jugé (mis en attente) ou sur un commit de destination (qui reçoit l'attente) :
      // une fusion qu'y aurait armée le robot est retirée.
      for (const [id, current] of now) {
        if (judgedIds.has(id)) continue
        if (heads.has(current)) moved.add(current)
        else if (!destinations.includes(current)) continue
        strays.push(id)
      }
    } catch (error) {
      effects.report(error)
      for (const j of judged) moved.add(j.head)
    }
  }
  // 3. Retraits d'après le verdict final (attente des commits déplacés comprise), indépendamment de la publication.
  // Après la relecture, un mainteneur a pu armer sa propre fusion : le propriétaire est relu avant tout retrait.
  await withdraw(judged, false, true)
  for (const id of strays) await effects.disarmIfStillRobotOwned(id).catch((error) => effects.report(error))
  // 4. Publication et armement ; un commit de destination hors du passage reçoit l'attente, sans remplacer un refus
  // déjà publié par un passage précédent.
  for (const entry of judged) {
    const verdict = verdictOf(entry.head)
    try {
      const early = published.get(entry)
      if (early && early.state === verdict.state && early.reason === verdict.reason) continue
      await effects.publish(entry.head, verdict)
      if (entry.pull && mergeAction(entry, verdict, policy) === 'arm') await effects.arm(entry.pull)
    } catch (error) {
      effects.report(error)
    }
  }
  for (const head of destinations) {
    try {
      await effects.publish(head, MOVED, true)
    } catch (error) {
      effects.report(error)
    }
  }
}

/** Vrai si des versions d'un texte échappent au contrôle (trop nombreuses, effacées ou expurgées). */
export function hidesHistory(text: Pick<Written, 'author' | 'userContentEdits'>): boolean {
  if (isReviewer(text.author?.login ?? null)) return false
  const { pageInfo, nodes } = text.userContentEdits
  return pageInfo.hasNextPage || nodes.some((edit) => edit.diff === null || edit.deletedAt !== null)
}

// ── Accès à GitHub ──────────────────────────────────────────────────────────────────────────────

const repository = process.env.GITHUB_REPOSITORY ?? 'theonaciri/bugdeloi'
const [owner = '', name = ''] = repository.split('/')

async function apiResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'user-agent': 'bugdeloi-review-gate',
    },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} : HTTP ${response.status}`)
  return response
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiResponse(path, init)
  return (response.status === 204 ? null : await response.json()) as T
}

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const body = await api<{ data?: T; errors?: { message: string }[] }>('/graphql', {
    method: 'POST',
    body: JSON.stringify({ query, variables }),
  })
  if (body.errors?.length || !body.data) throw new Error(body.errors?.map((e) => e.message).join(' ; '))
  return body.data
}

interface Page<T> {
  totalCount: number
  pageInfo: { hasNextPage: boolean; endCursor: string | null }
  nodes: T[]
}

async function readRestPage<T>(path: string): Promise<{ nodes: T[]; hasNextPage: boolean }> {
  const response = await apiResponse(path)
  return {
    nodes: (await response.json()) as T[],
    hasNextPage: /;\s*rel="next"/.test(response.headers.get('link') ?? ''),
  }
}

/** Toutes les pages d'une liste de l'API REST (30 pages au plus). */
export async function pages<T>(path: string, read = readRestPage<T>) {
  const nodes: T[] = []
  for (let page = 1; page <= 30; page++) {
    const batch = await read(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`)
    nodes.push(...batch.nodes)
    if (!batch.hasNextPage) return { nodes, truncated: false }
  }
  return { nodes, truncated: true }
}

/**
 * Fils de revue lus à la première page. GitHub facture une requête GraphQL d'après la taille demandée, pas
 * d'après la réponse : 100 fils de 50 commentaires avec leur historique coûtent 51 points sur les 1 000 que le
 * jeton Actions reçoit par heure, même sur une PR sans fil ; 5 fils en coûtent 3.
 */
export const FIRST_THREADS = 5
const MAX_ENTRIES = 2000

/**
 * Toutes les entrées d'une liste, page par page (2 000 entrées au plus). Après une première page plus courte,
 * les suivantes demandent ce qui reste d'après le total annoncé, entre `first` et 100 entrées.
 */
export async function collect<T>(
  read: (size: number, after: string | null) => Promise<Page<T>>,
  first = 100,
): Promise<{ nodes: T[]; truncated: boolean }> {
  const nodes: T[] = []
  let after: string | null = null
  let size = first
  for (let asked = 0; asked < MAX_ENTRIES; ) {
    size = Math.min(size, MAX_ENTRIES - asked)
    const result = await read(size, after)
    asked += size
    nodes.push(...result.nodes)
    if (!result.pageInfo.hasNextPage) return { nodes, truncated: false }
    after = result.pageInfo.endCursor
    size = Math.min(100, Math.max(first, result.totalCount - nodes.length))
  }
  return { nodes, truncated: true }
}

/** Toutes les entrées d'une liste d'une PR. */
function all<T>(number: number, list: string, fields: string, first = 100) {
  return collect<T>(async (size, after) => {
    const data: { repository: { pullRequest: { list: Page<T> } } } = await graphql(
      `query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){
        pullRequest(number:$number){list: ${list.replace('(', `(first:${size},after:$after,`)}{
          totalCount pageInfo{hasNextPage endCursor} nodes{${fields}}}}}}`,
      { owner, name, number, after },
    )
    return data.repository.pullRequest.list
  }, first)
}

type Actor = { login: string; __typename?: string } | null
interface Written {
  author: Actor
  body: string
  createdAt: string
  userContentEdits: {
    pageInfo: { hasNextPage: boolean }
    nodes: { diff: string | null; deletedAt: string | null }[]
  }
}
const written =
  'author{login} body createdAt userContentEdits(first:20){pageInfo{hasNextPage} nodes{diff deletedAt}}'

interface GitTree {
  truncated: boolean
  tree: { path: string; mode: string; type: string; sha: string }[]
}
/** Au-delà, l'API de comparaison ne donne pas tous les fichiers. */
const COMPARE_LIMIT = 300

/**
 * Fichiers qui diffèrent entre deux commits, lus dans leurs arbres Git, donc par contenu et sans plafond. Seuls les dossiers
 * différents sont ouverts. Un renommage y est une suppression et un ajout : les deux chemins sont contrôlés. Une réponse
 * tronquée est relue dossier par dossier ; si elle l'est encore, l'erreur remonte et la PR n'est pas jugée.
 */
export async function treeChanges(
  base: string,
  head: string,
  read: (sha: string, recursive: boolean) => Promise<GitTree>,
): Promise<PullState['files']> {
  const files: PullState['files'] = []
  const walk = async (a: string | null, b: string | null, prefix: string, whole: boolean) => {
    const empty: GitTree = { truncated: false, tree: [] }
    const load = (recursive: boolean) =>
      Promise.all([a, b].map((sha) => (sha ? read(sha, recursive) : Promise.resolve(empty))))
    let recursive = whole
    let sides = await load(recursive)
    if (recursive && sides.some((t) => t.truncated)) {
      recursive = false
      sides = await load(false)
    }
    if (sides.some((t) => t.truncated)) throw new Error(`Arbre Git tronqué : ${prefix || '/'}`)
    const [before, after] = sides.map((t) => new Map(t.tree.map((e) => [e.path, e])))
    for (const path of new Set([...(before?.keys() ?? []), ...(after?.keys() ?? [])])) {
      const [x, y] = [before?.get(path), after?.get(path)]
      if (x && y && x.sha === y.sha && x.mode === y.mode && x.type === y.type) continue
      const [tx, ty] = [x?.type === 'tree', y?.type === 'tree']
      if (!recursive && (tx || ty))
        await walk(tx ? (x?.sha ?? null) : null, ty ? (y?.sha ?? null) : null, `${prefix}${path}/`, true)
      const [fx, fy] = [!!x && !tx, !!y && !ty]
      if (fx || fy)
        files.push({ path: prefix + path, status: fx && fy ? 'modified' : fy ? 'added' : 'removed' })
    }
  }
  await walk(base, head, '', false)
  return files
}

/**
 * Nombre de fichiers attendu des arbres. Un renommage compte pour un chez GitHub et pour deux ici : l'écart ne dépasse donc jamais
 * le nombre de paires suppression et ajout. Tout autre écart garde le compte de GitHub, qui ne concorde pas : la PR est refusée.
 */
export function expectedCount(files: PullState['files'], announced: number): number {
  const count = (status: string) => files.filter((f) => f.status === status).length
  const excess = files.length - announced
  return excess >= 0 && excess <= Math.min(count('added'), count('removed')) ? files.length : announced
}

/** Ce que l'on sait d'une PR avant d'en avoir tout lu. */
type Glimpse = Pick<Judged, 'id' | 'head' | 'autoMergeBy'>

async function readPull(number: number, seen: (glimpse: Glimpse) => void): Promise<PullState> {
  const data = await graphql<{
    repository: {
      pullRequest: {
        id: string
        isDraft: boolean
        headRefOid: string
        headRefName: string
        baseRefOid: string
        baseRefName: string
        changedFiles: number
        autoMergeRequest: { enabledBy: { login: string } | null } | null
        author: Actor
        commits: {
          pageInfo: { hasPreviousPage: boolean }
          nodes: { commit: { committedDate: string; message: string } }[]
        }
      }
    }
  }>(
    `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){
      id isDraft headRefOid headRefName baseRefOid baseRefName changedFiles autoMergeRequest{enabledBy{login}}
      author{login} commits(last:100){pageInfo{hasPreviousPage} nodes{commit{committedDate message}}}}}}`,
    { owner, name, number },
  )
  const pr = data.repository.pullRequest
  const autoMergeBy = pr.autoMergeRequest ? (pr.autoMergeRequest.enabledBy?.login ?? '') : null
  seen({ id: pr.id, head: pr.headRefOid, autoMergeBy })
  // Les fichiers du commit jugé lui-même, par comparaison entre SHA : lus par numéro de PR, ils pourraient être
  // ceux d'un commit poussé entre-temps. L'API REST donne aussi l'ancien chemin d'un renommage. Elle s'arrête
  // à 300 fichiers : au-delà, les arbres Git des mêmes commits donnent la liste entière.
  const compared = await api<{
    merge_base_commit: { sha: string }
    files?: { filename: string; previous_filename?: string; status: string }[]
  }>(`/repos/${repository}/compare/${pr.baseRefOid}...${pr.headRefOid}`)
  const large = pr.changedFiles > COMPARE_LIMIT
  const files: PullState['files'] = large
    ? await treeChanges(compared.merge_base_commit.sha, pr.headRefOid, (sha, recursive) =>
        api<GitTree>(`/repos/${repository}/git/trees/${sha}${recursive ? '?recursive=1' : ''}`),
      )
    : (compared.files ?? []).map((f) => ({
        path: f.filename,
        previousPath: f.previous_filename,
        status: f.status,
      }))
  // L'API de comparaison ne donne pas le mode d'un fichier : un lien symbolique passerait pour une note.
  if (files.length > 0 && files.every((f) => SANS_RISQUE.includes(f.path))) {
    const notes = await api<GitTree>(`/repos/${repository}/git/trees/${pr.headRefOid}?recursive=1`)
    for (const f of files) f.mode = notes.tree.find((e) => e.path === f.path && e.type === 'blob')?.mode
  }
  const reviews = await all<Written & { state: string; submittedAt: string; commit: { oid: string } | null }>(
    number,
    'reviews()',
    `state submittedAt commit{oid} ${written.replace('author{login}', 'author{login __typename}')}`,
  )
  const comments = await all<Written>(number, 'comments()', written)
  // Statuts du commit jugé lui-même, lus par SHA. L'auteur vient de GitHub ; un robot n'est jamais retenu.
  const statuses = await pages<{
    context: string
    state: string
    description: string | null
    created_at: string
    creator: { login: string; type: string } | null
  }>(`/repos/${repository}/commits/${pr.headRefOid}/statuses`)
  const threads = await all<{
    id: string
    isResolved: boolean
    resolvedBy: Actor
    comments: { pageInfo: { hasNextPage: boolean }; nodes: Written[] }
  }>(
    number,
    'reviewThreads()',
    `id isResolved resolvedBy{login} comments(first:50){pageInfo{hasNextPage} nodes{${written}}}`,
    FIRST_THREADS,
  )
  const events = await all<{ deletedCommentAuthor: Actor }>(
    number,
    'timelineItems(itemTypes:[COMMENT_DELETED_EVENT])',
    '... on CommentDeletedEvent{deletedCommentAuthor{login}}',
  )
  const texts: Written[] = [
    ...comments.nodes,
    ...reviews.nodes,
    ...threads.nodes.flatMap((t) => t.comments.nodes),
  ]
  const latestRun = async (check: string, app: number) => {
    const { check_runs } = await api<{
      check_runs: {
        app: { id: number }
        status: string
        conclusion: string | null
        started_at: string
        output: { title: string | null }
      }[]
    }>(`/repos/${repository}/commits/${pr.headRefOid}/check-runs?check_name=${check}&per_page=100`)
    return check_runs
      .filter((r) => r.app.id === app)
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
      .at(-1)
  }
  const signed = (context: string) =>
    statuses.nodes
      .filter((s) => s.context === context)
      .map((s) => ({
        state: s.state,
        description: s.description,
        author: s.creator?.login ?? '',
        bot: s.creator?.type !== 'User',
        createdAt: s.created_at,
      }))
  const run = await latestRun('CodeRabbit', REVIEWER_APP_ID)
  const corpus = await latestRun('corpus-check', ACTIONS_APP_ID)
  return {
    id: pr.id,
    number,
    isDraft: pr.isDraft,
    branch: pr.headRefName,
    head: pr.headRefOid,
    base: pr.baseRefName,
    corpusPassed: corpus?.conclusion === 'success',
    contribution: pr.author
      ? {
          author: pr.author.login,
          messages: pr.commits.pageInfo.hasPreviousPage
            ? null
            : pr.commits.nodes.map((n) => n.commit.message),
        }
      : undefined,
    headDate: pr.commits.nodes.at(-1)?.commit.committedDate ?? new Date().toISOString(),
    autoMergeBy,
    files,
    changedFiles: large ? expectedCount(files, pr.changedFiles) : pr.changedFiles,
    reviews: reviews.nodes.map((r) => ({
      written: r.body.trim().length > 0,
      localLine:
        r.author?.__typename === 'User' && r.userContentEdits.nodes.length === 0
          ? /(?:^|\n)BugDeLoi-Local-Review: ([a-z-]+)\s*$/.exec(r.body)?.[1]
          : undefined,
      peerFamily:
        r.author?.__typename === 'User' && r.userContentEdits.nodes.length === 0
          ? /^BugDeLoi-Review: ([a-z-]+)$/.exec(r.body.trim())?.[1]
          : undefined,
      author: r.author?.login ?? '',
      bot: r.author?.__typename === 'Bot',
      state: r.state,
      commit: r.commit?.oid ?? null,
      submittedAt: r.submittedAt,
    })),
    localStatuses: signed(LOCAL_REVIEW_CONTEXT),
    generatedStatuses: signed(GENERATED_CONTEXT),
    threads: threads.nodes.map((t) => ({
      openedBy: t.comments.nodes[0]?.author?.login ?? '',
      resolved: t.isResolved,
      resolvedBy: t.resolvedBy?.login ?? null,
    })),
    comments: texts.map((c) => ({
      author: c.author?.login ?? '',
      bodies: [c.body, ...c.userContentEdits.nodes.map((e) => e.diff ?? '')],
      createdAt: c.createdAt,
    })),
    deletedComments: events.nodes.map((e) => ({ author: e.deletedCommentAuthor?.login ?? '' })),
    check: run ? { status: run.status, title: run.output.title ?? '' } : null,
    truncated:
      reviews.truncated ||
      comments.truncated ||
      statuses.truncated ||
      threads.truncated ||
      events.truncated ||
      threads.nodes.some((t) => t.comments.pageInfo.hasNextPage) ||
      texts.some(hidesHistory),
  }
}

/** PR ouverte telle que la liste l'annonce, avant toute lecture détaillée. */
export interface Listed {
  number: number
  head: string
  updatedAt: string
}

/** Une PR modifiée depuis moins longtemps est rejugée à chaque passage, quel que soit l'événement. */
export const RECENT_MS = 12 * 60_000
/**
 * Seul contrôle dont la fin lance un passage ; le workflow ignore les autres. CodeRabbit le publie sur toute PR,
 * même quand il ne la relit pas. GitHub n'envoie pas `check_run` pour les contrôles d'Actions (`verify`,
 * `corpus-check`) : le passage léger arme la fusion automatique après eux.
 */
export const JUDGED_CHECK = 'CodeRabbit'
/** Minuteries de `.github/workflows/review-gate.yml` : passage complet, et passage léger entre les deux. */
export const FULL_SCHEDULE = '0,30 * * * *'
/** Au-delà, un passage ciblé ne relit plus la liste et publie ses verdicts sans succès. */
const REFRESH_BUDGET_MS = 3 * 60_000
export const LIGHT_SCHEDULE = '10,20,40,50 * * * *'

/**
 * PR à juger pour l'événement qui a lancé le passage ; null pour toutes (minuterie, lancement manuel,
 * événement inconnu). Chaque passage d'événement ne lit que les PR concernées, pour ménager le quota du
 * jeton Actions ; la minuterie rejuge tout.
 * - Les PR qui partagent le commit d'une PR visée sont jugées avec elle : le statut porte sur le commit.
 * - Les PR modifiées récemment sont rejugées aussi, avec les PR de leur commit : GitHub ne garde qu'un passage
 *   en attente par groupe de concurrence et abandonne les autres. Un commentaire, un commit ou une revue met à
 *   jour la PR, donc un événement abandonné est rattrapé par le passage suivant, ou au plus tard par la minuterie.
 * - Le passage léger de la minuterie rejuge les PR dont le statut est réussi et celles dont le robot a armé la
 *   fusion (`succeeded`) : une revue modifiée ne lance aucun passage, et une revue indépendante modifiée ne
 *   doit pas garder un statut réussi plus de dix minutes. `succeeded` nul (recherche incomplète ou en erreur) :
 *   passage complet.
 */
export function eventTargets(
  eventName: string | undefined,
  event: Record<string, unknown> | null,
  listed: Listed[],
  now: number,
  succeeded: number[] | null = [],
): Listed[] | null {
  const numbers = new Set<number>()
  const heads = new Set<string>()
  const payload = (event ?? {}) as {
    pull_request?: { number?: number }
    issue?: { number?: number; pull_request?: unknown }
    check_run?: { head_sha?: string; pull_requests?: { number?: number }[] }
    schedule?: string
  }
  switch (eventName) {
    case 'pull_request_target':
      if (typeof payload.pull_request?.number !== 'number') return null
      numbers.add(payload.pull_request.number)
      break
    case 'issue_comment':
      if (typeof payload.issue?.number !== 'number') return null
      // Un commentaire sur une issue ordinaire ne concerne aucune PR.
      if (payload.issue.pull_request) numbers.add(payload.issue.number)
      break
    case 'schedule':
      if (payload.schedule !== LIGHT_SCHEDULE || succeeded === null) return null
      for (const number of succeeded) numbers.add(number)
      break
    case 'check_run':
      // La liste des PR d'un contrôle est vide pour une PR venue d'un fork : le commit suffit.
      if (typeof payload.check_run?.head_sha !== 'string') return null
      heads.add(payload.check_run.head_sha)
      for (const pr of payload.check_run.pull_requests ?? [])
        if (typeof pr.number === 'number') numbers.add(pr.number)
      break
    default:
      return null
  }
  for (const pull of listed) {
    if (now - Date.parse(pull.updatedAt) < RECENT_MS) numbers.add(pull.number)
    if (numbers.has(pull.number)) heads.add(pull.head)
  }
  return listed.filter((pull) => numbers.has(pull.number) || heads.has(pull.head))
}

/** Motifs d'un verdict provisoire : le passage léger rejuge ces PR comme celles au statut réussi. */
export const HOLD_REASON = 'Liste des PR incomplète ; nouvel essai au prochain passage.'
export const UNREADABLE_REASON = 'La PR n’a pas pu être contrôlée ; nouvel essai au prochain passage.'

/** Passage partiel dont la liste relue est incomplète : aucun succès n'est publié ni aucune fusion armée. */
export function holdSuccesses(judged: Pick<Judged, 'verdict'>[]) {
  for (const entry of judged)
    if (entry.verdict.state === 'success') entry.verdict = { state: 'pending', reason: HOLD_REASON }
}

/**
 * Un statut porte sur un commit, que plusieurs PR peuvent partager : le verdict le plus sévère l'emporte.
 */
export function strictest(verdicts: Verdict[]): Verdict {
  const rank = { failure: 0, pending: 1, success: 2 }
  return verdicts.reduce((worst, v) => (rank[v.state] < rank[worst.state] ? v : worst))
}

/** Publie le statut seulement quand il change (GitHub en limite le nombre par commit). */
async function publish(head: string, verdict: Verdict, keepFailure = false) {
  const description = verdict.reason.slice(0, 140)
  // Statuts du plus récent au plus ancien, page par page jusqu'au premier de ce contexte : un commit qui porte plus
  // de 100 statuts d'autres contextes ne masque pas un refus déjà publié.
  type Status = { context: string; state: string; description: string }
  // Limite de 30 pages atteinte sans statut de ce contexte ni fin de liste : un refus plus ancien pourrait exister.
  let current: Status | undefined
  let complete = false
  for (let page = 1; page <= 30 && !current && !complete; page++) {
    const statuses = await api<Status[]>(
      `/repos/${repository}/commits/${head}/statuses?per_page=100&page=${page}`,
    )
    current = statuses.find((s) => s.context === GATE_CONTEXT)
    complete = statuses.length < 100
  }
  // Seule l'attente d'un commit de destination (keepFailure) dépend d'un refus ancien : sans lui, rien n'est publié.
  // Un verdict de la garde sur un commit qu'elle a jugé est toujours écrit.
  if (keepFailure && !current && !complete)
    throw new Error(`Statuts de ${head} trop nombreux : statut de garde introuvable, rien n’est publié.`)
  if (current?.state === verdict.state && current.description === description) return
  if (keepFailure && current?.state === 'failure') return
  await api(`/repos/${repository}/statuses/${head}`, {
    method: 'POST',
    body: JSON.stringify({ context: GATE_CONTEXT, state: verdict.state, description }),
  })
}

/** Commit de tête de toutes les PR ouvertes, 100 par appel GraphQL (30 pages au plus, sinon échec). */
async function openHeads() {
  const heads = new Map<string, string>()
  let after: string | null = null
  for (let page = 0; page < 30; page++) {
    type HeadsPage = {
      repository: {
        pullRequests: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null }
          nodes: { id: string; headRefOid: string }[]
        }
      }
    }
    const { repository: repo }: HeadsPage = await graphql<HeadsPage>(
      `query($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){
        pullRequests(states:OPEN,first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{id headRefOid}}}}`,
      { owner, name, after },
    )
    for (const node of repo.pullRequests.nodes) heads.set(node.id, node.headRefOid)
    if (!repo.pullRequests.pageInfo.hasNextPage) return heads
    after = repo.pullRequests.pageInfo.endCursor
  }
  throw new Error('Liste des PR ouvertes incomplète à la relecture des têtes.')
}

async function disarmIfStillRobotOwned(id: string) {
  const { node } = await graphql<{
    node: { autoMergeRequest: { enabledBy: { login: string } | null } | null } | null
  }>('query($id:ID!){node(id:$id){... on PullRequest{autoMergeRequest{enabledBy{login}}}}}', { id })
  if (!robotArmed(node?.autoMergeRequest?.enabledBy?.login ?? null)) return
  await disarmAutoMerge(id)
}

async function disarmAutoMerge(id: string) {
  await graphql(
    `mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}`,
    { id },
  )
}

async function armAutoMerge(pull: PullState) {
  try {
    await graphql(
      `mutation($id:ID!,$head:GitObjectID!){enablePullRequestAutoMerge(input:{pullRequestId:$id,
        mergeMethod:SQUASH,expectedHeadOid:$head}){clientMutationId}}`,
      { id: pull.id, head: pull.head },
    )
  } catch (error) {
    if (!/Pull request is in (clean|unstable) status/.test(String(error))) throw error
    // Plus rien d'obligatoire à attendre ; la protection de branche s'applique à la fusion directe.
    await api(`/repos/${repository}/pulls/${pull.number}/merge`, {
      method: 'PUT',
      body: JSON.stringify({ merge_method: 'squash', sha: pull.head }),
    })
  }
}

/** Réponse de la recherche légère : PR ouvertes et statut de garde de leur dernier commit. */
export interface SucceededQuery {
  repository: {
    pullRequests: {
      pageInfo: { hasNextPage: boolean }
      nodes: {
        number: number
        commits: {
          nodes: {
            commit: { status: { context: { state: string; description: string | null } | null } | null }
          }[]
        }
      }[]
    }
  }
}

const succeededQuery = () =>
  graphql<SucceededQuery>(
    `query($owner:String!,$name:String!,$context:String!){repository(owner:$owner,name:$name){
      pullRequests(states:OPEN,first:100){pageInfo{hasNextPage} nodes{number
        commits(last:1){nodes{commit{status{context(name:$context){state description}}}}}}}}}`,
    { owner, name, context: GATE_CONTEXT },
  )

/**
 * PR à rejuger au passage léger : statut de garde réussi ou provisoire (liste incomplète, PR illisible), en une
 * seule requête pour toutes, plus celles dont le robot a armé la fusion. Null, donc passage complet, si la recherche est incomplète ou échoue.
 */
export async function lightTargets(
  botArmed: number[],
  query: () => Promise<SucceededQuery> = succeededQuery,
): Promise<number[] | null> {
  let data: SucceededQuery
  try {
    data = await query()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    return null
  }
  const { pageInfo, nodes } = data.repository.pullRequests
  if (pageInfo.hasNextPage) return null
  const retried = nodes
    .filter((n) => {
      const status = n.commits.nodes[0]?.commit.status?.context
      return (
        status?.state === 'SUCCESS' ||
        status?.description === HOLD_REASON ||
        status?.description === UNREADABLE_REASON
      )
    })
    .map((n) => n.number)
  return [...retried, ...botArmed]
}

if (import.meta.main) {
  const dryRun = process.env.DRY_RUN === 'true'
  const requestsOnly = process.argv.includes('--request-reviews')
  const listOpen = () =>
    pages<{
      number: number
      node_id: string
      head: { sha: string }
      updated_at: string
      auto_merge: { enabled_by: { login: string } | null } | null
    }>(`/repos/${repository}/pulls?state=open`)
  const started = Date.now()
  // Le travail est limité à 5 minutes : la relecture de la liste et les PR qu'elle ajoute s'arrêtent avant ce
  // budget, pour laisser le temps de publier les statuts et de retirer les fusions armées par le robot.
  const withinBudget = () => Date.now() - started < REFRESH_BUDGET_MS
  const open = await listOpen()
  const eventPath = process.env.GITHUB_EVENT_PATH
  const event = eventPath ? JSON.parse(await Bun.file(eventPath).text()) : null
  const light = process.env.GITHUB_EVENT_NAME === 'schedule' && event?.schedule === LIGHT_SCHEDULE
  // Passage léger : PR au statut réussi, et PR dont le robot a armé la fusion (un retrait échoué laisse la
  // demande en place sous un statut en échec). Recherche incomplète ou en erreur : passage complet.
  const botArmed = open.nodes
    .filter((p) => p.auto_merge?.enabled_by?.login.replace(/\[bot\]$/, '') === 'github-actions')
    .map((p) => p.number)
  const targets = eventTargets(
    process.env.GITHUB_EVENT_NAME,
    event,
    open.nodes.map((p) => ({ number: p.number, head: p.head.sha, updatedAt: p.updated_at })),
    Date.now(),
    light ? await lightTargets(botArmed) : [],
  )
  // File de lecture : une PR dont la lecture révèle un autre commit y ajoute les PR annoncées sur ce commit,
  // pour que le verdict publié sur un commit tienne compte de toutes les PR qui le partagent.
  const selected = targets ? open.nodes.filter((p) => targets.some((t) => t.number === p.number)) : open.nodes
  const queued = new Set(selected.map((p) => p.number))
  const enqueuePeers = (head: string) => {
    for (const other of open.nodes)
      if (!queued.has(other.number) && other.head.sha === head) {
        queued.add(other.number)
        selected.push(other)
      }
  }
  console.log(
    targets
      ? `${selected.length} PR sur ${open.nodes.length} concernées par l'événement.`
      : 'Passage complet.',
  )
  const judged: Judged[] = []
  let failed = open.truncated
  const report = (error: unknown) => {
    failed = true
    console.error(error instanceof Error ? error.message : String(error))
  }
  const judge = async (listed: (typeof open.nodes)[number]) => {
    // Remplacé par la lecture de la PR dès sa première réponse : un commit a pu être poussé entre-temps.
    let known: Glimpse = {
      id: listed.node_id,
      head: listed.head.sha,
      autoMergeBy: listed.auto_merge ? (listed.auto_merge.enabled_by?.login ?? '') : null,
    }
    try {
      const pull = await readPull(listed.number, (glimpse) => {
        known = glimpse
      })
      const verdict = evaluate(pull)
      judged.push({ ...known, pull, verdict })
      console.log(`#${listed.number} ${pull.head.slice(0, 7)} ${verdict.state} : ${verdict.reason}`)
    } catch (error) {
      // Une PR illisible ne garde ni un ancien « réussi » ni une fusion armée par le robot.
      judged.push({
        ...known,
        pull: null,
        verdict: { state: 'failure', reason: UNREADABLE_REASON },
      })
      report(error)
    }
    enqueuePeers(known.head)
  }
  let cursor = 0
  const drain = async () => {
    for (; cursor < selected.length; cursor++) await judge(selected[cursor])
  }
  await drain()
  if (targets) {
    // Une PR écartée a pu rejoindre depuis la liste le commit d'une PR jugée : la liste est relue juste avant
    // de publier, et ces PR sont jugées à leur tour, jusqu'à ce qu'aucune ne s'ajoute.
    // Une relecture en erreur est traitée comme une liste incomplète : les verdicts déjà calculés sont publiés,
    // sans succès, pour que les refus remplacent les anciens succès et que les fusions du robot soient retirées.
    // Budget épuisé : la relecture est sautée ou interrompue, comme une liste incomplète.
    const skipped = { nodes: [], truncated: true }
    const fresh = withinBudget()
      ? await listOpen().catch((error) => {
          report(error)
          return skipped
        })
      : skipped
    // Une relecture achevée après le budget compte comme incomplète : aucun succès n'est publié.
    if (!withinBudget()) fresh.truncated = true
    for (;;) {
      const heads = new Set(judged.map((j) => j.head))
      const late = fresh.nodes.filter((p) => !queued.has(p.number) && heads.has(p.head.sha))
      if (late.length === 0) break
      for (const p of late) {
        queued.add(p.number)
        selected.push(p)
      }
      // Budget contrôlé avant chaque PR ajoutée ; celles qui restent ne sont pas jugées à ce passage.
      for (; cursor < selected.length && withinBudget(); cursor++) await judge(selected[cursor])
      if (cursor < selected.length) break
    }
    // Un jugement achevé après le budget compte aussi comme une liste incomplète.
    if (!withinBudget()) fresh.truncated = true
    if (fresh.truncated) {
      // Liste relue incomplète ou illisible : une PR absente peut partager un commit jugé. Aucun succès n'est
      // publié ni aucune fusion armée ; les succès déjà publiés sur ces commits repassent en attente.
      failed = true
      holdSuccesses(judged)
    }
  }
  const waiting: PullState[] = []
  if (dryRun) {
    for (const { pull, head } of judged) {
      if (!pull) continue
      const verdict = gateVerdict(judged, head, open.truncated)
      console.log(
        `  #${pull.number} statut ${verdict.state} ; revue à redemander : ${needsReview(pull, Date.now())} ; fusion automatique : ${autoMergeable(pull)}`,
      )
    }
  } else if (requestsOnly) {
    for (const { pull } of judged) if (pull && needsReview(pull, Date.now())) waiting.push(pull)
  } else {
    await apply(
      judged,
      { disarm: disarmAutoMerge, disarmIfStillRobotOwned, publish, arm: armAutoMerge, report, openHeads },
      open.truncated,
    )
  }
  // La plus ancienne d'abord, une par passage.
  const next = waiting.sort((a, b) => a.headDate.localeCompare(b.headDate))[0]
  if (next) {
    await api(`/repos/${repository}/issues/${next.number}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: REQUEST }),
    })
    console.log(`#${next.number} : revue redemandée.`)
  }
  if (failed) process.exit(1)
}
