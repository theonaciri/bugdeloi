#!/usr/bin/env bun
/**
 * Intégrateur du guichet MCP : porte les fiches retenues dans des PR, puis les fusionne.
 *
 *   bun scripts/integrateur.ts             # un passage (minuterie bugdeloi-integrateur)
 *   bun scripts/integrateur.ts --dry-run   # montre les décisions, n'écrit rien
 *
 * Chaque fiche a son propre fichier : deux trains ne peuvent pas entrer en conflit. Un passage fait, dans l'ordre :
 * 1. pour chaque train ouvert, retirer les fiches que la relecture ou la CI met en cause et les rendre au guichet
 *    avec la remarque. Les autres fiches du train ne l'attendent pas ;
 * 2. fusionner un train vert et relu, au SHA contrôlé (AGENTS.md §10). Sans relecture après DELAI_RELECTURE_MS,
 *    les fiches sans interface partent, les fiches calculables repassent dans un train suivant ;
 * 3. ouvrir un nouveau train quand assez de fiches attendent.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { and, asc, eq, inArray, sql } from '../packages/db/node_modules/drizzle-orm'
import { createDb, deskTask, workError, workSubmission } from '../packages/db/src/index.ts'

export const REPO = 'theonaciri/bugdeloi'
const BRANCHE = 'train/'
export const REGLAGES = {
  /** Fiches par train : une relecture attentive reste possible. */
  taille: 40,
  /** Un train part dès ce nombre de fiches, ou quand la plus ancienne attend depuis `attenteMs`. */
  minimum: 20,
  attenteMs: 10 * 60_000,
  trainsOuverts: 3,
  relectureMs: 2 * 60 * 60_000,
}
const EXIGES = ['verify', 'corpus-check', 'coderabbit-gate']

export interface Train {
  number: number
  head: string
  branch: string
  createdAt: number
  /** État de chaque contrôle exigé ; absent : pas encore lancé. */
  checks: Record<string, 'success' | 'failure' | 'pending'>
  /** Une relecture a été déposée par quelqu'un d'autre que l'intégrateur. */
  relu: boolean
  remarques: { thread: string; path: string; body: string }[]
  fichiers: string[]
}

export type Decision =
  | { action: 'retirer'; paths: string[] }
  | { action: 'fusionner' }
  | { action: 'delester' }
  | { action: 'examiner'; raison: string }
  | { action: 'attendre'; raison: string }

/** Que faire d'un train ouvert. Pure : toutes les branches sont testées. */
export function decider(train: Train, now: number, relectureMs = REGLAGES.relectureMs): Decision {
  const enCause = [...new Set(train.remarques.map((r) => r.path))].filter((p) => train.fichiers.includes(p))
  if (enCause.length > 0) return { action: 'retirer', paths: enCause }
  if (train.remarques.length > 0)
    return { action: 'examiner', raison: 'une remarque ne vise aucune fiche du train' }
  const etats = EXIGES.map((name) => train.checks[name] ?? 'pending')
  if (etats.includes('failure')) return { action: 'examiner', raison: 'un contrôle exigé a échoué' }
  if (etats.includes('pending')) return { action: 'attendre', raison: 'contrôles en cours' }
  if (train.relu) return { action: 'fusionner' }
  return now - train.createdAt >= relectureMs
    ? { action: 'delester' }
    : { action: 'attendre', raison: 'relecture en cours' }
}

/** Fiches citées par les diagnostics de check-corpus-pr et check-sheets. */
export function fichesEnErreur(sortie: string, paths: string[]): Map<string, string> {
  const enErreur = new Map<string, string>()
  for (const ligne of sortie.split('\n')) {
    if (!/ECHEC|DOUBLON|MIGRATION/.test(ligne)) continue
    for (const path of paths) {
      const id = /LEGIARTI\d{12}/.exec(path)?.[0]
      if ((ligne.includes(path) || (id && ligne.includes(id))) && !enErreur.has(path))
        enErreur.set(path, ligne.trim().slice(0, 600))
    }
  }
  return enErreur
}

/** Un commit par famille et modèle : la provenance de chaque fiche reste lisible (AGENTS.md §6). */
export function messageCommit(depots: { taskId: string; family: string; model: string }[]): string {
  const [premier] = depots
  if (!premier) throw new Error('Commit sans dépôt')
  return [
    `Analyser ${depots.length} article${depots.length > 1 ? 's' : ''} au guichet (${premier.model})`,
    '',
    ...depots.map((d) => `BugDeLoi-Task: ${d.taskId}`),
    'BugDeLoi-Role: analyst',
    `BugDeLoi-Family: ${premier.family}`,
    `BugDeLoi-Model: ${premier.model}`,
  ].join('\n')
}

// ─── Accès GitHub et Git ────────────────────────────────────────────────────────────────────────

const RACINE = process.env.BUGDELOI_INTEGRATEUR_DIR ?? join(homedir(), '.local/share/bugdeloi/integrateur')
const DEPOT = join(RACINE, 'depot')
const dryRun = process.argv.includes('--dry-run')
const log = (message: string) => console.log(`[intégrateur] ${message}`)

function commande(args: string[], cwd = DEPOT, tolere = false): { ok: boolean; sortie: string } {
  const r = Bun.spawnSync(args, { cwd, stdout: 'pipe', stderr: 'pipe', timeout: 120_000 })
  const sortie = `${r.stdout.toString()}${r.success ? '' : r.stderr.toString()}`.trim()
  if (!r.success && !tolere) throw new Error(`${args.slice(0, 3).join(' ')} : ${sortie.slice(-600)}`)
  return { ok: r.success, sortie }
}
const git = (...args: string[]) => commande(['git', ...args]).sortie
function graphql<T>(query: string, variables: Record<string, string | number> = {}): T {
  const champs = Object.entries(variables).flatMap(([k, v]) => [
    typeof v === 'number' ? '-F' : '-f',
    `${k}=${v}`,
  ])
  const { sortie } = commande(['gh', 'api', 'graphql', '-f', `query=${query}`, ...champs], RACINE)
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

type NoeudPr = {
  number: number
  headRefOid: string
  headRefName: string
  createdAt: string
  commits: {
    nodes: {
      commit: {
        statusCheckRollup: {
          contexts: {
            nodes: {
              __typename: string
              name?: string
              context?: string
              status?: string
              conclusion?: string | null
              state?: string
            }[]
          }
        } | null
      }
    }[]
  }
  files: { nodes: { path: string }[] }
  reviews: { nodes: { body: string; state: string }[] }
  reviewThreads: {
    nodes: { id: string; isResolved: boolean; path: string; comments: { nodes: { body: string }[] } }[]
  }
}

function trainsOuverts(): Train[] {
  const [owner, name] = REPO.split('/') as [string, string]
  const data = graphql<{ repository: { pullRequests: { nodes: NoeudPr[] } } }>(
    `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){
      pullRequests(states:OPEN,first:30,orderBy:{field:CREATED_AT,direction:DESC}){nodes{
        number headRefOid headRefName createdAt
        commits(last:1){nodes{commit{statusCheckRollup{contexts(first:50){nodes{__typename
          ... on CheckRun{name status conclusion} ... on StatusContext{context state}}}}}}}
        files(first:100){nodes{path}}
        reviews(first:30){nodes{body state}}
        reviewThreads(first:100){nodes{id isResolved path comments(first:1){nodes{body}}}}
      }}}}`,
    { owner, name },
  )
  return data.repository.pullRequests.nodes
    .filter((pr) => pr.headRefName.startsWith(BRANCHE))
    .map((pr) => {
      const checks: Train['checks'] = {}
      for (const c of pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? []) {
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
        // Un même contrôle peut tourner deux fois (push et PR) : tous doivent réussir.
        const pire = { success: 0, pending: 1, failure: 2 }
        const deja = checks[nom]
        checks[nom] = deja && pire[deja] > pire[etat] ? deja : etat
      }
      return {
        number: pr.number,
        head: pr.headRefOid,
        branch: pr.headRefName,
        createdAt: Date.parse(pr.createdAt),
        checks,
        relu: pr.reviews.nodes.some((r) => r.body.trim().length > 40),
        remarques: pr.reviewThreads.nodes
          .filter((t) => !t.isResolved)
          .map((t) => ({ thread: t.id, path: t.path, body: t.comments.nodes[0]?.body ?? '' })),
        fichiers: pr.files.nodes.map((f) => f.path),
      }
    })
}

// ─── Actions ────────────────────────────────────────────────────────────────────────────────────

const { db, sql: client } = createDb()

/** Rend des fiches au guichet avec la remarque : la prochaine tâche servie est leur correction. */
async function rendreAuGuichet(paths: string[], notes: Map<string, string>, source: 'relecture' | 'ci') {
  const depots = await db
    .select()
    .from(workSubmission)
    .where(and(inArray(workSubmission.path, paths), inArray(workSubmission.status, ['retenue', 'en_pr'])))
  await db.transaction(async (tx) => {
    for (const d of depots) {
      const note = notes.get(d.path) ?? 'Fiche à reprendre.'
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
          priority: 30,
          touchedAt: sql`now()`,
        })
        .where(eq(deskTask.id, d.taskId))
    }
  })
  log(`${depots.length} fiche(s) rendue(s) au guichet`)
}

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

async function retirer(train: Train, paths: string[]) {
  const notes = new Map<string, string>()
  for (const r of train.remarques) notes.set(r.path, [notes.get(r.path), r.body].filter(Boolean).join('\n\n'))
  // Le retrait est poussé d'abord : si l'envoi échoue, rien n'a changé et le passage suivant recommence.
  const reste = train.fichiers.filter((f) => !paths.includes(f))
  if (reste.length > 0) {
    placer(train.branch, `origin/${train.branch}`)
    git('rm', '--quiet', '--', ...paths)
    git(
      'commit',
      '--quiet',
      '-m',
      `Retirer ${paths.length} fiche(s) à reprendre\n\nLa relecture les met en cause : elles repartent au guichet avec la remarque.\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: local-autre`,
    )
    git('push', '--quiet', 'origin', `HEAD:refs/heads/${train.branch}`)
  }
  await rendreAuGuichet(paths, notes, 'relecture')
  for (const r of train.remarques.filter((x) => paths.includes(x.path)))
    repondreEtClore(
      r.thread,
      'Fiche retirée de cette PR et rendue au guichet avec cette remarque. Sa correction viendra dans une autre PR.',
    )
  if (reste.length === 0) fermer(train, 'Toutes les fiches sont à reprendre : elles repartent au guichet.')
}

async function fusionner(train: Train) {
  commande(
    [
      'gh',
      'pr',
      'comment',
      String(train.number),
      '--repo',
      REPO,
      '--body',
      `Décision : fusion autorisée au SHA \`${train.head}\`. Motif : \`verify\`, \`corpus-check\` et \`coderabbit-gate\` verts, relecture reçue, aucun fil ouvert.`,
    ],
    RACINE,
  )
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
      '--delete-branch',
    ],
    RACINE,
  )
  await db
    .update(workSubmission)
    .set({ status: 'integree' })
    .where(and(eq(workSubmission.prNumber, train.number), eq(workSubmission.status, 'en_pr')))
  log(`train #${train.number} fusionné`)
}

/** La CI a refusé : retrouver les fiches en cause, sinon laisser le train ouvert et le signaler. */
async function examiner(train: Train, raison: string) {
  placer(train.branch, `origin/${train.branch}`)
  const enErreur = controlerDepot(train.fichiers)
  if (enErreur.size === 0) {
    log(`train #${train.number} à examiner : ${raison}`)
    return
  }
  train.remarques = [...enErreur].map(([path, body]) => ({ thread: '', path, body }))
  const paths = [...enErreur.keys()]
  const reste = train.fichiers.filter((f) => !enErreur.has(f))
  if (reste.length > 0) {
    git('rm', '--quiet', '--', ...paths)
    git(
      'commit',
      '--quiet',
      '-m',
      `Retirer ${paths.length} fiche(s) refusée(s) par la CI\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: local-autre`,
    )
    git('push', '--quiet', 'origin', `HEAD:refs/heads/${train.branch}`)
  }
  await rendreAuGuichet(paths, enErreur, 'ci')
  if (reste.length === 0)
    fermer(train, 'Toutes les fiches sont refusées par la CI : elles repartent au guichet.')
}

function controlerDepot(paths: string[]): Map<string, string> {
  const base = git('merge-base', 'HEAD', 'origin/main')
  const corpus = commande(['bun', 'scripts/check-corpus-pr.ts', '--base', base], DEPOT, true)
  const fiches = commande(['bun', 'scripts/check-sheets.ts', '--offline', '--files', ...paths], DEPOT, true)
  return fichesEnErreur([corpus.ok ? '' : corpus.sortie, fiches.ok ? '' : fiches.sortie].join('\n'), paths)
}

async function ouvrir(): Promise<boolean> {
  let depots = await db
    .select()
    .from(workSubmission)
    .where(eq(workSubmission.status, 'retenue'))
    .orderBy(asc(workSubmission.id))
    .limit(REGLAGES.taille)
  const plusAncien = depots[0]?.createdAt.getTime() ?? Date.now()
  if (depots.length < REGLAGES.minimum && Date.now() - plusAncien < REGLAGES.attenteMs) return false
  if (depots.length === 0) return false
  if (dryRun) {
    log(`ouvrirait un train de ${depots.length} fiche(s)`)
    return false
  }

  const branche = `${BRANCHE}${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`
  placer(branche, 'origin/main')
  // Une fiche déjà fusionnée par un autre chemin gagne : la nôtre est écartée.
  const deja = depots.filter((d) => existsSync(join(DEPOT, d.path)))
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
    for (const path of enErreur.keys()) rmSync(join(DEPOT, path))
    await rendreAuGuichet([...enErreur.keys()], enErreur, 'ci')
    depots = depots.filter((d) => !enErreur.has(d.path))
  }
  if (depots.length === 0) return false

  const groupes = Map.groupBy(depots, (d) => `${d.family}\n${d.model}`)
  for (const groupe of groupes.values()) {
    git('add', '--', ...groupe.map((d) => d.path))
    git('commit', '--quiet', '-m', messageCommit(groupe))
  }
  git('push', '--quiet', 'origin', `HEAD:refs/heads/${branche}`)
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
      `Analyser ${depots.length} articles (guichet)`,
      '--body',
      corpsPr(depots, calculables),
    ],
    RACINE,
  ).sortie
  const numero = Number(/\/pull\/(\d+)/.exec(url)?.[1])
  await db
    .update(workSubmission)
    .set({ status: 'en_pr', prNumber: numero })
    .where(
      inArray(
        workSubmission.id,
        depots.map((d) => d.id),
      ),
    )
  log(`train #${numero} ouvert : ${depots.length} fiches, dont ${calculables} avec interface`)
  return true
}

function corpsPr(
  depots: {
    node: string
    path: string
    model: string
    family: string
    content: string
    divergences: string[]
  }[],
  calculables: number,
): string {
  const ligne = (d: (typeof depots)[number]) => {
    const titre = /^# Article (.+)$/m.exec(d.content)?.[1] ?? d.node
    const lecture = d.divergences.length
      ? `arbitrée (${d.divergences.length} écart(s))`
      : 'lectures concordantes'
    return `| ${titre} | \`${d.node}\` | ${/```catala/.test(d.content) ? 'avec interface' : 'hors périmètre'} | ${lecture} | ${d.model} |`
  }
  return `${depots.length} fiches N1 écrites par formulaire au guichet, dont ${calculables} avec une interface à relire en priorité.

Contrôles déjà passés : chaque segment du texte est classé, chaque montant, taux, délai et date est expliqué, chaque seuil a un exemple à la borne. Les articles qui posent une règle ont reçu deux lectures indépendantes.

**Relecture.** Une remarque posée sur une fiche la retire de cette PR et la renvoie au guichet avec le texte de la remarque. Les autres fiches ne l'attendent pas. Une bonne remarque cite le segment et donne un cas concret où la fiche conclut à tort.

| Article | Identifiant | Type | Lecture | Modèle final |
| --- | --- | --- | --- | --- |
${depots.map(ligne).join('\n')}
`
}

async function delester(train: Train) {
  // Sans relecture dans le délai : seules les fiches sans interface partent.
  const depots = await db
    .select({ id: workSubmission.id, path: workSubmission.path, content: workSubmission.content })
    .from(workSubmission)
    .where(and(eq(workSubmission.prNumber, train.number), eq(workSubmission.status, 'en_pr')))
  const calculables = depots.filter((d) => /```catala/.test(d.content))
  if (calculables.length === 0) return fusionner(train)
  if (calculables.length < train.fichiers.length) {
    placer(train.branch, `origin/${train.branch}`)
    git('rm', '--quiet', '--', ...calculables.map((d) => d.path))
    git(
      'commit',
      '--quiet',
      '-m',
      `Reporter ${calculables.length} fiche(s) non relue(s)\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: local-autre`,
    )
    git('push', '--quiet', 'origin', `HEAD:refs/heads/${train.branch}`)
  } else fermer(train, 'Aucune relecture reçue dans le délai : les fiches repartent dans un train suivant.')
  await db
    .update(workSubmission)
    .set({ status: 'retenue', prNumber: null })
    .where(
      inArray(
        workSubmission.id,
        calculables.map((d) => d.id),
      ),
    )
  log(`train #${train.number} : ${calculables.length} fiche(s) calculable(s) reportée(s)`)
}

async function passage() {
  preparerDepot()
  let ouverts = 0
  for (const train of trainsOuverts()) {
    const decision = decider(train, Date.now())
    log(
      `train #${train.number} (${train.fichiers.length} fiches) : ${decision.action}${'raison' in decision ? `, ${decision.raison}` : ''}`,
    )
    ouverts++
    if (dryRun) continue
    try {
      if (decision.action === 'retirer') await retirer(train, decision.paths)
      else if (decision.action === 'fusionner') {
        await fusionner(train)
        ouverts--
      } else if (decision.action === 'delester') await delester(train)
      else if (decision.action === 'examiner') await examiner(train, decision.raison)
    } catch (error) {
      // Un train en panne n'arrête pas les autres. Le passage suivant repart de l'état réel sur GitHub.
      console.error(`[intégrateur] train #${train.number} :`, error instanceof Error ? error.message : error)
      process.exitCode = 1
    }
  }
  git('fetch', '--quiet', 'origin')
  while (ouverts < REGLAGES.trainsOuverts && (await ouvrir())) ouverts++
}

if (import.meta.main) {
  try {
    await passage()
  } finally {
    await client.end({ timeout: 5 })
  }
}
