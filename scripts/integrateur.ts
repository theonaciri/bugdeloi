#!/usr/bin/env bun
/**
 * Intégrateur du guichet MCP : porte les fiches retenues dans des PR, puis les fusionne.
 *
 *   bun scripts/integrateur.ts             # un passage (minuterie bugdeloi-integrateur)
 *   bun scripts/integrateur.ts --dry-run   # montre les décisions, n'écrit rien
 *   bun scripts/integrateur.ts --retirer   # rend au guichet les fiches mises en cause ; ne fusionne, n'ouvre et ne ferme rien d'autre
 *
 * Chaque fiche a son propre fichier : deux trains ne peuvent pas entrer en conflit. La base dit quelles fiches
 * appartiennent à quel train, et elle est écrite avant tout envoi à GitHub : un passage interrompu se reprend seul.
 * Une PR qui ne correspond pas exactement à un train enregistré n'est jamais touchée. Un passage fait, dans l'ordre :
 * 1. pour chaque train ouvert, retirer les fiches que la relecture ou la CI met en cause et les rendre au guichet
 *    avec la remarque. Les autres fiches du train ne l'attendent pas ;
 * 2. fusionner un train vert et relu, au SHA contrôlé (AGENTS.md §10). Aucune fiche ne part sans relecture : une exclusion
 *    à tort retire une règle du corpus sans que rien ne le montre ;
 * 3. ouvrir un nouveau train quand assez de fiches attendent.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { empreinteFichier, testsEffaces } from '../packages/core/src/traduction.ts'
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  or,
  sql,
} from '../packages/db/node_modules/drizzle-orm'
import { createDb, deskTask, workError, workSubmission } from '../packages/db/src/index.ts'
import { avisEnVigueur, CLES, lireVerdict } from './lib/verdict.ts'

export const REPO = 'theonaciri/bugdeloi'
const BRANCHE = 'train/'
export const REGLAGES = {
  /**
   * Fichiers par train. La relecture dure une à deux minutes, quelle que soit la taille : sur 134 relevées du 16 au
   * 22/12/2026, aucune n'a duré plus. Ce jour-là, 19 traductions jugées sans défaut dans deux lots de 25 et 21 sont
   * revenues par lots de 4 au plus : 12 ont reçu une remarque.
   */
  taille: { analyst: 4, translate: 4 },
  /** Un train part à moitié plein, ou quand le plus ancien dépôt attend depuis `attenteMs`. */
  attenteMs: 10 * 60_000,
  trainsOuverts: 8,
  trainsBloques: 3,
  /** La relecture vient en deux minutes. Au-delà de ce délai, si une PR plus récente a eu la sienne, ce train a été oublié. */
  oubliMs: 20 * 60_000,
}
const FICHE =
  /^corpus\/(?:analyses\/LEGIARTI\d{12}(?:\.v\d+)?\.md|(?:cgi|css|cch|ct|casf|cr|ccons|cmf)\/[\w./-]+\/article_[\w.-]+\.catala_fr)$/
const EXIGES = ['verify', 'corpus-check', 'coderabbit-gate']

export interface Train {
  number: number
  head: string
  branch: string
  createdAt: number
  /** État de chaque contrôle exigé ; absent : pas encore lancé. */
  checks: Record<string, 'success' | 'failure' | 'pending'>
  /** Commits qui portent un verdict signé et complet de la famille attendue (l'intégrateur ne dépose jamais de revue). */
  relectures: string[]
  /** Familles qui ont écrit les fiches de ce train. */
  auteurs?: string[]
  /** Une revue demande des changements : seul un humain ou un nouvel avis la lève. */
  bloque: boolean
  /** GitHub n'a pas tout renvoyé (pagination) : aucune décision n'est sûre. */
  tronque: boolean
  remarques: { thread: string; path: string; body: string; robot: boolean }[]
  fichiers: string[]
  /** Fichiers modifiés, supprimés ou au contenu différent de la base : le train n'ajoute que ses fiches. */
  alteres: string[]
  /** Fiches que la base rattache à ce train. Les autres fichiers de la PR sont à retirer. */
  attendus: string[]
  /** Fichiers de ce train déjà rendus au guichet. */
  rendus?: string[]
  /** Une tentative à ce SHA a pu atteindre GitHub sans verdict local. */
  intentionFusion?: boolean
}

export type Decision =
  | { action: 'retirer'; paths: string[] }
  | { action: 'detacher'; paths: string[] }
  | { action: 'clore' }
  | { action: 'fusionner' }
  | { action: 'examiner'; raison: string }
  | { action: 'attendre'; raison: string }

const EN_LETTRES = ['une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix']

/**
 * Nombre de fichiers qu'une revue dit avoir lus, 0 si elle n'annonce aucune relecture achevée (docs/review/consignes-corpus.md) :
 * « Relecture terminée au SHA … » vaut pour toute la PR, « Relecture statique des quatre fiches au SHA … » pour quatre fichiers.
 * Le SHA est celui du commit commenté. Un compte rendu en cours, partiel ou sans nombre ne compte pas.
 */
export function fichiersRelus({ body, commit }: { body: string; commit: { oid: string } | null }): number {
  // Forme fermée : le nombre porte sur des fichiers, et rien ne s'intercale entre l'annonce, le SHA et la ponctuation.
  const annonce =
    /^[\s#*>]*(?:relecture (terminée)|(?:relecture|revue) statique (?:des (\p{L}+|\d+) (?:fichiers|fiches|traductions|analyses)|de la (?:fiche|traduction)|du fichier)(?: N[12]| v\d+)*) au SHA `?([0-9a-f]{7,40})`?(?=\s?[.,:]|\s*$)([^.;]*)/iu.exec(
      body,
    )
  if (!commit || !annonce || !commit.oid.startsWith((annonce[3] ?? '').toLowerCase())) return 0
  // Filet, au cas où la suite dirait que rien n'a été lu.
  if (
    /impossible|inaccessible|incompl[eè]t|partielle|interrompue|reportée|je (?:poursuis|continue|passe)|reste(?:nt)? à (?:lire|relire|examiner)|pas (?:re)?lu|pas pu (?:l[ae]s? |tout )?(?:re)?lire/i.test(
      body.slice(0, 400),
    ) ||
    /en cours|à suivre/i.test(annonce[4] ?? '')
  )
    return 0
  if (annonce[1]) return Number.POSITIVE_INFINITY
  // « de la fiche », « d'une traduction » : un seul fichier.
  const nombre = annonce[2] ?? '1'
  return /^\d+$/.test(nombre) ? Number(nombre) : EN_LETTRES.indexOf(nombre.toLowerCase()) + 1
}
/**
 * Famille dont le verdict décide d'un train : OpenAI (Dot), sauf si elle a écrit une de ses fiches. Toutes les relectures sont déposées
 * par le même compte GitHub : sans cette signature, l'intégrateur prenait n'importe laquelle pour l'avis attendu (#1652, #1654).
 */
export function relecteurAttendu(auteurs: readonly string[]): string | null {
  return ['openai', 'anthropic'].find((f) => !auteurs.includes(f)) ?? null
}
/**
 * Dépôts qui peuvent former un même train : ceux qu'un même relecteur peut juger. Un train mixte openai et anthropic n'aurait
 * aucun relecteur admissible et resterait ouvert sans fin. Le lot du plus ancien dépôt vient en premier.
 */
export function lotsParRelecteur<T extends { family: string }>(depots: readonly T[]): T[][] {
  return [...Map.groupBy(depots, (d) => relecteurAttendu([d.family])).values()]
}
const ATTEND_RELECTURE = 'verdict signé attendu'
const CONTROLE_ECHOUE = 'un contrôle exigé a échoué'

/** Que faire d'un train ouvert. Pure : toutes les branches sont testées. */
export function decider(train: Train): Decision {
  if (train.tronque)
    return { action: 'examiner', raison: 'trop de fils, de fichiers ou de contrôles pour décider' }
  const attendus = new Set(train.attendus)
  if (train.fichiers.some((f) => !FICHE.test(f)))
    return { action: 'examiner', raison: 'la PR touche un fichier hors du corpus' }
  if (train.alteres.length > 0)
    return { action: 'examiner', raison: `contenu changé hors du guichet : ${train.alteres.join(', ')}` }
  // Fiches mises en cause, et fiches déjà rendues en base dont le retrait n'a pas atteint GitHub.
  const enCause = train.remarques.map((r) => r.path).filter((p) => attendus.has(p))
  const orphelines = train.fichiers.filter((f) => !attendus.has(f))
  if (enCause.length + orphelines.length > 0)
    return { action: 'retirer', paths: [...new Set([...enCause, ...orphelines])] }
  // Une fiche attendue qui n'est plus dans la PR ne sera pas fusionnée : elle doit repartir.
  const absentes = train.attendus.filter((p) => !train.fichiers.includes(p))
  if (absentes.length > 0) return { action: 'detacher', paths: absentes }
  if (train.intentionFusion)
    return {
      action: 'examiner',
      raison:
        'tentative de fusion au même SHA sans verdict certain : PR OPEN ; confirmer le sort de la demande GitHub avant toute relance, ou fermer/changer la tête en connaissance de cause',
    }
  if (train.remarques.some((r) => !FICHE.test(r.path)))
    return { action: 'examiner', raison: 'une remarque ne vise aucune fiche du train' }
  // Seul CodeRabbit clôt ses propres fils (AGENTS.md §10).
  if (train.remarques.some((r) => r.robot)) return { action: 'attendre', raison: 'fil de CodeRabbit à clore' }
  if (train.remarques.length > 0) return { action: 'clore' }
  if (train.bloque) return { action: 'examiner', raison: 'une revue demande des changements' }
  const etats = EXIGES.map((name) => train.checks[name] ?? 'pending')
  if (etats.includes('failure')) return { action: 'examiner', raison: CONTROLE_ECHOUE }
  if (etats.includes('pending')) return { action: 'attendre', raison: 'contrôles en cours' }
  if (train.relectures.length > 0) return { action: 'fusionner' }
  return { action: 'attendre', raison: ATTEND_RELECTURE }
}

/** Fiches citées par les diagnostics de check-corpus-pr et check-sheets. */
export function fichesEnErreur(sortie: string, paths: string[]): Map<string, string> {
  const enErreur = new Map<string, string>()
  for (const ligne of sortie.split('\n')) {
    if (!/ECHEC|DOUBLON|MIGRATION/.test(ligne)) continue
    for (const path of paths) {
      const id = /LEGIARTI\d{12}/.exec(path)?.[0]
      // Le contrôle du corpus écrit ses chemins depuis corpus/.
      const vise = ligne.includes(path.replace(/^corpus\//, '')) || (id && ligne.includes(id))
      if (vise && !enErreur.has(path)) enErreur.set(path, ligne.trim().slice(0, 600))
    }
  }
  return enErreur
}

/** Un commit par famille et modèle : la provenance de chaque fiche reste lisible (AGENTS.md §6). */
const VERBES = { analyst: 'Analyser', translate: 'Traduire' } as const
type Role = keyof typeof VERBES

export function messageCommit(
  depots: {
    taskId: string
    family: string
    model: string
    role: string
    auteur?: string | undefined
    remaniee?: boolean
  }[],
): string {
  const [premier] = depots
  if (!premier) throw new Error('Commit sans dépôt')
  return [
    `${VERBES[premier.role as Role]} ${depots.length} article${depots.length > 1 ? 's' : ''} au guichet (${premier.model})`,
    '',
    ...depots.map((d) => `BugDeLoi-Task: ${d.taskId}`),
    ...depots.flatMap((d) =>
      d.auteur
        ? [
            d.remaniee
              ? `BugDeLoi-Origine: ${d.taskId}, proposition initiale de « ${d.auteur} » par /api/traductions, corrigée ou arbitrée au guichet`
              : `BugDeLoi-Origine: ${d.taskId}, dépôt externe par /api/traductions, auteur « ${d.auteur} »`,
          ]
        : [],
    ),
    // Gardé par la fusion en un seul commit : l'auteur reste nommé sur main.
    ...[...new Set(depots.flatMap((d) => (d.auteur ? [`Co-authored-by: ${signature(d.auteur)}`] : [])))],
    `BugDeLoi-Role: ${premier.role}`,
    `BugDeLoi-Family: ${premier.family}`,
    `BugDeLoi-Model: ${premier.model}`,
  ].join('\n')
}

// ─── Accès GitHub et Git ────────────────────────────────────────────────────────────────────────

const RACINE = process.env.BUGDELOI_INTEGRATEUR_DIR ?? join(homedir(), '.local/share/bugdeloi/integrateur')
export const DEPOT = join(RACINE, 'depot')
const dryRun = process.argv.includes('--dry-run')
const retraitsSeuls = process.argv.includes('--retirer')
const log = (message: string) => console.log(`[intégrateur] ${message}`)

function commande(
  args: string[],
  cwd = DEPOT,
  tolere = false,
  timeout = 120_000,
): { ok: boolean; sortie: string } {
  const r = Bun.spawnSync(args, { cwd, stdout: 'pipe', stderr: 'pipe', timeout })
  const sortie = `${r.stdout.toString()}${r.success ? '' : r.stderr.toString()}`.trim()
  if (!r.success && !tolere) throw new Error(`${args.slice(0, 3).join(' ')} : ${sortie.slice(-600)}`)
  return { ok: r.success, sortie }
}
/** Référence exacte de l'image Catala locale, la même que celle de l'éditeur en ligne. */
const IMAGE = process.env.BDL_CATALA_IMAGE ?? 'localhost/bugdeloi-catala:1.3.2'
const git = (...args: string[]) => commande(['git', ...args]).sortie
function graphql<T>(query: string, variables: Record<string, string | number> = {}, timeout = 120_000): T {
  const champs = Object.entries(variables).flatMap(([k, v]) => [
    typeof v === 'number' ? '-F' : '-f',
    `${k}=${v}`,
  ])
  const { sortie } = commande(
    ['gh', 'api', 'graphql', '-f', `query=${query}`, ...champs],
    RACINE,
    false,
    timeout,
  )
  return (JSON.parse(sortie) as { data: T }).data
}

function preparerDepot() {
  mkdirSync(RACINE, { recursive: true })
  if (!existsSync(join(DEPOT, '.git')))
    commande(['git', 'clone', '--quiet', '--filter=blob:none', `git@github.com:${REPO}.git`, DEPOT], RACINE)
  git('fetch', '--quiet', '--prune', 'origin')
}
function placer(branche: string, depart: string) {
  git('switch', '--quiet', '--discard-changes', '--force-create', branche, depart)
  git('clean', '--quiet', '-fd', 'corpus')
}

type Page<T> = { totalCount: number; nodes: T[] }
type NoeudPr = {
  number: number
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  headRefOid: string
  mergedAt: string | null
  headRefName: string
  baseRefName: string
  isCrossRepository: boolean
  createdAt: string
  commits: {
    nodes: {
      commit: {
        statusCheckRollup: {
          contexts: Page<{
            __typename: string
            name?: string
            context?: string
            status?: string
            conclusion?: string | null
            state?: string
            checkSuite?: { workflowRun: { databaseId: number } | null } | null
          }>
        } | null
      }
    }[]
  }
  files: Page<{ path: string; changeType: string }>
  reviews: Page<{
    body: string
    state: string
    authorAssociation: string
    author: { login: string } | null
    commit: { oid: string } | null
    comments?: { totalCount: number }
    /** Date de la dernière modification du corps ; vide s'il est d'origine. */
    lastEditedAt?: string | null
    submittedAt?: string | null
  }>
  reviewThreads: Page<{
    id: string
    isResolved: boolean
    path: string
    comments: { nodes: { body: string; author: { login: string } | null }[] }
  }>
}

const CHAMPS = `number state headRefOid mergedAt headRefName baseRefName isCrossRepository createdAt
  commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){totalCount nodes{__typename
    ... on CheckRun{name status conclusion checkSuite{workflowRun{databaseId}}} ... on StatusContext{context state}}}}}}}
  files(first:100){totalCount nodes{path changeType}}
  reviews(first:100){totalCount nodes{body submittedAt lastEditedAt state authorAssociation author{login} commit{oid} comments{totalCount}}}
  reviewThreads(first:100){totalCount nodes{id isResolved path comments(first:1){nodes{body author{login}}}}}`

/** PR du dépôt, vers main, dont la branche est un train enregistré. Toute autre PR est ignorée. */
function lirePr(branche: string, timeout = 120_000): NoeudPr | undefined {
  const [owner, name] = REPO.split('/') as [string, string]
  const data = graphql<{ repository: { pullRequests: { nodes: NoeudPr[] } } }>(
    `query($owner:String!,$name:String!,$branche:String!){repository(owner:$owner,name:$name){
      pullRequests(headRefName:$branche,baseRefName:"main",first:10,orderBy:{field:CREATED_AT,direction:DESC}){nodes{${CHAMPS}}}}}`,
    { owner, name, branche },
    timeout,
  )
  return data.repository.pullRequests.nodes.find((pr) => !pr.isCrossRepository && pr.headRefName === branche)
}

function branchesOuvertes(prefixe = BRANCHE): string[] {
  const { sortie } = commande(
    [
      'gh',
      'pr',
      'list',
      '--repo',
      REPO,
      '--state',
      'open',
      '--limit',
      '200',
      '--json',
      'headRefName,isCrossRepository',
    ],
    RACINE,
  )
  return (JSON.parse(sortie) as { headRefName: string; isCrossRepository: boolean }[])
    .filter((pr) => !pr.isCrossRepository && pr.headRefName.startsWith(prefixe))
    .map((pr) => pr.headRefName)
}

/**
 * `rendus` : fichiers de ce train déjà rendus au guichet. Si leur retrait n'a pas atteint GitHub, une traduction reprise y
 * figure encore comme fichier modifié : elle doit être retirée, pas prise pour un changement inconnu.
 */
export function lireTrain(
  pr: NoeudPr,
  attendus: string[],
  rendus: string[] = [],
  auteurs: string[] = [],
  cles = CLES,
): Train {
  const checks: Train['checks'] = {}
  const executions: Record<string, number> = {}
  const contextes = pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts
  for (const c of contextes?.nodes ?? []) {
    const nom = c.name ?? c.context ?? ''
    const etat =
      c.__typename === 'CheckRun'
        ? c.status !== 'COMPLETED'
          ? 'pending'
          : c.conclusion === 'SUCCESS'
            ? 'success'
            : 'failure'
        : c.state === 'SUCCESS'
          ? 'success'
          : c.state === 'PENDING' || c.state === 'EXPECTED'
            ? 'pending'
            : 'failure'
    // Rouvrir une PR relance la CI sur le même commit, avec le `main` du moment : seule compte l'exécution créée en dernier.
    // Relancer une ancienne la date d'aujourd'hui mais garde son vieux `main` ; son numéro, lui, ne change pas.
    const execution = c.checkSuite?.workflowRun?.databaseId ?? 0
    const connue = executions[nom]
    if (connue !== undefined && execution < connue) continue
    // Même exécution, ou contrôles sans exécution : tous doivent réussir.
    const pire = { success: 0, pending: 1, failure: 2 }
    const deja = execution === connue ? checks[nom] : undefined
    executions[nom] = execution
    checks[nom] = deja && pire[deja] > pire[etat] ? deja : etat
  }
  const duDepot = pr.reviews.nodes.filter((r) =>
    ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(r.authorAssociation),
  )
  const famille = relecteurAttendu(auteurs)
  // Un refus authentique compte même s'il a été déposé depuis un compte étranger au dépôt : la signature suffit pour bloquer.
  const avecRefus = pr.reviews.nodes.filter(
    (r) => duDepot.includes(r) || lireVerdict(r.body, cles)?.avis === 'defavorable',
  )
  const avisSigne = famille && avisEnVigueur(avecRefus, { depot: REPO, pr: pr.number, famille }, cles)
  // Zéro défaut, sur la tête exacte. Un avis qui en compte ne dit pas lesquels, et clore un fil n'est pas corriger : après un retrait, la
  // PR restante est relue et signée de nouveau.
  const autorisee =
    avisSigne &&
    avisSigne.verdict.commit === pr.headRefOid &&
    avisSigne.verdict.defauts === 0 &&
    avisSigne.revue.comments?.totalCount === 0 &&
    (avisSigne.revue.state === 'COMMENTED' || avisSigne.revue.state === 'APPROVED') &&
    fichiersRelus(avisSigne.revue) >= Math.max(1, pr.files.totalCount)
  const avis = new Map<string, string>()
  for (const r of duDepot)
    if (r.state !== 'COMMENTED' && r.state !== 'PENDING') avis.set(r.author?.login ?? '', r.state)
  const pages = [pr.files, pr.reviews, pr.reviewThreads, ...(contextes ? [contextes] : [])]
  return {
    number: pr.number,
    head: pr.headRefOid,
    branch: pr.headRefName,
    createdAt: Date.parse(pr.createdAt),
    checks,
    // Seul compte l'avis authentifié en vigueur de la famille attendue, sur la tête du train.
    relectures: autorisee ? [pr.headRefOid] : [],
    auteurs,
    // Le dernier avis tranché de chaque relecteur compte, pas ceux qu'il a remplacés.
    bloque: [...avis.values()].includes('CHANGES_REQUESTED'),
    tronque: pages.some((p) => p.totalCount > p.nodes.length),
    remarques: pr.reviewThreads.nodes
      .filter((t) => !t.isResolved)
      .map((t) => ({
        thread: t.id,
        path: t.path,
        body: t.comments.nodes[0]?.body ?? '',
        robot: /^coderabbit/i.test(t.comments.nodes[0]?.author?.login ?? ''),
      })),
    fichiers: pr.files.nodes.map((f) => f.path),
    // Une traduction reprise remplace le fichier publié ; son contenu est ensuite comparé à celui de la base.
    alteres: pr.files.nodes
      .filter(
        (f) =>
          f.changeType !== 'ADDED' &&
          !(
            f.changeType === 'MODIFIED' &&
            f.path.endsWith('.catala_fr') &&
            [...attendus, ...rendus].includes(f.path)
          ),
      )
      .map((f) => f.path),
    attendus,
    rendus,
  }
}

// ─── Actions ────────────────────────────────────────────────────────────────────────────────────

const { db, sql: client } = createDb()

type Depot = typeof workSubmission.$inferSelect
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** La relecture vise la fiche d'analyse, pas la traduction (« Fiche : … »). */
export function viseLaFiche(note: string): boolean {
  return /^[\s*_]*fiche[\s*_]*:/im.test(note)
}

/**
 * Une traduction ne peut pas corriger la fiche qu'elle suit : elle attend, et une révision de la fiche s'ouvre avec
 * la remarque. Le guichet la redistribue quand la nouvelle version est en ligne.
 */
async function ouvrirRevision(tx: Tx, d: Depot, note: string) {
  const [tache] = await tx.select().from(deskTask).where(eq(deskTask.id, d.taskId))
  if (!tache) return
  const version = Number(/Interface `[^`]+@v(\d+)`/.exec(d.content)?.[1] ?? 1) + 1
  await tx
    .insert(deskTask)
    .values({
      id: `analyst-${d.node}-v${version}`,
      role: 'analyst',
      priority: 30,
      payload: {
        ...tache.payload,
        interface: null,
        blind_to: [],
        allowed_paths: [`analyses/${d.node}.v${version}.md`],
        revision: { version, motif: note.slice(0, 4000) },
        retraduction: undefined,
      },
    })
    .onConflictDoNothing()
}

/** Rend des fiches au guichet avec la remarque : la prochaine tâche servie est leur correction. */
async function rendreAuGuichet(depots: Depot[], notes: Map<string, string>, source: 'relecture' | 'ci') {
  if (depots.length === 0) return
  await db.transaction(async (tx) => {
    for (const d of depots) {
      const note = notes.get(d.path) ?? 'Fiche à reprendre.'
      const fiche = d.role === 'translate' && source === 'relecture' && viseLaFiche(note)
      if (fiche) await ouvrirRevision(tx, d, note)
      await tx.update(workSubmission).set({ status: 'refusee', note }).where(eq(workSubmission.id, d.id))
      await tx.insert(workError).values({
        source,
        taskId: d.taskId,
        role: d.role,
        session: d.session,
        model: d.model,
        code: source === 'ci' ? 'CI' : 'RELECTURE',
        message: note.slice(0, 2000),
        directives: d.directives,
      })
      await tx
        .update(deskTask)
        .set({
          completedAt: null,
          submittedLeaseDigest: null,
          releaseReason: null,
          // -2 : attend une nouvelle version de la fiche (PAUSE.attendFiche dans travail.ts).
          priority: fiche ? -2 : 30,
          touchedAt: sql`now()`,
        })
        .where(eq(deskTask.id, d.taskId))
    }
  })
  log(`${depots.length} fiche(s) rendue(s) au guichet`)
}

const depotsDuTrain = (branche: string) =>
  db
    .select()
    .from(workSubmission)
    .where(and(eq(workSubmission.train, branche), eq(workSubmission.status, 'en_pr')))
    .orderBy(asc(workSubmission.id))

function repondreEtClore(thread: string, body: string) {
  graphql(
    `mutation($t:ID!,$b:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$t,body:$b}){comment{id}}}`,
    { t: thread, b: body },
  )
  graphql(`mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{id}}}`, { t: thread })
}

function fermer(train: Train, motif: string) {
  commande(
    ['gh', 'pr', 'close', String(train.number), '--repo', REPO, '--comment', motif, '--delete-branch'],
    RACINE,
  )
}

/** Commit de main d'où part une branche : c'est à lui que GitHub compare les fichiers d'une PR. */
function pointDeDepart(tete: string, cwd = DEPOT): string {
  return commande(['git', 'merge-base', 'origin/main', tete], cwd).sortie
}

/**
 * Remet des fichiers dans l'état où la branche les a trouvés. Un fichier déjà publié revient à cette version : le
 * supprimer retirerait l'ancienne traduction, et prendre celle de main, qui a pu avancer, le laisserait dans la PR.
 */
export function remettreAuDepart(paths: string[], cwd = DEPOT) {
  const depart = pointDeDepart('HEAD', cwd)
  const publies = paths.filter((p) => commande(['git', 'cat-file', '-e', `${depart}:${p}`], cwd, true).ok)
  const nouveaux = paths.filter((p) => !publies.includes(p))
  if (publies.length) commande(['git', 'checkout', '--quiet', depart, '--', ...publies], cwd)
  if (nouveaux.length) commande(['git', 'rm', '--quiet', '--', ...nouveaux], cwd)
}

/** Le site sert-il déjà ce fichier de main ? L'intégrateur tourne depuis la version déployée : c'est son propre corpus. */
export function siteAJour(path: string, publie: string, version = join(import.meta.dir, '..')): boolean {
  const servi = join(version, path)
  return existsSync(servi) && empreinteFichier(readFileSync(servi, 'utf8')) === empreinteFichier(publie)
}

type Reprise = NonNullable<(typeof deskTask.$inferSelect)['payload']['retraduction']>

/**
 * Une reprise peut-elle remplacer le fichier de main ? Seulement si elle est partie de ce fichier exact, et si chaque test
 * en ligne y est encore. Le guichet sert parfois un corpus en retard sur main : une date ne le verrait pas.
 */
export function depassee(reprise: Reprise, publie: string, nouveau: string): boolean {
  return (
    reprise.base !== empreinteFichier(publie) || testsEffaces(publie.replace(/\r/g, ''), nouveau).length > 0
  )
}

const reprisesDe = async (depots: Depot[]) =>
  new Map(
    depots.length
      ? (
          await db
            .select({ id: deskTask.id, payload: deskTask.payload })
            .from(deskTask)
            .where(
              inArray(
                deskTask.id,
                depots.map((d) => d.taskId),
              ),
            )
        ).flatMap((t) => (t.payload.retraduction ? [[t.id, t.payload.retraduction] as const] : []))
      : [],
  )

/** Fait recommencer des reprises depuis la version en ligne : leur fichier a changé, elles effaceraient ce changement. */
export async function recommencer(depots: Depot[]) {
  for (const d of depots)
    await db.transaction(async (tx) => {
      await tx
        .update(workSubmission)
        .set({ status: 'ecartee', note: 'Le fichier a changé sur main entre-temps.' })
        .where(eq(workSubmission.id, d.id))
      await tx
        .update(deskTask)
        .set({
          completedAt: null,
          submittedLeaseDigest: null,
          releaseReason: null,
          priority: 30,
          payload: sql`jsonb_set(${deskTask.payload} #- '{retraduction,base}', '{retraduction,depuis}', to_jsonb(now()))`,
          touchedAt: sql`now()`,
        })
        .where(eq(deskTask.id, d.taskId))
    })
  if (depots.length) log(`${depots.length} reprise(s) à recommencer : fichier changé sur main`)
}

/**
 * Train ouvert dont un fichier a changé sur main depuis son départ : il serait en conflit, ou écraserait ce changement. Une
 * reprise redevient « retenue » : l'ouverture d'un train la fera recommencer quand le site servira la version de main. Tout
 * autre dépôt est écarté. Le fichier, que la base n'attend plus, est ensuite retiré de la PR.
 */
async function sortirDepasses(branche: string) {
  const depart = pointDeDepart(`origin/${branche}`)
  const depasses = (await depotsDuTrain(branche)).filter(
    (d) => !commande(['git', 'diff', '--quiet', depart, 'origin/main', '--', d.path], DEPOT, true).ok,
  )
  const reprises = await reprisesDe(depasses)
  for (const d of depasses)
    await db
      .update(workSubmission)
      .set(
        reprises.has(d.taskId)
          ? { status: 'retenue', prNumber: null }
          : { status: 'ecartee', note: 'Le fichier a changé sur main entre-temps.' },
      )
      .where(eq(workSubmission.id, d.id))
  if (depasses.length) log(`${depasses.length} fichier(s) changé(s) sur main depuis le départ de ${branche}`)
}

/**
 * Compose un train : les plus anciens dépôts qui peuvent partir. Une reprise dépassée attend que le site serve la version de
 * main, puis recommence ; elle ne retient jamais les dépôts suivants.
 */
export function composer<T>(
  depots: T[],
  etat: (d: T) => 'partir' | 'attendre' | 'recommencer' | 'abandonner',
  taille: number,
) {
  const tri = Map.groupBy(depots, etat)
  return {
    partent: (tri.get('partir') ?? []).slice(0, taille),
    attendent: tri.get('attendre') ?? [],
    recommencent: tri.get('recommencer') ?? [],
    abandonnes: tri.get('abandonner') ?? [],
  }
}

/** Retire des fichiers de la branche. Sans fichier restant, la PR est fermée. */
function retirerDeLaBranche(train: Train, paths: string[], motif: string) {
  const presents = paths.filter((p) => train.fichiers.includes(p))
  if (presents.length === train.fichiers.length) return fermer(train, motif)
  if (presents.length === 0) return
  placer(train.branch, `origin/${train.branch}`)
  remettreAuDepart(presents)
  const titre = `Retirer ${presents.length} fiche(s) du train`
  git(
    'commit',
    '--quiet',
    '-m',
    `${titre}\n\n${motif}\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: local-autre`,
  )
  git('push', '--quiet', 'origin', `HEAD:refs/heads/${train.branch}`)
}

/** Base d'abord, GitHub ensuite : après une interruption, la fiche n'est plus attendue et le retrait se refait. */
async function retirer(train: Train, paths: string[]) {
  const notes = new Map<string, string>()
  for (const r of train.remarques) notes.set(r.path, [notes.get(r.path), r.body].filter(Boolean).join('\n\n'))
  const depots = (await depotsDuTrain(train.branch)).filter(
    (d) => notes.has(d.path) && paths.includes(d.path),
  )
  await rendreAuGuichet(depots, notes, 'relecture')
  retirerDeLaBranche(train, paths, 'Ces fiches repartent au guichet avec la remarque de relecture.')
}

/** Fils ouverts sur des fiches qui ont quitté la PR : le défaut n'y est plus. */
function clore(train: Train) {
  for (const r of train.remarques)
    repondreEtClore(
      r.thread,
      'Fiche retirée de cette PR et rendue au guichet avec cette remarque. Sa correction viendra dans une autre PR.',
    )
}

/** Git réécrit CRLF en LF : seule cette fin de ligne est ignorée. Un retour chariot isolé reste un caractère du texte. */
export function memeContenu(depose: string, enPr: string): boolean {
  const normaliser = (t: string) => t.replace(/\r\n/g, '\n').trim()
  return normaliser(depose) === normaliser(enPr)
}

/** État complet d'un train : PR relue sur GitHub, fiches attendues en base, relectures encore valables. */
async function etatDuTrain(branche: string, pr: NoeudPr): Promise<Train & { depots: Depot[] }> {
  const depots = await depotsDuTrain(branche)
  const rendus = await db
    .select({ path: workSubmission.path })
    .from(workSubmission)
    .where(
      and(
        eq(workSubmission.train, branche),
        inArray(workSubmission.status, ['refusee', 'ecartee', 'retenue']),
      ),
    )
  const train = lireTrain(
    pr,
    depots.map((d) => d.path),
    rendus.map((d) => d.path),
    [...new Set(depots.map((d) => d.family))],
  )
  commande(['git', 'fetch', '--quiet', 'origin', train.head], DEPOT, true)
  const changes = depots.filter((d) => {
    if (!train.fichiers.includes(d.path)) return false
    const lu = commande(['git', 'show', `${train.head}:${d.path}`], DEPOT, true)
    return !lu.ok || !memeContenu(d.content, lu.sortie)
  })
  return {
    ...train,
    depots,
    intentionFusion: depots.some((d) => intention(d.note) === train.head),
    alteres: [...new Set([...train.alteres, ...changes.map((d) => d.path)])],
  }
}

/** Marqueur persistant d'une tentative : si le processus meurt après l'appel GitHub, ne pas retenter à l'aveugle. */
const INTENTION_FUSION = /(?:^|\n)\[bdl-fusion-intent:([a-f0-9]{40})\](?=\n|$)/
const intention = (t: string | null) => INTENTION_FUSION.exec(t ?? '')?.[1]
const sansIntention = (t: string | null) => (t ?? '').replace(INTENTION_FUSION, '').trim() || null
const avecIntention = (t: string | null, head: string) =>
  [sansIntention(t), `[bdl-fusion-intent:${head}]`].filter(Boolean).join('\n')

/** Empreintes exactes lues lors du contrôle Git lent. Ni une autre ligne du même article ni un texte réécrit ne convient. */
function memeDepot(a: Depot, b: Depot): boolean {
  return (
    a.id === b.id &&
    a.taskId === b.taskId &&
    a.path === b.path &&
    a.node === b.node &&
    a.role === b.role &&
    a.textSha256 === b.textSha256 &&
    a.content === b.content &&
    a.family === b.family &&
    a.reviewerFamily === b.reviewerFamily &&
    a.step === b.step &&
    a.prNumber === b.prNumber &&
    a.leaseDigest === b.leaseDigest &&
    a.integratedAt === null &&
    b.integratedAt === null
  )
}

/** Verrouille les seules tâches du train, puis ses dépôts, dans le même ordre que le guichet (task, submission).
 * NOWAIT : aucune attente contre un bail en cours ou un autre intégrateur, aucune fusion en cas de doute.
 */
async function verrouillerTrain(tx: Tx, train: Train, attendus: Depot[]): Promise<Depot[] | null> {
  const ids = attendus.map((d) => d.id)
  const taches = [...new Set(attendus.map((d) => d.taskId))].sort()
  if (
    ids.length === 0 ||
    new Set(ids).size !== ids.length ||
    new Set(train.fichiers).size !== attendus.length ||
    !attendus.every((d) => train.fichiers.includes(d.path)) ||
    new Set(attendus.map((d) => d.path)).size !== ids.length
  )
    return null
  const verrouillees = await tx
    .select()
    .from(deskTask)
    .where(inArray(deskTask.id, taches))
    .orderBy(asc(deskTask.id))
    .for('update', { noWait: true })
  if (
    verrouillees.length !== taches.length ||
    !attendus.every((d) => {
      const t = verrouillees.find((v) => v.id === d.taskId)
      return (
        t &&
        t.completedAt !== null &&
        t.leaseDigest === null &&
        t.payload.node === d.node &&
        t.payload.legal_units.some((u) => u.legiarti === d.node && u.text_sha256 === d.textSha256)
      )
    })
  )
    return null
  const frais = await tx
    .select()
    .from(workSubmission)
    .where(and(eq(workSubmission.train, train.branch), eq(workSubmission.status, 'en_pr')))
    .orderBy(asc(workSubmission.id))
    .for('update', { noWait: true })
  if (frais.length !== ids.length || !frais.every((d) => attendus.some((a) => memeDepot(a, d)))) return null
  if (
    frais.some(
      (d) =>
        (d.prNumber !== null && d.prNumber !== train.number) ||
        (d.role === 'analyst' && (!d.reviewerFamily || d.reviewerFamily === d.family)),
    )
  )
    return null
  return frais
}

const verrouOccupe = (e: unknown) => {
  // Drizzle peut encapsuler l'erreur Postgres dans cause.
  for (let x = e, i = 0; x && typeof x === 'object' && i < 4; i++, x = (x as { cause?: unknown }).cause)
    if ((x as { code?: string }).code === '55P03') return true
  return false
}

type ResultatFusion = 'fusionnee' | 'invalidee' | 'incertaine'
type ActionsFusion = {
  /** Dernière lecture distante : mêmes fichiers, même SHA, contrôles et revue encore valables. */
  relire: () => boolean | Promise<boolean>
  /** Date de la fusion réellement constatée sur GitHub ; null si résultat externe incertain. */
  fusionner: () => Date | null | Promise<Date | null>
}

/** Entrée transactionnelle du train. Deux étapes : intention durable, puis verrou + décision + fusion constatée.
 * La fenêtre entre les deux ne donne aucun droit de fusion : relecture de toutes les lignes sous verrou.
 */
export async function fusionSousVerrou(
  base: Pick<typeof db, 'transaction'>,
  train: Train,
  attendus: Depot[],
  actions: ActionsFusion,
): Promise<ResultatFusion> {
  if (train.intentionFusion) return 'incertaine'
  if (!/^[a-f0-9]{40}$/.test(train.head) || decider(train).action !== 'fusionner') return 'invalidee'
  const txConfig = { accessMode: 'read write' } as const
  let prepare: ResultatFusion | 'prepare'
  try {
    prepare = await base.transaction(async (tx) => {
      const frais = await verrouillerTrain(tx, train, attendus)
      if (!frais) return 'invalidee'
      // Une tentative précédente au même SHA peut avoir atteint GitHub malgré la réponse perdue.
      if (frais.some((d) => intention(d.note) === train.head)) return 'incertaine'
      for (const d of frais)
        await tx
          .update(workSubmission)
          .set({ note: avecIntention(d.note, train.head) })
          .where(eq(workSubmission.id, d.id))
      return 'prepare'
    }, txConfig)
  } catch (e) {
    if (verrouOccupe(e)) return 'invalidee'
    throw e
  }
  if (prepare !== 'prepare') return prepare
  let appel = false
  let resultat: ResultatFusion
  try {
    resultat = await base.transaction(async (tx) => {
      const frais = await verrouillerTrain(tx, train, attendus)
      if (!frais || frais.some((d) => intention(d.note) !== train.head) || !(await actions.relire()))
        return 'invalidee'
      appel = true
      const fusion = await actions.fusionner()
      if (!fusion || !Number.isFinite(fusion.getTime())) return 'incertaine'
      for (const d of frais)
        await tx
          .update(workSubmission)
          .set({
            status: 'integree',
            prNumber: train.number,
            integratedAt: fusion,
            note: sansIntention(d.note),
          })
          .where(eq(workSubmission.id, d.id))
      return 'fusionnee'
    }, txConfig)
  } catch (e) {
    if (appel) {
      log(
        `train #${train.number} : tentative de fusion sans verdict certain, à réconcilier (${String(e).slice(0, 300)})`,
      )
      return 'incertaine'
    }
    if (!verrouOccupe(e))
      log(`train #${train.number} : contrôle avant appel interrompu (${String(e).slice(0, 300)})`)
    resultat = 'invalidee'
  }
  if (resultat === 'invalidee') {
    // Aucun appel de fusion n'a eu lieu. Nettoyer notre seule intention ; ne pas modifier les statuts changés.
    await base.transaction(async (tx) => {
      const lignes = await tx
        .select()
        .from(workSubmission)
        .where(
          inArray(
            workSubmission.id,
            attendus.map((d) => d.id),
          ),
        )
        .orderBy(asc(workSubmission.id))
        .for('update')
      for (const d of lignes)
        if (intention(d.note) === train.head && d.train === train.branch)
          await tx
            .update(workSubmission)
            .set({ note: sansIntention(d.note) })
            .where(eq(workSubmission.id, d.id))
    }, txConfig)
  }
  return resultat
}

/** Fusionne seulement au SHA relu et sous le verrou transactionnel des dépôts exacts. */
async function fusionner(branche: string) {
  const avant = lirePr(branche)
  if (avant?.state !== 'OPEN') return
  // Contrôles lents Git hors transaction ; seules les dernières requêtes GitHub bornées tiennent les lignes verrouillées.
  const train = await etatDuTrain(branche, avant)
  if (decider(train).action !== 'fusionner') return
  const resultat = await fusionSousVerrou(db, train, train.depots, {
    relire: () => {
      const pr = lirePr(branche, 15_000)
      if (pr?.state !== 'OPEN' || pr.headRefOid !== train.head || pr.number !== train.number) return false
      const frais = lireTrain(pr, train.attendus, train.rendus, train.auteurs)
      return (
        decider({
          ...frais,
          relectures: frais.relectures.filter((r) => train.relectures.includes(r)),
          alteres: train.alteres,
        }).action === 'fusionner'
      )
    },
    fusionner: () => {
      commande(
        [
          'gh',
          'pr',
          'merge',
          String(train.number),
          '--repo',
          REPO,
          '--squash',
          '--match-head-commit',
          train.head,
          '--subject',
          `${train.fichiers.every((f) => f.endsWith('.md')) ? 'Analyser' : 'Traduire'} ${train.fichiers.length} article${train.fichiers.length > 1 ? 's' : ''} au guichet (#${train.number})`,
          '--delete-branch',
        ],
        RACINE,
        true,
        30_000,
      )
      // Une erreur de transport ou une demande mise en file ne démontre pas une fusion. Relire même après une erreur.
      const pr = lirePr(branche, 15_000)
      return pr?.state === 'MERGED' &&
        pr.number === train.number &&
        pr.headRefOid === train.head &&
        pr.mergedAt
        ? new Date(pr.mergedAt)
        : null
    },
  })
  if (resultat !== 'fusionnee')
    return log(`train #${train.number} : fusion ${resultat}, revue/réconciliation requise`)
  log(`train #${train.number} fusionné`)
  commande(
    [
      'gh',
      'pr',
      'comment',
      String(train.number),
      '--repo',
      REPO,
      '--body',
      `Décision : fusion au SHA \`${train.head}\`. Motif : \`verify\`, \`corpus-check\` et \`coderabbit-gate\` verts, verdict indépendant signé reçu, aucun fil ouvert.`,
    ],
    RACINE,
    true,
  )
}

export interface Execution {
  id: number
  conclusion: string | null
  run_attempt: number
  head_branch: string
  workflow_id?: number
}

/**
 * Exécutions à relancer : un premier échec, ou un premier arrêt faute de temps, sur la branche du train. Un second n'est plus un
 * hasard. Une exécution remplacée par une plus récente ne se relance jamais : elle annulerait la bonne.
 */
export function aRelancer(executions: Execution[], branche: string): number[] {
  const duTrain = executions.filter((e) => e.head_branch === branche)
  return duTrain
    .filter(
      (e) =>
        ['failure', 'cancelled', 'timed_out'].includes(e.conclusion ?? '') &&
        e.run_attempt === 1 &&
        !duTrain.some((x) => x.workflow_id === e.workflow_id && x.id > e.id),
    )
    .map((e) => e.id)
}

/** Une branche se met à jour une seule fois : si son dernier commit est déjà une fusion de `main`, l'échec est réel. */
export const aMettreAJour = (parents: string, enRetard: number): boolean =>
  enRetard > 0 && parents.trim().split(/\s+/).length === 1

/**
 * Aucune fiche n'est en cause : l'échec peut venir de la machine (navigateur qui ne démarre pas, réseau). Chaque contrôle est
 * relancé une fois. Rend `false` si tout l'a déjà été.
 */
function relancerControles(train: Train): boolean {
  const { sortie } = commande(
    [
      'gh',
      'api',
      `repos/${REPO}/actions/runs?head_sha=${train.head}&per_page=100`,
      '--jq',
      '[.workflow_runs[]|{id,conclusion,run_attempt,head_branch,workflow_id}]',
    ],
    RACINE,
  )
  const ids = aRelancer(JSON.parse(sortie) as Execution[], train.branch)
  for (const id of ids) commande(['gh', 'run', 'rerun', String(id), '--failed', '--repo', REPO], RACINE)
  if (ids.length) log(`train #${train.number} : ${ids.length} contrôle(s) relancé(s) une fois`)
  return ids.length > 0
}

/**
 * Trains que la relecture a oubliés : sans avis depuis `oubliMs`, alors qu'un train plus récent a reçu le sien. Si aucun
 * train n'est relu, la relecture est en panne : les rouvrir n'y changerait rien.
 */
export function oublies(trains: Train[], now: number, oubliMs = REGLAGES.oubliMs): Train[] {
  return trains.filter(
    (t) =>
      t.relectures.length === 0 &&
      t.remarques.length === 0 &&
      now - t.createdAt >= oubliMs &&
      trains.some((autre) => autre.createdAt > t.createdAt && autre.relectures.length > 0),
  )
}

/**
 * Dernière réponse de GitHub avant de fermer un train oublié : toujours ouvert, au même commit, sans aucune revue, même
 * courte, ni remarque. Le reste a été contrôlé pendant le passage.
 */
export function toujoursOublie(avant: Train, pr: NoeudPr | undefined): boolean {
  if (pr?.state !== 'OPEN' || pr.headRefOid !== avant.head || pr.reviews.totalCount > 0) return false
  const decision = decider({
    ...lireTrain(pr, avant.attendus, avant.rendus, avant.auteurs),
    alteres: avant.alteres,
  })
  return decision.action === 'attendre' && decision.raison === ATTEND_RELECTURE
}

/**
 * La relecture ne vient qu'à l'ouverture d'une PR : le passage suivant remet ces fichiers dans un nouveau train. Rien ne
 * s'intercale entre la lecture de GitHub et la fermeture.
 */
function rouvrirAilleurs(train: Train) {
  if (!toujoursOublie(train, lirePr(train.branch))) return
  fermer(
    train,
    'Relecture jamais venue, alors que des PR plus récentes ont eu la leur : ces fichiers repartent dans une nouvelle PR.',
  )
  log(`train #${train.number} rouvert ailleurs : relecture jamais venue`)
}

/**
 * Relancer ou mettre à jour sans regard humain : seulement pour un contrôle en échec, sur un train lu en entier qui ne porte que des
 * fiches. Une PR tronquée, un fichier hors du corpus, un contenu changé ou une revue bloquante restent à examiner à la main.
 */
export const reprisePermise = (train: Train): boolean => {
  const d = decider(train)
  return (
    d.action === 'examiner' &&
    d.raison === CONTROLE_ECHOUE &&
    train.fichiers.length > 0 &&
    train.fichiers.every((f) => FICHE.test(f))
  )
}

/** La CI a refusé : retrouver les fiches en cause avec les mêmes contrôles qu'elle, LEGI et Catala compris. */
async function examiner(train: Train, raison: string) {
  const aLaMain = () => log(`train #${train.number} à examiner à la main : ${raison}`)
  if (!reprisePermise(train)) return aLaMain()
  placer(train.branch, `origin/${train.branch}`)
  // Même arbre que la CI : le train fusionné avec main du moment. Ce commit local n'est jamais envoyé.
  git('merge', '--quiet', '--no-edit', 'origin/main')
  const enErreur = controlerDepot(train.fichiers)
  if (enErreur.size > 0) {
    const depots = (await depotsDuTrain(train.branch)).filter((d) => enErreur.has(d.path))
    await rendreAuGuichet(depots, enErreur, 'ci')
    return retirerDeLaBranche(train, [...enErreur.keys()], 'Ces fiches échouent aux contrôles.')
  }
  if (relancerControles(train)) return
  // Les fiches passent avec le `main` du moment et la CI reste rouge : elle a jugé un `main` plus ancien, ou un garde-fou
  // corrigé depuis. Un nouveau commit repart sans les anciens résultats, et demande une nouvelle relecture.
  const parents = git('show', '-s', '--format=%P', train.head)
  if (!aMettreAJour(parents, Number(git('rev-list', '--count', `${train.head}..origin/main`))))
    return aLaMain()
  commande(['gh', 'pr', 'update-branch', String(train.number), '--repo', REPO], RACINE)
  log(`train #${train.number} : branche mise à jour avec main, à relire`)
}

/** Contrôles de la CI sur les fiches seules : intégrité, texte LEGI en ligne, types Catala. */
export function controlerDepot(paths: string[]): Map<string, string> {
  const base = git('rev-parse', 'origin/main')
  const types = join(RACINE, 'types')
  rmSync(types, { recursive: true, force: true })
  mkdirSync(types, { recursive: true })
  const corpus = commande(['bun', 'scripts/check-corpus-pr.ts', '--base', base], DEPOT, true)
  const md = paths.filter((p) => p.endsWith('.md'))
  const fiches =
    md.length === 0
      ? { ok: true, sortie: '' }
      : commande(['bun', 'scripts/check-sheets.ts', '--emit-dir', types, '--files', ...md], DEPOT, true)
  const enErreur = fichesEnErreur(
    [corpus.ok ? '' : corpus.sortie, fiches.ok ? '' : fiches.sortie].join('\n'),
    paths,
  )
  const blocs = [...new Bun.Glob('**/*.catala_fr').scanSync({ cwd: types })].sort()
  if (blocs.length > 0) {
    commande(['chmod', '-R', 'a+rX', types], RACINE)
    // Un appel par fiche, dans un seul conteneur : une erreur de type nomme sa fiche.
    const script =
      'for f; do clerk typecheck --color=never "$f" >/tmp/o 2>&1 || { echo "[N1 ECHEC] $f : $(tr "\\n" " " </tmp/o | tail -c 500)"; }; done'
    const { sortie } = commande(
      [
        'podman',
        'run',
        '--rm',
        '--pull=never',
        '--network=none',
        '--read-only',
        '--cpus=2',
        '--memory=1g',
        '--pids-limit=128',
        '--tmpfs',
        '/tmp:rw,nodev,nosuid,size=128m,mode=1777',
        '--tmpfs',
        '/build:rw,nodev,nosuid,exec,size=1g,mode=1777',
        '-e',
        'CLERK_BUILD_DIR=/build',
        '-e',
        'CLERK_TARGET_DIR=/build/targets',
        '-v',
        `${types}:/work:ro`,
        '-w',
        '/work',
        IMAGE,
        'sh',
        '-c',
        script,
        'sh',
        ...blocs,
      ],
      RACINE,
      true,
    )
    for (const [path, ligne] of fichesEnErreur(sortie, paths))
      if (!enErreur.has(path)) enErreur.set(path, ligne)
  }
  return enErreur
}

/** Requête GraphQL qui lit la date de fusion de plusieurs PR d'un coup. Les numéros viennent de la base : des entiers. */
export const requeteFusions = (numeros: number[]) =>
  `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${numeros
    .map((n) => `p${Math.trunc(n)}:pullRequest(number:${Math.trunc(n)}){mergedAt}`)
    .join(' ')}}}`

/** Date de fusion des textes intégrés avant qu'elle soit relevée, lue sur GitHub. Sans effet une fois tout rempli. */
async function daterFusions() {
  const lignes = await db
    .selectDistinct({ numero: workSubmission.prNumber })
    .from(workSubmission)
    .where(
      and(
        eq(workSubmission.status, 'integree'),
        isNull(workSubmission.integratedAt),
        isNotNull(workSubmission.prNumber),
      ),
    )
    .limit(50)
  const numeros = lignes.flatMap((l) => l.numero ?? [])
  if (!numeros.length) return
  const [owner, name] = REPO.split('/') as [string, string]
  const { repository } = graphql<{ repository: Record<string, { mergedAt: string | null } | null> }>(
    requeteFusions(numeros),
    { owner, name },
  )
  for (const numero of numeros) {
    const date = repository[`p${numero}`]?.mergedAt
    if (!date) {
      log(`PR #${numero} : textes intégrés sans date de fusion sur GitHub`)
      continue
    }
    if (dryRun) continue
    await db
      .update(workSubmission)
      .set({ integratedAt: new Date(date) })
      .where(
        and(
          eq(workSubmission.prNumber, numero),
          eq(workSubmission.status, 'integree'),
          isNull(workSubmission.integratedAt),
        ),
      )
  }
  log(`${numeros.length} date(s) de fusion relues sur GitHub`)
}

/** Reconcile an actual merged head, not a path-only assumption. An intent survives even if an alert changed status. */
export async function reconcilierFusion(
  base: Pick<typeof db, 'transaction'>,
  branche: string,
  numero: number,
  head: string,
  fichiers: Map<string, string>,
  fusion: Date,
): Promise<boolean> {
  if (!Number.isFinite(fusion.getTime()) || !/^[a-f0-9]{40}$/.test(head)) return false
  return base.transaction(
    async (tx) => {
      const candidats = await tx
        .select()
        .from(workSubmission)
        .where(
          and(
            eq(workSubmission.train, branche),
            isNull(workSubmission.integratedAt),
            or(
              eq(workSubmission.status, 'en_pr'),
              like(workSubmission.note, `%[bdl-fusion-intent:${head}]%`),
            ),
          ),
        )
      if (!candidats.length) return true
      const tachesIds = [...new Set(candidats.map((d) => d.taskId))].sort()
      const nodesN1 = [...new Set(candidats.filter((d) => d.role === 'analyst').map((d) => d.node))]
      const taches = await tx
        .select()
        .from(deskTask)
        .where(
          or(
            inArray(deskTask.id, tachesIds),
            nodesN1.length
              ? and(
                  eq(deskTask.role, 'translate'),
                  inArray(sql<string>`${deskTask.payload}->>'node'`, nodesN1),
                )
              : undefined,
          ),
        )
        // signalerFiche prend d'abord la traduction puis la révision N1. Aucun verrou sur des articles étrangers.
        .orderBy(sql`${deskTask.role} = 'translate' desc`, asc(deskTask.id))
        .for('update', { noWait: true })
      const verrouilles = await tx
        .select()
        .from(workSubmission)
        .where(
          inArray(
            workSubmission.id,
            candidats.map((d) => d.id),
          ),
        )
        .orderBy(asc(workSubmission.id))
        .for('update', { noWait: true })
      const frais = verrouilles.filter(
        (d) =>
          d.integratedAt === null &&
          d.train === branche &&
          (d.status === 'en_pr' || intention(d.note) === head),
      )
      // Aucun verdict sur le seul chemin : un unique dépôt doit correspondre au blob exact de la tête fusionnée.
      const inclus = frais.filter((d) => fichiers.has(d.path))
      if (
        new Set(inclus.map((d) => d.path)).size !== inclus.length ||
        inclus.some((d) => !memeContenu(d.content, fichiers.get(d.path) ?? ''))
      )
        return false
      for (const d of frais) {
        if (!fichiers.has(d.path)) {
          await tx
            .update(workSubmission)
            .set({
              ...(d.status === 'en_pr' ? { status: 'retenue' as const, train: null, prNumber: null } : {}),
              note: sansIntention(d.note),
            })
            .where(eq(workSubmission.id, d.id))
          continue
        }
        const tardif = d.status !== 'en_pr'
        await tx
          .update(workSubmission)
          .set({ status: 'integree', prNumber: numero, integratedAt: fusion, note: sansIntention(d.note) })
          .where(eq(workSubmission.id, d.id))
        if (!tardif || d.role !== 'analyst') continue
        // Une alerte a révoqué la candidature après une tentative dont la réponse a été perdue.
        // La vN publiée est un fait, mais pas une résolution du constat : rouvrir vN+1.
        const tache = taches.find((t) => t.id === d.taskId)
        if (!tache) throw new Error(`Révision intégrée tardivement sans tâche : ${d.taskId}`)
        const version = Number(/\.v(\d+)\.md$/.exec(d.path)?.[1] ?? 1) + 1
        const motif =
          tache.payload.revision?.motif ??
          'Fusion distante constatée après invalidation de la candidature ; relire le texte.'
        // La nouvelle version intermédiaire a pu être servie tandis que la réconciliation attendait.
        // Révoquer dans la même transaction les seuls travaux N2 encore actifs/admissibles du même article,
        // sans effacer une traduction déjà publiée ni perdre une éventuelle intention de fusion distante.
        for (const t of taches.filter((t) => t.role === 'translate' && t.payload.node === d.node)) {
          const suspens = await tx
            .update(workSubmission)
            .set({ status: 'ecartee' })
            .where(
              and(
                eq(workSubmission.taskId, t.id),
                inArray(workSubmission.status, ['lecture', 'retenue', 'en_pr']),
              ),
            )
            .returning({ id: workSubmission.id })
          if (t.completedAt !== null && !suspens.length) continue
          await tx
            .update(deskTask)
            .set({
              completedAt: null,
              submittedLeaseDigest: null,
              leaseDigest: null,
              leaseExpiresAt: null,
              leaseContext: null,
              releaseReason: 'interface_too_weak',
              priority: -2,
              payload: { ...t.payload, revisionAttendue: Math.max(version, t.payload.revisionAttendue ?? 0) },
            })
            .where(eq(deskTask.id, t.id))
        }
        await tx
          .update(workSubmission)
          .set({
            status: 'ecartee',
            note: 'Version publiée par fusion distante ; le constat réclame la version suivante.',
          })
          .where(
            and(
              eq(workSubmission.taskId, d.taskId),
              inArray(workSubmission.status, ['lecture', 'a_critiquer', 'retenue', 'en_pr']),
            ),
          )
        await tx
          .update(deskTask)
          .set({
            completedAt: fusion,
            leaseDigest: null,
            leaseExpiresAt: null,
            leaseContext: null,
            priority: 0,
          })
          .where(eq(deskTask.id, d.taskId))
        // Même au-delà du plafond de signalements ordinaires : cette révision est explicitement due à la fusion constatée.
        await tx
          .insert(deskTask)
          .values({
            id: `analyst-${d.node}-v${version}`,
            role: 'analyst',
            priority: 15,
            payload: {
              ...tache.payload,
              interface: null,
              blind_to: [],
              allowed_paths: [`analyses/${d.node}.v${version}.md`],
              revision: {
                version,
                motif,
                publie: 'fiche à relire après fusion distante et signalement non résolu.',
              },
              retraduction: undefined,
            },
          })
          .onConflictDoNothing()
      }
      return true
    },
    { accessMode: 'read write' },
  )
}

/** Remet la base d'accord avec GitHub après une fusion, une fermeture ou un passage interrompu. */
async function reconcilier(branche: string, pr: NoeudPr | undefined) {
  if (pr?.state === 'OPEN') return
  if (pr?.state === 'MERGED') {
    if (pr.files.totalCount > pr.files.nodes.length) return log(`${branche} : fusion à examiner à la main`)
    const fichiers = new Map<string, string>()
    const fetch = commande(['git', 'fetch', '--quiet', 'origin', pr.headRefOid], DEPOT, true)
    if (!fetch.ok) return log(`${branche} : tête fusionnée inaccessible, aucune intégration imputée`)
    for (const f of pr.files.nodes) {
      const lu = commande(['git', 'show', `${pr.headRefOid}:${f.path}`], DEPOT, true)
      if (!lu.ok) return log(`${branche} : blob fusionné inaccessible, aucune intégration imputée`)
      fichiers.set(f.path, lu.sortie)
    }
    if (
      !pr.mergedAt ||
      !(await reconcilierFusion(db, branche, pr.number, pr.headRefOid, fichiers, new Date(pr.mergedAt)))
    )
      return log(`${branche} : fusion à examiner (contenu ou date non vérifiés)`)
    return log(`${branche} : fusion constatée`)
  }
  const lignes = await db
    .select()
    .from(workSubmission)
    .where(
      and(
        eq(workSubmission.train, branche),
        or(eq(workSubmission.status, 'en_pr'), like(workSubmission.note, '%[bdl-fusion-intent:%')),
      ),
    )
  // PR fermée ou jamais ouverte, constatée par lecture GitHub : aucun dépôt intégré.
  for (const d of lignes)
    await db
      .update(workSubmission)
      .set({
        ...(d.status === 'en_pr' ? { status: 'retenue' as const, train: null, prNumber: null } : {}),
        note: sansIntention(d.note),
      })
      .where(and(eq(workSubmission.id, d.id), eq(workSubmission.status, d.status)))
  log(`${branche} : ${pr ? 'PR fermée' : 'jamais ouverte'}, fiches remises en attente`)
}

/**
 * Que faire d'un dépôt dont le fichier est peut-être déjà sur main. Une fiche fusionnée par un autre chemin gagne. Seule une
 * retraduction demandée remplace le fichier publié, s'il porte bien le même article et si quelque chose change.
 */
export function placeDuDepot(
  depot: { role: string; node: string; content: string },
  publie: string | null,
  retraduction: boolean,
): 'ajouter' | 'remplacer' | 'ecarter' {
  if (publie === null) return 'ajouter'
  // Un fichier qui porte plusieurs articles ne se remplace pas par la traduction d'un seul.
  const articles = [...publie.matchAll(/^#{1,6} [^\n]*\|\s*(LEGIARTI\d{12})\b/gm)].map((m) => m[1])
  const memeArticle = articles.length === 1 && articles[0] === depot.node
  return depot.role === 'translate' && retraduction && memeArticle && !memeContenu(depot.content, publie)
    ? 'remplacer'
    : 'ecarter'
}

/** Un dépôt retenu peut-il partir ? `depot` et `version` : le clone de main et la version que le site sert. */
export function sortDuDepot(
  d: { path: string; content: string },
  reprise: Reprise | undefined,
  depot = DEPOT,
  version?: string,
): 'partir' | 'attendre' | 'recommencer' | 'abandonner' {
  if (!reprise) return 'partir'
  const fichier = join(depot, d.path)
  // La traduction publiée a été retirée de main : la reprise la remettrait en ligne.
  if (!existsSync(fichier)) return 'abandonner'
  const publie = readFileSync(fichier, 'utf8')
  if (!depassee(reprise, publie, d.content)) return 'partir'
  // Rouverte avant le déploiement, elle repartirait de l'ancien fichier et serait écartée de nouveau.
  return siteAJour(d.path, publie, version) ? 'recommencer' : 'attendre'
}

/** Dépôts lus pour composer un train : assez pour que des reprises en attente n'en cachent pas d'autres. */
const CANDIDATS = 1000

async function ouvrir(role: Role): Promise<boolean> {
  const retenus = await db
    .select()
    .from(workSubmission)
    .where(and(eq(workSubmission.status, 'retenue'), eq(workSubmission.role, role)))
    .orderBy(asc(workSubmission.id))
    .limit(CANDIDATS)
  const taille = REGLAGES.taille[role]
  const attendre = (d: Depot[]) =>
    d.length === 0 ||
    (d.length < taille / 2 && Date.now() - (d[0]?.createdAt.getTime() ?? 0) < REGLAGES.attenteMs)
  const candidats = lotsParRelecteur(retenus).find((lot) => !attendre(lot))
  if (!candidats) return false
  if (dryRun) {
    log(`ouvrirait un train ${role} de ${Math.min(candidats.length, taille)} fichier(s)`)
    return false
  }

  const branche = `${BRANCHE}${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}`
  placer(branche, 'origin/main')
  const reprises = await reprisesDe(candidats)
  const { partent, attendent, recommencent, abandonnes } = composer(
    candidats,
    (d) => sortDuDepot(d, reprises.get(d.taskId)),
    taille,
  )
  await recommencer(recommencent)
  if (abandonnes.length) {
    await db
      .update(workSubmission)
      .set({ status: 'ecartee', note: 'La traduction publiée a été retirée de main : reprise abandonnée.' })
      .where(
        inArray(
          workSubmission.id,
          abandonnes.map((d) => d.id),
        ),
      )
    log(`${abandonnes.length} reprise(s) abandonnée(s) : fichier retiré de main`)
  }
  if (attendent.length) log(`${attendent.length} reprise(s) en attente du déploiement du site`)
  let depots = partent
  if (attendre(depots)) return false
  // Un dépôt antérieur à la réouverture porte sur l'ancienne époque : il ne remplace pas la version publiée.
  const reprend = (d: Depot) => {
    const reprise = reprises.get(d.taskId)
    return Boolean(reprise) && (!reprise?.depuis || d.createdAt > new Date(reprise.depuis))
  }
  const origines = await originesExternes(depots.map((d) => d.taskId))
  const places = new Map(
    depots.map((d) => {
      const fichier = join(DEPOT, d.path)
      const publie = existsSync(fichier) ? readFileSync(fichier, 'utf8') : null
      const place = placeDuDepot(d, publie, reprend(d))
      // Un dépôt externe ne fait qu'ajouter au corpus : il ne remplace jamais un fichier de main.
      return [d.id, origines.has(d.taskId) && place !== 'ajouter' ? 'ecarter' : place]
    }),
  )
  const deja = depots.filter((d) => places.get(d.id) === 'ecarter')
  if (deja.length) {
    await db
      .update(workSubmission)
      .set({ status: 'ecartee', note: 'Une fiche existe déjà sur main.' })
      .where(
        inArray(
          workSubmission.id,
          deja.map((d) => d.id),
        ),
      )
    depots = depots.filter((d) => !deja.includes(d))
  }
  for (const d of depots) {
    mkdirSync(dirname(join(DEPOT, d.path)), { recursive: true })
    writeFileSync(join(DEPOT, d.path), d.content)
  }
  if (depots.length === 0) return false
  const enErreur = controlerDepot(depots.map((d) => d.path))
  if (enErreur.size > 0) {
    for (const d of depots.filter((d) => enErreur.has(d.path)))
      if (places.get(d.id) === 'remplacer') git('checkout', '--quiet', 'origin/main', '--', d.path)
      else rmSync(join(DEPOT, d.path))
    await rendreAuGuichet(
      depots.filter((d) => enErreur.has(d.path)),
      enErreur,
      'ci',
    )
    depots = depots.filter((d) => !enErreur.has(d.path))
  }
  if (depots.length === 0) return false
  const ids = depots.map((d) => d.id)
  // Un dépôt repris entre-temps, par l'orchestrateur ou une correction, ne part pas.
  const pris = await db
    .update(workSubmission)
    .set({ status: 'en_pr', train: branche })
    .where(and(inArray(workSubmission.id, ids), eq(workSubmission.status, 'retenue')))
    .returning({ id: workSubmission.id })
  depots = depots.filter((d) => pris.some((p) => p.id === d.id))
  if (depots.length === 0) return false

  const groupes = Map.groupBy(depots, (d) => {
    const auteur = origines.get(d.taskId)?.auteur ?? ''
    return `${d.family}\n${d.model}\n${auteur}\n${resteAuteur(d.handle, auteur)}`
  })
  for (const groupe of groupes.values()) {
    git('add', '--', ...groupe.map((d) => d.path))
    const auteur = origines.get(groupe[0]?.taskId ?? '')?.auteur
    const signe = auteur !== undefined && resteAuteur(groupe[0]?.handle ?? '', auteur)
    git(
      'commit',
      '--quiet',
      ...(signe ? [`--author=${signature(auteur)}`] : []),
      '-m',
      messageCommit(groupe.map((d) => ({ ...d, auteur, remaniee: !signe }))),
    )
  }
  git('push', '--quiet', 'origin', `HEAD:refs/heads/${branche}`)
  const externes = new Map(
    depots.flatMap((d) => {
      const origine = origines.get(d.taskId)
      return origine
        ? [[d.taskId, { ...origine, remaniee: !resteAuteur(d.handle, origine.auteur) }] as const]
        : []
    }),
  )
  const calculables = depots.filter((d) => /```catala/.test(d.content)).length
  const url = commande(
    [
      'gh',
      'pr',
      'create',
      '--repo',
      REPO,
      '--base',
      'main',
      '--head',
      branche,
      '--title',
      `${externes.size ? '[Auteur externe] ' : ''}${VERBES[role]} ${depots.length} articles (guichet)`,
      '--body',
      role === 'translate'
        ? corpsOrigines(externes) + corpsTraductions(depots)
        : corpsPr(depots, calculables),
    ],
    RACINE,
  ).sortie
  const numero = Number(/\/pull\/(\d+)/.exec(url)?.[1])
  await db
    .update(workSubmission)
    .set({ prNumber: numero })
    .where(
      inArray(
        workSubmission.id,
        depots.map((d) => d.id),
      ),
    )
  log(`train #${numero} ouvert : ${depots.length} fiches, dont ${calculables} avec interface`)
  return true
}

/**
 * Tâches dont un auteur a déposé sans compte GitHub. La recherche porte sur la tâche : après un arbitrage ou une
 * correction, le dépôt publié est celui d'un autre agent.
 */
async function originesExternes(taches: string[]): Promise<Map<string, { auteur: string }>> {
  if (taches.length === 0) return new Map()
  const lignes = await db
    .select({ taskId: workSubmission.taskId, handle: workSubmission.handle })
    .from(workSubmission)
    .where(
      and(
        inArray(workSubmission.taskId, taches),
        like(workSubmission.handle, 'api:%'),
        // Une traduction rouverte est corrigée par le guichet : elle remplace le fichier et ne garde pas cette origine.
        sql`not exists (select 1 from ${deskTask}
          where ${deskTask.id} = ${workSubmission.taskId} and ${deskTask.payload} ? 'retraduction')`,
      ),
    )
  return new Map(lignes.map((l) => [l.taskId, { auteur: l.handle.slice(4) }]))
}

/** Auteur Git d'un dépôt externe. Le domaine `.invalid` ne désigne aucune personne ni aucun compte. */
/**
 * Le dépôt externe n'est l'auteur que si la version retenue est restée la sienne. Après un arbitrage ou une correction,
 * le guichet a pu réécrire les règles : le déposant garde le crédit de la proposition, pas la signature.
 */
export const resteAuteur = (handle: string, auteur: string) => handle === `api:${auteur}`

export const signature = (auteur: string) => `${auteur} (dépôt externe) <${auteur}@depot-externe.invalid>`

export function corpsOrigines(origines: Map<string, { auteur: string; remaniee?: boolean }>): string {
  if (origines.size === 0) return ''
  const lignes = [...origines].map(([tache, o]) =>
    o.remaniee
      ? `> - \`${tache}\` : proposé par « ${o.auteur} », puis corrigé ou arbitré au guichet.`
      : `> - \`${tache}\` : écrit par « ${o.auteur} ».`,
  )
  return `> [!IMPORTANT]
> **Le titulaire du compte qui ouvre cette PR n'est pas l'auteur des traductions ci-dessous.** Elles ont été
> déposées sans compte GitHub par \`/api/traductions\`. Les pseudos sont déclarés et non vérifiés.
${lignes.join('\n')}

`
}

function corpsTraductions(
  depots: { node: string; path: string; model: string; content: string; divergences: string[] }[],
): string {
  const ligne = (d: (typeof depots)[number]) => {
    const tests = d.content.match(/^#\[test\]/gm)?.length ?? 0
    const aveugles = d.content.match(/^déclaration champ d'application Test\S*Aveugle/gm)?.length ?? 0
    const origine = d.divergences.length ? 'arbitrée' : `${aveugles} écrits à l'aveugle`
    return `| ${/^#### (Article [^|]+)/m.exec(d.content)?.[1] ?? d.node} | \`${d.node}\` | ${tests} | ${origine} | ${d.model} |`
  }
  return `${depots.length} traductions N2 écrites par formulaire au guichet.

Contrôles déjà passés : texte officiel et interface recopiés par le serveur, compilation et tests avec Catala 1.3.2, constantes citées. Un second agent, qui n'avait que le texte et l'interface, a écrit des tests ; en cas de désaccord, un troisième a tranché. Ces tests d'agents ne valent pas un oracle N3.

**Exclusions.** Une ligne « exclusion » retire l'article du corpus calculé : cherche-y d'abord une obligation, une assimilation, une affectation ou un renvoi conditionnel oublié.

**Relecture.** Une remarque posée sur une traduction la retire de cette PR et la renvoie au guichet avec le texte de la remarque. Les autres ne l'attendent pas. Si le défaut vient de la fiche d'analyse, commencer la remarque par « Fiche : ».

| Article | Identifiant | Tests | Second agent | Modèle final |
| --- | --- | --- | --- | --- |
${depots.map(ligne).join('\n')}
`
}

/** Ce qu'une fiche a vraiment traversé avant sa PR, d'après l'étape de son dernier dépôt. */
export function parcours(d: {
  step: string | null
  reviewerModel: string | null
  divergences: string[]
}): string {
  const points = d.divergences.length ? `, ${d.divergences.length} point(s) discuté(s)` : ''
  if (d.step === 'approbation')
    return `validée sans changement par un critique${d.reviewerModel ? ` (${d.reviewerModel})` : ''}${points}`
  if (d.step === 'critique') return `**non confirmée** : le dernier critique a encore corrigé${points}`
  if (d.step === 'correction') return `corrigée après une remarque${points}. **Pas encore critiquée**`
  if (d.step === 'revision') return `nouvelle version après un défaut${points}. **Jamais critiquée**`
  if (d.step === 'arbitrage') return `deux lectures, puis arbitrage${points}. **Jamais critiquée**`
  if (d.step === 'seconde_lecture') return `deux lectures concordantes${points}. **Jamais critiquée**`
  if (d.step === 'lecture') return 'une seule lecture. **Jamais critiquée**'
  return `parcours inconnu${points}`
}

function corpsPr(
  depots: {
    node: string
    path: string
    model: string
    family: string
    content: string
    divergences: string[]
    reviewRound: number
    step: string | null
    reviewerModel: string | null
  }[],
  calculables: number,
): string {
  const ligne = (d: (typeof depots)[number]) => {
    const titre = /^# Article (.+)$/m.exec(d.content)?.[1] ?? d.node
    const lecture = parcours(d)
    return `| ${titre} | \`${d.node}\` | ${/```catala/.test(d.content) ? 'avec interface' : /^## Règles non chiffrées/m.test(d.content) ? 'règle non chiffrée' : '**exclusion**'} | ${lecture} | ${d.model} |`
  }
  return `${depots.length} fiches N1 écrites par formulaire au guichet, dont ${calculables} avec une interface à relire en priorité.

Contrôles déjà passés : chaque segment du texte est classé, chaque montant, taux, délai et date est expliqué, un exemple est associé à chaque borne (valeur contrôlée pour les montants et taux en chiffres). Le tableau dit, fiche par fiche, qui l'a relue avant cette PR.

**Exclusions.** Une ligne « exclusion » retire l'article du corpus calculé : cherche-y d'abord une obligation, une assimilation, une affectation ou un renvoi conditionnel oublié.

**Relecture.** Une remarque posée sur une fiche la retire de cette PR et la renvoie au guichet avec le texte de la remarque. Les autres fiches ne l'attendent pas. Une bonne remarque cite le segment et donne un cas concret où la fiche conclut à tort.

| Article | Identifiant | Type | Avant cette PR | Auteur du texte |
| --- | --- | --- | --- | --- |
${depots.map(ligne).join('\n')}
`
}

/** Fiches attendues mais absentes de la PR (retrait fait, base non mise à jour) : elles repartent en attente. */
async function detacher(branche: string, paths: string[]) {
  await db
    .update(workSubmission)
    .set({ status: 'retenue', train: null, prNumber: null })
    .where(
      and(
        eq(workSubmission.train, branche),
        eq(workSubmission.status, 'en_pr'),
        inArray(workSubmission.path, paths),
      ),
    )
}

/**
 * Une fiche que personne n'a approuvée par critique retourne au guichet, même déjà retenue ou partie dans un train.
 * Sa PR la perd au passage : la base ne l'attend plus. La règle vaut pour tous les modèles.
 */
export async function rappelerSansCritique(base: Pick<typeof db, 'transaction'> = db): Promise<number> {
  return base.transaction(
    async (tx) => {
      const rappelees = await tx
        .update(workSubmission)
        // La branche reste notée : le passage retrouve ainsi une PR qui vient de perdre sa dernière fiche, et la ferme.
        .set({ status: 'a_critiquer', prNumber: null })
        .where(
          and(
            eq(workSubmission.role, 'analyst'),
            inArray(workSubmission.status, ['retenue', 'en_pr']),
            or(
              isNull(workSubmission.reviewerFamily),
              eq(workSubmission.reviewerFamily, workSubmission.family),
            ),
          ),
        )
        .returning({ taskId: workSubmission.taskId })
      if (rappelees.length > 0)
        await tx
          .update(deskTask)
          .set({ completedAt: null, releaseReason: null, priority: PRIORITE_CRITIQUE })
          .where(
            inArray(
              deskTask.id,
              rappelees.map((d) => d.taskId),
            ),
          )
      return rappelees.length
    },
    { accessMode: 'read write' },
  )
}
/** Reprend les éventuels dépôts externes directs déjà retenus sans tests indépendants. */
export async function rappelerTraductionsExternes(
  base: Pick<typeof db, 'transaction'> = db,
): Promise<number> {
  return base.transaction(
    async (tx) => {
      const rappelees = await tx
        .update(workSubmission)
        .set({ status: 'lecture', step: 'traduction', prNumber: null })
        .where(
          and(
            eq(workSubmission.role, 'translate'),
            like(workSubmission.handle, 'api:%'),
            inArray(workSubmission.status, ['retenue', 'en_pr']),
            eq(workSubmission.step, 'lecture'),
            isNull(workSubmission.reviewerFamily),
          ),
        )
        .returning({ taskId: workSubmission.taskId })
      if (rappelees.length)
        await tx
          .update(deskTask)
          .set({ completedAt: null, releaseReason: null, priority: 10 })
          .where(
            inArray(
              deskTask.id,
              rappelees.map((d) => d.taskId),
            ),
          )
      return rappelees.length
    },
    { accessMode: 'read write' },
  )
}

/** Même valeur que `PRIORITE_CRITIQUE` du guichet (apps/web/src/lib/server/desk.ts). */
const PRIORITE_CRITIQUE = 25

const RECEPTION = 'reception/'
const RECEPTIONS_OUVERTES = 8
const RECEPTIONS_PAR_PASSAGE = 4

/** Un aperçu ne constitue jamais un dépôt prêt à intégrer. La branche a sa propre garde, même hors brouillon. */
export const brancheReception = (id: number) => `${RECEPTION}${id}`

export function receptionEnAttente(d: Pick<Depot, 'role' | 'step' | 'status' | 'handle'>): boolean {
  return (
    d.role === 'translate' && d.step === 'traduction' && d.status === 'lecture' && d.handle.startsWith('api:')
  )
}

/** Les propositions externes compilées sont visibles sans attendre la relecture ; elles restent dans la file
 * de tests aveugles. Un aperçu n’est jamais un train et n’utilise pas les places de départ des trains. */
async function receptions() {
  const branches = branchesOuvertes(RECEPTION)
  let ouvertes = branches.length
  for (const branche of branches) {
    const id = Number(branche.slice(RECEPTION.length))
    if (!Number.isSafeInteger(id) || id <= 0 || brancheReception(id) !== branche) continue
    const [d] = await db.select().from(workSubmission).where(eq(workSubmission.id, id)).limit(1)
    if (d && receptionEnAttente(d)) continue
    const pr = lirePr(branche)
    if (pr?.state !== 'OPEN') continue
    commande(
      [
        'gh',
        'pr',
        'close',
        String(pr.number),
        '--repo',
        REPO,
        '--comment',
        'Fin de l’aperçu : la proposition a poursuivi son circuit au guichet ou a été écartée. Seule la PR de train validée pourra être intégrée.',
      ],
      RACINE,
    )
    ouvertes--
  }
  if (ouvertes >= RECEPTIONS_OUVERTES) return
  // Les branches sont déterministes : une interruption entre push et création de PR se reprend au même endroit.
  const candidats = await db
    .select()
    .from(workSubmission)
    .where(
      and(
        eq(workSubmission.role, 'translate'),
        eq(workSubmission.step, 'traduction'),
        eq(workSubmission.status, 'lecture'),
        like(workSubmission.handle, 'api:%'),
        isNull(workSubmission.train),
      ),
    )
    .orderBy(asc(workSubmission.id))
    .limit(RECEPTIONS_PAR_PASSAGE * 8)
  let creees = 0
  for (const d of candidats) {
    if (ouvertes >= RECEPTIONS_OUVERTES || creees >= RECEPTIONS_PAR_PASSAGE) break
    if (!receptionEnAttente(d) || !FICHE.test(d.path)) continue
    const branche = brancheReception(d.id)
    // Le marqueur de réception reste sur le dépôt initial. Ne pas écrire prNumber : les statistiques de relecture
    // comptent seulement les PR de train. Une fermeture manuelle est respectée.
    const deja = lirePr(branche)
    if (deja) {
      await db.update(workSubmission).set({ train: branche }).where(eq(workSubmission.id, d.id))
      continue
    }
    const auteur = d.handle.slice(4)
    const chemin = join(DEPOT, d.path)
    const distante = `origin/${branche}`
    if (commande(['git', 'rev-parse', '--verify', distante], DEPOT, true).ok) {
      // Crash après push, avant la création de PR : réutiliser uniquement l'arbre attendu.
      placer(branche, distante)
      const depart = pointDeDepart(distante)
      if (
        git('diff', '--name-only', depart, 'HEAD') !== d.path ||
        !existsSync(chemin) ||
        readFileSync(chemin, 'utf8') !== d.content
      )
        continue
    } else {
      placer(branche, 'origin/main')
      if (existsSync(chemin)) continue
      mkdirSync(dirname(chemin), { recursive: true })
      writeFileSync(chemin, d.content)
      git('add', '--', d.path)
      git(
        'commit',
        '--quiet',
        `--author=${signature(auteur)}`,
        '-m',
        `Aperçu de proposition externe ${d.node} (non admise)\n\nBugDeLoi-Family: local-autre\nBugDeLoi-Origine: dépôt externe non vérifié « ${auteur} »`,
      )
      git('push', '--quiet', 'origin', `HEAD:refs/heads/${branche}`)
    }
    const url = commande(
      [
        'gh',
        'pr',
        'create',
        '--repo',
        REPO,
        '--base',
        'main',
        '--head',
        branche,
        '--draft',
        '--title',
        `[Proposition externe] ${d.node}`,
        '--body',
        `Proposition de « ${auteur} » (pseudo déclaré non vérifié). Le serveur a compilé la traduction et passé les tests de l’auteur. Les tests aveugles et la relecture restent à faire. **Cette PR ne sera jamais fusionnée :** une traduction admise partira dans un train distinct.\n\nTâche : \`${d.taskId}\`.`,
      ],
      RACINE,
    ).sortie
    const numero = Number(/\/pull\/(\d+)/.exec(url)?.[1])
    if (!Number.isSafeInteger(numero) || numero <= 0) throw Error('Numéro de réception invalide')
    await db.update(workSubmission).set({ train: branche }).where(eq(workSubmission.id, d.id))
    log(`réception ouverte : ${url}`)
    creees++
    ouvertes++
  }
}

/** Pendant une pause : les remarques sont traitées, rien n'avance. */
async function retraits() {
  preparerDepot()
  const branches = await db
    .selectDistinct({ train: workSubmission.train })
    .from(workSubmission)
    .where(eq(workSubmission.status, 'en_pr'))
  for (const { train: branche } of branches) {
    const pr = branche ? lirePr(branche) : undefined
    if (!branche || pr?.state !== 'OPEN') continue
    const train = await etatDuTrain(branche, pr)
    const decision = decider(train)
    log(`train #${train.number} (${train.fichiers.length} fiches) : ${decision.action}`)
    if (decision.action === 'retirer' && !dryRun) await retirer(train, decision.paths)
  }
}

async function passage() {
  preparerDepot()
  const externes = dryRun ? 0 : await rappelerTraductionsExternes()
  if (externes) log(`${externes} dépôt(s) externe(s) rappelé(s) pour tests aveugles`)
  const rappelees = dryRun ? 0 : await rappelerSansCritique()
  if (rappelees > 0) log(`${rappelees} fiche(s) rappelée(s) pour critique`)
  const branches = await db
    .selectDistinct({ train: workSubmission.train })
    .from(workSubmission)
    .where(or(eq(workSubmission.status, 'en_pr'), like(workSubmission.note, '%[bdl-fusion-intent:%')))
  // Un retrait interrompu peut laisser une PR ouverte dont plus aucune fiche n'est « en_pr ».
  const enBase = new Set(branches.map((b) => b.train))
  for (const branche of branchesOuvertes()) {
    if (enBase.has(branche)) continue
    const [connue] = await db
      .select({ id: workSubmission.id })
      .from(workSubmission)
      .where(eq(workSubmission.train, branche))
      .limit(1)
    if (connue) branches.push({ train: branche })
    else log(`${branche} : PR ouverte sans fiche en base, laissée telle quelle`)
  }
  let ouverts = 0
  let bloques = 0
  const attendent: Train[] = []
  for (const { train: branche } of branches) {
    if (!branche) continue
    try {
      const pr = lirePr(branche)
      if (pr?.state !== 'OPEN') {
        if (!dryRun) await reconcilier(branche, pr)
        continue
      }
      ouverts++
      if (!dryRun) await sortirDepasses(branche)
      const train = await etatDuTrain(branche, pr)
      const decision = decider(train)
      const raison = 'raison' in decision ? `, ${decision.raison}` : ''
      log(`train #${train.number} (${train.fichiers.length} fiches) : ${decision.action}${raison}`)
      attendent.push(train)
      if (dryRun) continue
      if (decision.action === 'retirer') await retirer(train, decision.paths)
      else if (decision.action === 'clore') clore(train)
      else if (decision.action === 'examiner') {
        await examiner(train, decision.raison)
        // Un train bloqué ne retient pas les départs, tant qu'il reste rare.
        ouverts--
        bloques++
      } else if (decision.action === 'detacher') await detacher(branche, decision.paths)
      else if (decision.action === 'fusionner') await fusionner(branche)
    } catch (error) {
      // Un train en panne n'arrête pas les autres. Le passage suivant repart de l'état réel sur GitHub.
      console.error(`[intégrateur] ${branche} :`, error instanceof Error ? error.message : error)
      process.exitCode = 1
    }
  }
  if (!dryRun)
    for (const train of oublies(attendent, Date.now())) {
      try {
        rouvrirAilleurs(train)
      } catch (error) {
        console.error(`[intégrateur] ${train.branch} :`, error instanceof Error ? error.message : error)
        process.exitCode = 1
      }
    }
  try {
    await daterFusions()
  } catch (error) {
    // Une date manquante n'arrête pas les départs. Le passage suivant la redemande.
    console.error('[intégrateur] dates de fusion :', error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
  git('fetch', '--quiet', 'origin')
  // Les trains gardent leur capacité ; les aperçus sont servis ensuite, avec leur propre budget.
  for (const role of ['analyst', 'translate', 'analyst', 'translate'] as const) {
    if (ouverts >= REGLAGES.trainsOuverts || bloques >= REGLAGES.trainsBloques) break
    if (await ouvrir(role)) ouverts++
  }
  if (!dryRun) await receptions()
}

if (import.meta.main) {
  try {
    await (retraitsSeuls ? retraits() : passage())
  } finally {
    await client.end({ timeout: 5 })
  }
}
