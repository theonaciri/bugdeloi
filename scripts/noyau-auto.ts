#!/usr/bin/env bun
/**
 * Fait suivre LEGI aux certificats, sans intervention : régénère, ouvre une PR si un certificat change, la fusionne quand la
 * CI l'accepte. Aucun jugement ici : le noyau de `main` écrit les fichiers et `corpus-check` les recalcule (docs/NOYAU.md).
 *
 *   bun scripts/noyau-auto.ts             un passage (minuterie bugdeloi-noyau)
 *   bun scripts/noyau-auto.ts --dry-run   dit ce qu'il ferait, sans rien envoyer
 *
 * Ce programme ne fusionne que le commit qu'il a lui-même envoyé : son SHA est noté avant l'envoi. Il travaille dans son
 * propre clone. Un échec laisse la PR ouverte et fait échouer le service : personne ne force le passage.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const REPO = 'theonaciri/bugdeloi'
const BRANCHE = 'noyau/auto'
const EXIGES = ['verify', 'corpus-check', 'coderabbit-gate']
/** GitHub Actions : un contrôle du même nom posé par une autre application ne compte pas. */
const ACTIONS_APP_ID = 15368
/** Statut par lequel ce programme signe son commit. La garde n'exempte de revue que ce commit (`review-gate.ts`). */
const SIGNATURE = 'bugdeloi/noyau-auto'
/** Au-delà, une perte de certificats ressemble à une base incomplète plus qu'à une réforme : rien n'est publié. */
const PERTE_MAX = 0.2

export interface PrOuverte {
  number: number
  head: string
  fichiers: string[]
  /** La liste des fichiers ou des contrôles n'a pas été lue en entier. */
  tronquee: boolean
  fork: boolean
  conflit: boolean
  brouillon: boolean
  filsOuverts: number
  /** Une revue demande des changements. */
  refusee: boolean
  base: string
  controles: Record<string, 'success' | 'failure' | 'pending'>
}
export type Decision =
  | { action: 'generer' }
  | { action: 'fusionner' }
  | { action: 'refaire'; raison: string }
  | { action: 'attendre'; raison: string }
  | { action: 'examiner'; raison: string }

/** Que faire de la PR ouverte ? `envoyes` : derniers commits envoyés par ce programme. */
export function decider(pr: PrOuverte | null, envoyes: readonly string[]): Decision {
  if (!pr) return { action: 'generer' }
  if (pr.fork || pr.base !== 'main' || !envoyes.includes(pr.head))
    return { action: 'examiner', raison: 'le commit de la PR ne vient pas de ce programme' }
  if (pr.tronquee) return { action: 'examiner', raison: 'PR lue en partie' }
  if (!pr.fichiers.length || pr.fichiers.some((f) => !f.startsWith('certificats/')))
    return { action: 'examiner', raison: 'la PR touche autre chose que certificats/' }
  // Un brouillon ne se fusionne pas : l'attendre serait sans fin et sans bruit.
  if (pr.brouillon)
    return {
      action: 'examiner',
      raison: `PR en brouillon : la remettre en relecture (gh pr ready ${pr.number} --repo ${REPO}) pour que le suivi reprenne`,
    }
  if (pr.refusee) return { action: 'examiner', raison: 'une revue demande des changements' }
  if (pr.filsOuverts) return { action: 'examiner', raison: `${pr.filsOuverts} remarque(s) sans réponse` }
  // Main a avancé sous la PR : les certificats se recalculent, ils ne se fusionnent pas à la main.
  if (pr.conflit) return { action: 'refaire', raison: 'conflit avec main' }
  const rates = EXIGES.filter((c) => pr.controles[c] === 'failure')
  if (rates.length) return { action: 'examiner', raison: `${rates.join(', ')} en échec` }
  const manquants = EXIGES.filter((c) => pr.controles[c] !== 'success')
  if (manquants.length) return { action: 'attendre', raison: `${manquants.join(', ')} en cours` }
  return { action: 'fusionner' }
}

interface Bilan {
  examines_le: string
  certifies: number
}
/**
 * Faut-il publier ce que la génération a changé ? `changes` : chemins modifiés. La date d'examen seule change chaque jour et ne
 * justifie pas une PR ; le nombre d'articles, les motifs ou les articles presque reconnus, si.
 */
export function aPublier(
  changes: string[],
  avant: Bilan | null,
  apres: Bilan,
): { publier: boolean; erreur?: string } {
  const sansDate = (b: Bilan | null) => JSON.stringify({ ...b, examines_le: '' })
  if (!changes.some((c) => c !== 'certificats/bilan.json') && sansDate(avant) === sansDate(apres))
    return { publier: false }
  if (avant && apres.certifies < avant.certifies * (1 - PERTE_MAX))
    return {
      publier: false,
      erreur: `${avant.certifies - apres.certifies} certificats perdus sur ${avant.certifies} : base LEGI à vérifier`,
    }
  return { publier: true }
}

const ETAT = join(homedir(), '.local/share/bugdeloi/noyau-auto')
const CLONE = join(ETAT, 'depot')
const ENVOYE = join(ETAT, 'envoye')

function lancer(commande: string[], cwd = CLONE): string {
  const p = Bun.spawnSync(commande, { cwd, stdout: 'pipe', stderr: 'pipe' })
  if (p.exitCode !== 0)
    throw new Error(
      `${commande.slice(0, 3).join(' ')} : code ${p.exitCode}\n${p.stderr.toString().slice(-1500)}`,
    )
  return p.stdout.toString()
}
const dire = (texte: string) => console.log(`[noyau-auto] ${texte}`)
const lireBilan = (): Bilan | null => {
  const f = join(CLONE, 'certificats/bilan.json')
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Bilan) : null
}

function actualiser() {
  // Par SSH, comme l'intégrateur : en HTTPS le service n'a aucun identifiant, et chaque envoi échouait depuis le 23/12.
  const adresse = `git@github.com:${REPO}.git`
  if (!existsSync(CLONE)) lancer(['git', 'clone', '-q', adresse, CLONE], ETAT)
  else lancer(['git', 'remote', 'set-url', 'origin', adresse])
  lancer(['git', 'fetch', '-q', '--prune', 'origin'])
  lancer(['git', 'checkout', '-q', '--force', '-B', BRANCHE, 'origin/main'])
  lancer(['git', 'clean', '-fdq', '--', 'certificats'])
  lancer(['bun', 'install', '--frozen-lockfile'])
}

/**
 * Le pire état l'emporte : `verify` tourne deux fois, un succès ne cache pas un échec. Un contrôle fini autrement que par un
 * succès (annulé, sauté) est un échec : l'attendre serait sans fin.
 */
export function pire(etats: string[]): 'success' | 'failure' | 'pending' {
  if (etats.some((e) => !['success', 'pending'].includes(e))) return 'failure'
  return etats.length > 0 && etats.every((e) => e === 'success') ? 'success' : 'pending'
}

const api = <T>(chemin: string): T[] =>
  (
    JSON.parse(lancer(['gh', 'api', '--paginate', '--slurp', `repos/${REPO}/${chemin}`], ETAT)) as (T | T[])[]
  ).flat() as T[]

function lirePr(): PrOuverte | null {
  const [proprietaire] = REPO.split('/')
  const ouvertes = api<{
    number: number
    draft: boolean
    head: { sha: string; repo: { full_name: string } | null }
    base: { ref: string }
  }>(`pulls?state=open&head=${proprietaire}:${BRANCHE}`)
  const [pr, autre] = ouvertes
  if (!pr) return null
  const sha = pr.head.sha
  const detail = api<{ mergeable: boolean | null; changed_files: number }>(`pulls/${pr.number}`)[0]
  const fichiers = api<{ filename: string; previous_filename?: string }>(
    `pulls/${pr.number}/files?per_page=100`,
  )
  const passages = api<{
    check_runs: { name: string; status: string; conclusion: string | null; app: { id: number } }[]
  }>(`commits/${sha}/check-runs?per_page=100`).flatMap((p) => p.check_runs)
  const statuts = api<{
    context: string
    state: string
    created_at: string
    creator: { login: string } | null
  }>(`commits/${sha}/statuses?per_page=100`)
  const garde = statuts
    .filter((s) => s.context === 'coderabbit-gate' && s.creator?.login === 'github-actions[bot]')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const controles: PrOuverte['controles'] = { 'coderabbit-gate': pire(garde ? [garde.state] : []) }
  for (const nom of ['verify', 'corpus-check'])
    controles[nom] = pire(
      passages
        .filter((c) => c.name === nom && c.app.id === ACTIONS_APP_ID)
        .map((c) => (c.status === 'completed' ? (c.conclusion ?? 'inconnu') : 'pending')),
    )
  const requete = `query{repository(owner:"${proprietaire}",name:"${REPO.split('/')[1]}"){pullRequest(number:${pr.number}){reviewThreads(first:100){totalCount nodes{isResolved}}}}}`
  const fils = (
    JSON.parse(lancer(['gh', 'api', 'graphql', '-f', `query=${requete}`], ETAT)) as {
      data: {
        repository: {
          pullRequest: { reviewThreads: { totalCount: number; nodes: { isResolved: boolean }[] } }
        }
      }
    }
  ).data.repository.pullRequest.reviewThreads
  return {
    number: pr.number,
    head: sha,
    base: pr.base.ref,
    fork: pr.head.repo?.full_name !== REPO,
    conflit: detail?.mergeable === false,
    brouillon: pr.draft,
    fichiers: fichiers.flatMap((f) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]),
    tronquee:
      Boolean(autre) || fichiers.length !== detail?.changed_files || fils.totalCount > fils.nodes.length,
    refusee: api<{ state: string }>(`pulls/${pr.number}/reviews?per_page=100`).some(
      (x) => x.state === 'CHANGES_REQUESTED',
    ),
    filsOuverts: fils.nodes.filter((t) => !t.isResolved).length,
    controles,
  }
}

const envoyes = () => (existsSync(ENVOYE) ? readFileSync(ENVOYE, 'utf8').split('\n').filter(Boolean) : [])
/** Repose la signature si une coupure l'a empêchée : sans elle, la garde attendrait une revue pour toujours. */
const signer = (sha: string) =>
  lancer(
    [
      'gh',
      'api',
      `repos/${REPO}/statuses/${sha}`,
      '-f',
      'state=success',
      '-f',
      `context=${SIGNATURE}`,
      '-f',
      'description=Certificats engendrés par le noyau de main',
    ],
    ETAT,
  )

/** Commit distant de la branche, ou rien si elle n'existe pas. */
const teteDistante = () =>
  lancer(['git', 'ls-remote', 'origin', `refs/heads/${BRANCHE}`])
    .split('\t')[0]
    ?.trim() ?? ''

function publier(dryRun: boolean, ouverte: PrOuverte | null) {
  const distant = teteDistante()
  // Une branche sans PR reste d'une fusion passée, ou vient d'un autre : seul un commit de ce programme se remplace.
  if (distant && !envoyes().includes(distant))
    throw new Error(`${BRANCHE} porte un commit inconnu : ${distant}`)
  const ancien = lireBilan()
  const avant = ancien?.certifies ?? 0
  lancer(['bun', 'scripts/noyau.ts', 'generer'])
  const changes = lancer(['git', 'status', '--porcelain', '-uall', '--', 'certificats'])
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3))
  const nouveau = lireBilan()
  if (!nouveau) throw new Error('bilan absent après génération')
  const { publier: oui, erreur } = aPublier(changes, ancien, nouveau)
  if (erreur) throw new Error(erreur)
  if (!oui) {
    // Main a déjà ces certificats : la PR en conflit n'a plus d'objet, et la garder ferait tourner chaque passage pour rien.
    if (ouverte && !dryRun)
      lancer([
        'gh',
        'pr',
        'close',
        String(ouverte.number),
        '--repo',
        REPO,
        '--comment',
        'Main contient déjà ces certificats.',
      ])
    return dire(
      `rien à publier : ${avant} certificats à jour${ouverte ? `, PR #${ouverte.number} close` : ''}`,
    )
  }
  lancer(['bun', 'scripts/noyau.ts', 'verifier'])
  const ids = [
    ...new Set(changes.flatMap((c) => /^certificats\/(?:textes\/)?(LEGIARTI\d{12})/.exec(c)?.[1] ?? [])),
  ]
  const resume = `${ids.length} article(s) ajouté(s), retiré(s) ou régénéré(s) ; ${nouveau.certifies} au total, ${avant} avant.`
  if (dryRun) return dire(`publierait : ${resume}`)
  lancer(['git', 'add', '--', 'certificats'])
  lancer([
    'git',
    'commit',
    '-q',
    '-m',
    `Suivre LEGI : ${nouveau.certifies} articles certifiés\n\n${resume}\nFichiers engendrés par le noyau de main.`,
  ])
  const sha = lancer(['git', 'rev-parse', 'HEAD']).trim()
  // Noté avant l'envoi : une coupure entre les deux laisse une PR que le prochain passage reconnaît.
  // L'ancien reste admis : si l'envoi échoue, la PR porte encore son commit.
  writeFileSync(ENVOYE, [sha, ...envoyes()].slice(0, 5).join('\n'))
  // N'écrase que le commit lu au début du passage : un commit poussé entre-temps par quelqu'un fait échouer l'envoi.
  lancer(['git', 'push', '-q', `--force-with-lease=refs/heads/${BRANCHE}:${distant}`, 'origin', BRANCHE])
  signer(sha)
  if (!ouverte)
    lancer([
      'gh',
      'pr',
      'create',
      '--repo',
      REPO,
      '--base',
      'main',
      '--head',
      BRANCHE,
      '--title',
      `Suivre LEGI : ${nouveau.certifies} articles certifiés`,
      '--body',
      `${resume}\n\nPR ouverte par \`scripts/noyau-auto.ts\`. Le noyau de main a écrit ces fichiers ; \`corpus-check\` les recalcule et compare leurs textes à LEGI. Un certificat retiré ne valait plus.\n\n${ids
        .slice(0, 100)
        .map((i) => `- ${i}`)
        .join('\n')}`,
    ])
  dire(`PR envoyée au commit ${sha.slice(0, 12)} : ${resume}`)
}

if (import.meta.main) {
  const dryRun = process.argv.includes('--dry-run')
  mkdirSync(ETAT, { recursive: true })
  const pr = lirePr()
  const d = decider(pr, envoyes())
  dire(`${pr ? `PR #${pr.number}` : 'aucune PR'} : ${d.action}${'raison' in d ? `, ${d.raison}` : ''}`)
  if (d.action === 'generer' || d.action === 'refaire') {
    actualiser()
    publier(dryRun, pr)
  } else if (d.action === 'attendre' && pr && !dryRun) {
    if (pr.controles['coderabbit-gate'] !== 'success') signer(pr.head)
  } else if (d.action === 'fusionner' && pr && !dryRun) {
    lancer(
      [
        'gh',
        'pr',
        'comment',
        String(pr.number),
        '--repo',
        REPO,
        '--body',
        `Décision : fusion autorisée au SHA ${pr.head}. Motif : fichiers engendrés par le noyau de main, contrôles exigés verts.`,
      ],
      ETAT,
    )
    lancer(
      ['gh', 'pr', 'merge', String(pr.number), '--repo', REPO, '--squash', '--match-head-commit', pr.head],
      ETAT,
    )
    dire(`PR #${pr.number} fusionnée`)
  } else if (d.action === 'examiner') process.exit(1)
}
