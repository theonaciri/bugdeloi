/**
 * Fusion directe d'une PR de corpus sur avis authentifié d'une autre famille (docs/review/fusion-authentifiee.md).
 *
 *   bun scripts/fusion-authentifiee.ts          juge les PR ouvertes et écrit ses décisions, sans rien fusionner
 *
 * Par défaut, mode ombre : aucun appel de fusion. Une fusion réelle demande `BUGDELOI_FUSION=active` et un jeton
 * qui écrit le contenu ; le workflow versionné ne fournit ni l'un ni l'autre. Aucune fusion n'est jamais armée.
 * Toute information absente ou illisible vaut attente, jamais succès.
 */
import { type Cible, type Entree, empreinteDiff, empreintePolitique, lireAvis, position } from './lib/avis.ts'
import { CLES, type Revue, tenteUnVerdict } from './lib/verdict.ts'
import {
  authorFamilies,
  type Check,
  ciState,
  normalizeRollup,
  REQUIRED_CHECKS,
} from './review-gate-independent.ts'

export interface Fichier {
  path: string
  /** `changeType` de GitHub : ADDED, MODIFIED, DELETED, RENAMED, COPIED ou CHANGED. */
  change: string
  /** Mode Git du fichier à la tête ; null s'il n'y est pas. */
  mode: string | null
}

export interface Etat {
  depot: string
  numero: number
  tete: string
  base: string
  /** Empreinte des changements entre la base et la tête, calculée depuis les deux arbres. */
  diff: string
  /** Empreinte de la politique lue sur la base ; null si une de ses pièces manque. */
  politique: string | null
  /** La tête contient le dernier commit de la branche visée : la fusion produit exactement l'arbre relu. */
  aJour: boolean
  branche: string
  /** Branche proposée : `reception/…` reçoit les propositions publiques, jamais fusionnées telles quelles. */
  source: string
  brouillon: boolean
  fork: boolean
  description: string
  fichiers: Fichier[]
  commits: { message: string }[]
  checks: Check[]
  /** Revues des seuls comptes du dépôt. */
  revues: Revue[]
  /** Commentaires du robot de relecture Codex, que seule son application peut publier. */
  robot: Commentaire[]
  /** Comptes dont un commentaire a été supprimé. */
  supprimes: string[]
  filsOuverts: number
  /** Une liste n'a pas pu être lue en entier. */
  tronque: boolean
}

export interface Commentaire {
  author: { login: string; __typename: string } | null
  editor: { login: string; __typename: string } | null
  body: string
}

const ROBOT = 'chatgpt-codex-connector'
const estRobot = (a: Commentaire['author']) => a?.__typename === 'Bot' && a.login === ROBOT

/**
 * État des revues Codex de ce commit, code et sécurité : `true` si tout ce qui le vise est terminé sans aucun constat,
 * `false` au premier état contraire, `null` si la revue de code n'a rien dit de ce commit. Seul compte le résumé du
 * robot. Deux résumés qui se contredisent, ou un résumé modifié par un autre, valent refus.
 */
export function avisRobot(commentaires: readonly Commentaire[], tete: string): boolean | null {
  let code = false
  // Avant tout filtre : un autre qui réécrit un commentaire du robot peut en avoir effacé le constat ou la tête.
  if (commentaires.some((c) => estRobot(c.author) && c.editor && !estRobot(c.editor))) return false
  for (const c of commentaires) {
    if (!estRobot(c.author) || !c.body.startsWith('<!-- codex-pull-request-review-summary -->')) continue
    const etat = /\n<!-- codex-review-state:v1 (\{.*\}) -->/.exec(c.body)?.[1]
    if (!etat) return false
    let revues: Record<string, Record<string, unknown> | undefined>
    try {
      revues = JSON.parse(etat)
    } catch {
      return false
    }
    const surTete = [revues.code_review, revues.security_review].filter((r) => r?.commit_sha === tete)
    if (!surTete.length) continue
    const propre = (r: Record<string, unknown> | undefined) =>
      r?.status === 'completed' && r.has_any_findings === false && r.has_unresolved_findings === false
    if (!surTete.every(propre)) return false
    code ||= revues.code_review?.commit_sha === tete
  }
  return code ? true : null
}

export type Decision = { action: 'fusionner' | 'attendre' | 'manuel'; raisons: string[] }

/**
 * Liste positive : traductions rangées sous un code et fiches d'analyse. Tout le reste (interfaces, oracles, redteam,
 * doctrine, scripts, infrastructure, garde) reste à la main.
 */
const PERMIS = [
  /^corpus\/(?:casf|cch|ccons|cgi|cmf|cr|css|ct)\/(?:[a-z0-9][a-z0-9_-]*\/)*article_[a-z0-9_-]+\.catala_fr$/,
  /^corpus\/analyses\/LEGIARTI\d{12}(?:\.v[23])?\.md$/,
]

/** Ce qui sort la PR de l'automatisme, quel que soit l'avis. */
export function horsListe(fichiers: readonly Fichier[]): string[] {
  return fichiers
    .filter(
      (f) =>
        !PERMIS.some((p) => p.test(f.path)) ||
        (f.change !== 'ADDED' && f.change !== 'MODIFIED') ||
        f.mode !== '100644',
    )
    .map((f) => f.path)
}

/**
 * Ce que les signatures ne démontrent pas. Tant que la liste n'est pas vide, rien n'est fusionné, même
 * en mode actif ; chaque retrait demande sa preuve, par une PR de garde-fou.
 */
export const RESERVES: readonly string[] = [
  'garde des clés : rien n’établit qu’une famille ne puisse pas lire la clé d’une autre, ni taire un contributeur',
  'course entre la lecture et la fusion : la protection de main n’exige pas une branche à jour',
]

/** Une exécution exigée qui n'a pas réussi, même à côté d'une réussite : on ne sait pas laquelle est la dernière. */
const douteux = (checks: readonly Check[]) =>
  REQUIRED_CHECKS.filter((r) =>
    checks.some(
      (c) =>
        c.kind === 'run' &&
        c.name === r.name &&
        c.workflow === r.workflow &&
        c.producer === r.app &&
        c.state !== 'success',
    ),
  ).map((r) => r.name)

export function decider(e: Etat, cles: Readonly<Record<string, readonly string[]>> = CLES): Decision {
  const manuel = (raison: string): Decision => ({ action: 'manuel', raisons: [raison] })
  if (e.branche !== 'main') return manuel('la PR ne vise pas main')
  if (e.fork) return manuel('la PR vient d’un autre dépôt')
  if (e.source.startsWith('reception/'))
    return manuel('proposition publique : seul un train peut la fusionner')
  if (e.tronque || !e.fichiers.length || !e.politique)
    return { action: 'attendre', raisons: ['lecture incomplète de la PR'] }
  const exclus = horsListe(e.fichiers)
  if (exclus.length) return manuel(`hors de la liste positive : ${exclus.slice(0, 3).join(', ')}`)

  const auteurs = authorFamilies(e.commits, e.description)
  if (auteurs.unknown.length || auteurs.undeclared || !auteurs.families.size)
    return manuel('famille d’un contributeur non déclarée ou inconnue')

  const raisons: string[] = []
  if (e.brouillon) raisons.push('brouillon')
  const ci = ciState(e.checks)
  if (ci.state !== 'success') raisons.push(`CI ${ci.state} : ${ci.names.join(', ')}`)
  else if (douteux(e.checks).length)
    raisons.push(`exécution non réussie à côté d’une réussite : ${douteux(e.checks).join(', ')}`)
  if (e.filsOuverts) raisons.push(`${e.filsOuverts} fil(s) ouvert(s)`)
  if (!e.aJour) raisons.push('la branche ne contient pas le dernier commit de main')

  const favorables: string[] = []
  // Un auteur inconnu ('') ne prouve pas que le commentaire supprimé n’était pas celui du robot.
  if (e.supprimes.some((auteur) => auteur === ROBOT || auteur === ''))
    raisons.push('un commentaire du robot de relecture, ou d’auteur inconnu, a été supprimé')
  // Son résumé ne nomme que la tête, pas la base ni la politique : il peut retenir une fusion, jamais l'autoriser.
  if (avisRobot(e.robot, e.tete) === false)
    raisons.push('la revue Codex de la tête n’est pas terminée sans constat')

  const cible: Cible = {
    depot: e.depot,
    pr: e.numero,
    commit: e.tete,
    base: e.base,
    diff: e.diff,
    politique: e.politique,
    auteurs: [...auteurs.families].sort(),
  }
  // Un trailer se recopie : chaque famille déclarée doit reconnaître sa contribution, et la liste entière, avec sa clé.
  for (const famille of cible.auteurs)
    if (position(e.revues, cible, 'auteur', famille, cles) !== 'accord')
      raisons.push(`auteur ${famille} non authentifié sur ce changement`)

  let signe = false
  for (const famille of Object.keys(cles)) {
    const p = position(e.revues, cible, 'relecteur', famille, cles)
    // Un refus signé, ou un avis retiré, bloque même s'il vient d'une famille qui a contribué.
    if (p === 'retire') raisons.push(`avis ${famille} défavorable, retiré ou illisible`)
    else if (p === 'accord') {
      signe = true
      favorables.push(famille)
    }
  }
  // Une revue modifiée ou un verdict illisible a pu retirer le seul avis d'une famille : il faut un avis signé postérieur.
  const douteuse = (r: Revue) =>
    r.lastEditedAt || (tenteUnVerdict(r.body) && !lireAvis(r.body, 'relecteur', cles))
  if (!signe && e.revues.some(douteuse))
    raisons.push('une revue modifiée ou un verdict illisible a pu retirer un avis signé')
  if (!favorables.length) raisons.push('aucun avis authentifié d’une autre famille sur la tête exacte')
  return raisons.length ? { action: 'attendre', raisons } : { action: 'fusionner', raisons: favorables }
}

export interface Depot {
  lire: (numero: number) => Promise<Etat>
  fusionner: (numero: number, tete: string) => Promise<void>
}

/** Décide, puis relit tout juste avant de fusionner : tête et base doivent être inchangées. */
export async function traiter(
  depot: Depot,
  numero: number,
  actif: boolean,
  cles: Readonly<Record<string, readonly string[]>> = CLES,
  reserves: readonly string[] = RESERVES,
): Promise<
  Decision & { numero: number; tete: string; base: string; fusionnee: boolean; reserves: readonly string[] }
> {
  const etat = await depot.lire(numero)
  const decision = decider(etat, cles)
  const trace = { ...decision, numero, tete: etat.tete, base: etat.base, fusionnee: false, reserves }
  if (decision.action !== 'fusionner' || !actif || reserves.length) return trace
  const relu = await depot.lire(numero)
  const seconde = decider(relu, cles)
  if (
    seconde.action !== 'fusionner' ||
    relu.tete !== etat.tete ||
    relu.base !== etat.base ||
    relu.diff !== etat.diff
  )
    return { ...trace, action: 'attendre', raisons: ['la PR a changé pendant la décision'] }
  await depot.fusionner(numero, etat.tete)
  return { ...trace, fusionnee: true }
}

// ── GitHub ────────────────────────────────────────────────────────────────────────────────────────

const repository = process.env.GITHUB_REPOSITORY ?? 'theonaciri/bugdeloi'
const [owner = '', name = ''] = repository.split('/')
const DE_CONFIANCE = new Set(['OWNER', 'MEMBER', 'COLLABORATOR'])

async function api<T>(chemin: string, method = 'GET', corps?: unknown): Promise<T> {
  const reponse = await fetch(`https://api.github.com${chemin}`, {
    method,
    body: corps === undefined ? undefined : JSON.stringify(corps),
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'user-agent': 'bugdeloi-fusion-authentifiee',
    },
    signal: AbortSignal.timeout(30_000),
  })
  if (!reponse.ok) throw new Error(`${method} ${chemin} : HTTP ${reponse.status}`)
  return (await reponse.json()) as T
}

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const r = await api<{ data?: T; errors?: { message: string }[] }>('/graphql', 'POST', { query, variables })
  if (r.errors?.length || !r.data) throw new Error(r.errors?.map((x) => x.message).join(' ; '))
  return r.data
}

const PR = `query($owner:String!,$name:String!,$numero:Int!){repository(owner:$owner,name:$name){pullRequest(number:$numero){
  isDraft isCrossRepository body headRefOid headRefName baseRefName changedFiles
  timelineItems(first:100,itemTypes:[COMMENT_DELETED_EVENT]){filteredCount nodes{... on CommentDeletedEvent{deletedCommentAuthor{login}}}}
  baseRef{target{oid}}
  comments(first:100){totalCount nodes{body author{login __typename} editor{login __typename}}}
  files(first:100){totalCount nodes{path changeType}}
  commits(first:100){totalCount nodes{commit{message}}}
  reviews(first:100){totalCount nodes{body submittedAt lastEditedAt authorAssociation commit{oid}}}
  reviewThreads(first:100){totalCount nodes{isResolved}}
  head:commits(last:1){nodes{commit{oid statusCheckRollup{contexts(first:100){totalCount nodes{__typename
    ... on CheckRun{name status conclusion checkSuite{app{slug} workflowRun{workflow{name}}}}
    ... on StatusContext{context state description creator{login}}}}}}}}
}}}`

interface Liste<T> {
  totalCount: number
  nodes: T[]
}

interface Donnees {
  isDraft: boolean
  isCrossRepository: boolean
  body: string
  headRefOid: string
  baseRefName: string
  baseRef: { target: { oid: string } } | null
  comments: Liste<Commentaire>
  headRefName: string
  /** `totalCount` compterait tous les événements de la PR, pas seulement ceux du type demandé. */
  timelineItems: { filteredCount: number; nodes: { deletedCommentAuthor: { login: string } | null }[] }
  changedFiles: number
  files: Liste<{ path: string; changeType: string }>
  commits: Liste<{ commit: { message: string } }>
  reviews: Liste<Revue & { authorAssociation: string }>
  reviewThreads: Liste<{ isResolved: boolean }>
  head: {
    nodes: {
      commit: {
        oid: string
        statusCheckRollup: { contexts: Liste<Parameters<typeof normalizeRollup>[0][number]> } | null
      }
    }[]
  }
}

/** Fichiers d'un commit. Un commit inconnu ou un arbre coupé donne une lecture incomplète, donc une attente. */
async function lireArbre(commit: string): Promise<{ complet: boolean; entrees: Entree[] }> {
  if (!commit) return { complet: false, entrees: [] }
  const a = await api<{ truncated: boolean; tree: (Entree & { type: string })[] }>(
    `/repos/${repository}/git/trees/${commit}?recursive=1`,
  )
  return {
    complet: !a.truncated,
    entrees: a.tree.filter((t) => t.type !== 'tree').map(({ path, mode, sha }) => ({ path, mode, sha })),
  }
}

export const github: Depot = {
  async lire(numero) {
    const { repository: depot } = await graphql<{ repository: { pullRequest: Donnees } }>(PR, {
      owner,
      name,
      numero,
    })
    const pr = depot.pullRequest
    const base = pr.baseRef?.target.oid ?? ''
    const [arbre, arbreBase] = await Promise.all([lireArbre(pr.headRefOid), lireArbre(base)])
    const modes = new Map(arbre.entrees.map((t) => [t.path, t.mode]))
    const dernier = pr.head.nodes[0]?.commit
    const checks = dernier?.statusCheckRollup?.contexts
    const ecart = base
      ? await api<{ behind_by: number }>(`/repos/${repository}/compare/${base}...${pr.headRefOid}`)
      : null
    const incomplete = <T>(l: Liste<T>) => l.totalCount > l.nodes.length
    return {
      depot: repository,
      numero,
      tete: pr.headRefOid,
      base,
      diff: empreinteDiff(arbreBase.entrees, arbre.entrees),
      politique: empreintePolitique(arbreBase.entrees),
      aJour: ecart?.behind_by === 0,
      branche: pr.baseRefName,
      source: pr.headRefName,
      brouillon: pr.isDraft,
      fork: pr.isCrossRepository,
      description: pr.body,
      fichiers: pr.files.nodes.map((f) => ({
        path: f.path,
        change: f.changeType,
        mode: modes.get(f.path) ?? null,
      })),
      commits: pr.commits.nodes.map((c) => c.commit),
      checks: normalizeRollup(checks?.nodes ?? []),
      revues: pr.reviews.nodes.filter((r) => DE_CONFIANCE.has(r.authorAssociation)),
      robot: pr.comments.nodes,
      supprimes: pr.timelineItems.nodes.map((n) => n.deletedCommentAuthor?.login ?? ''),
      filsOuverts: pr.reviewThreads.nodes.filter((t) => !t.isResolved).length,
      tronque:
        !arbre.complet ||
        !arbreBase.complet ||
        pr.timelineItems.filteredCount > pr.timelineItems.nodes.length ||
        dernier?.oid !== pr.headRefOid ||
        !checks ||
        pr.files.totalCount !== pr.changedFiles ||
        [pr.files, pr.commits, pr.reviews, pr.comments, pr.reviewThreads, checks].some(incomplete),
    }
  },
  async fusionner(numero, tete) {
    await api(`/repos/${repository}/pulls/${numero}/merge`, 'PUT', { sha: tete, merge_method: 'squash' })
  },
}

/** Lit toutes les pages de 100 éléments : une liste coupée ne doit pas passer pour complète. */
export async function toutesLesPages<T>(lire: (page: number) => Promise<T[]>): Promise<T[]> {
  const tout: T[] = []
  for (let page = 1; ; page++) {
    const lot = await lire(page)
    tout.push(...lot)
    if (lot.length < 100) return tout
  }
}

if (import.meta.main) {
  const actif = process.env.BUGDELOI_FUSION === 'active'
  const ouvertes = await toutesLesPages((page) =>
    api<{ number: number }[]>(`/repos/${repository}/pulls?state=open&base=main&per_page=100&page=${page}`),
  )
  let echecs = 0
  for (const { number } of ouvertes) {
    try {
      console.log(
        JSON.stringify({ mode: actif ? 'actif' : 'ombre', ...(await traiter(github, number, actif)) }),
      )
    } catch (erreur) {
      echecs++
      console.error(`#${number} : ${erreur instanceof Error ? erreur.message : erreur}`)
    }
  }
  if (echecs) process.exit(1)
}
