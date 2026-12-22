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
  filsOuverts: number
  controles: Record<string, 'success' | 'failure' | 'pending'>
}
export type Decision =
  | { action: 'generer' }
  | { action: 'fusionner' }
  | { action: 'refaire'; raison: string }
  | { action: 'attendre'; raison: string }
  | { action: 'examiner'; raison: string }

/** Que faire de la PR ouverte ? `envoye` : dernier commit envoyé par ce programme. */
export function decider(pr: PrOuverte | null, envoye: string | null): Decision {
  if (!pr) return { action: 'generer' }
  if (pr.fork || pr.head !== envoye)
    return { action: 'examiner', raison: 'le commit de la PR ne vient pas de ce programme' }
  if (pr.tronquee) return { action: 'examiner', raison: 'PR lue en partie' }
  if (!pr.fichiers.length || pr.fichiers.some((f) => !f.startsWith('certificats/')))
    return { action: 'examiner', raison: 'la PR touche autre chose que certificats/' }
  if (pr.filsOuverts) return { action: 'examiner', raison: `${pr.filsOuverts} remarque(s) sans réponse` }
  // Main a avancé sous la PR : les certificats se recalculent, ils ne se fusionnent pas à la main.
  if (pr.conflit) return { action: 'refaire', raison: 'conflit avec main' }
  const rates = EXIGES.filter((c) => pr.controles[c] === 'failure')
  if (rates.length) return { action: 'examiner', raison: `${rates.join(', ')} en échec` }
  const manquants = EXIGES.filter((c) => pr.controles[c] !== 'success')
  if (manquants.length) return { action: 'attendre', raison: `${manquants.join(', ')} en cours` }
  return { action: 'fusionner' }
}

/**
 * Faut-il publier ce que la génération a changé ? `changes` : chemins modifiés. Le bilan seul change chaque jour avec la
 * date : il ne justifie pas une PR.
 */
export function aPublier(
  changes: string[],
  avant: number,
  apres: number,
): { publier: boolean; erreur?: string } {
  if (!changes.some((c) => /^certificats\/(?:textes\/)?LEGIARTI/.test(c))) return { publier: false }
  if (avant > 0 && apres < avant * (1 - PERTE_MAX))
    return {
      publier: false,
      erreur: `${avant - apres} certificats perdus sur ${avant} : base LEGI à vérifier`,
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
const certifies = () =>
  existsSync(join(CLONE, 'certificats/bilan.json'))
    ? (JSON.parse(readFileSync(join(CLONE, 'certificats/bilan.json'), 'utf8')) as { certifies: number })
        .certifies
    : 0

function actualiser() {
  mkdirSync(ETAT, { recursive: true })
  if (!existsSync(CLONE)) lancer(['git', 'clone', '-q', `https://github.com/${REPO}.git`, CLONE], ETAT)
  lancer(['git', 'fetch', '-q', '--prune', 'origin'])
  lancer(['git', 'checkout', '-q', '--force', '-B', BRANCHE, 'origin/main'])
  lancer(['git', 'clean', '-fdq', '--', 'certificats'])
  lancer(['bun', 'install', '--frozen-lockfile'])
}

interface Reponse {
  data: {
    repository: {
      pullRequests: {
        nodes: {
          number: number
          headRefOid: string
          isCrossRepository: boolean
          mergeable: string
          files: { totalCount: number; nodes: { path: string }[] }
          reviewThreads: { totalCount: number; nodes: { isResolved: boolean }[] }
          commits: {
            nodes: {
              commit: {
                statusCheckRollup: {
                  contexts: {
                    pageInfo: { hasNextPage: boolean }
                    nodes: { name?: string; conclusion?: string | null; context?: string; state?: string }[]
                  }
                } | null
              }
            }[]
          }
        }[]
      }
    }
  }
}

/** Le pire état l'emporte : `verify` tourne deux fois, un succès ne cache pas un échec. */
export function pire(etats: string[]): 'success' | 'failure' | 'pending' {
  if (etats.some((e) => /^(?:FAILURE|ERROR|TIMED_OUT|ACTION_REQUIRED|STARTUP_FAILURE)$/.test(e)))
    return 'failure'
  return etats.length > 0 && etats.every((e) => e === 'SUCCESS') ? 'success' : 'pending'
}

function lirePr(): PrOuverte | null {
  const [owner, name] = REPO.split('/')
  const requete = `query($o:String!,$n:String!,$b:String!){repository(owner:$o,name:$n){pullRequests(headRefName:$b,states:OPEN,first:2){nodes{
    number headRefOid isCrossRepository mergeable
    files(first:100){totalCount nodes{path}}
    reviewThreads(first:50){totalCount nodes{isResolved}}
    commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){pageInfo{hasNextPage}
      nodes{... on CheckRun{name conclusion} ... on StatusContext{context state}}}}}}}}}}}`
  const r = JSON.parse(
    lancer([
      'gh',
      'api',
      'graphql',
      '-f',
      `query=${requete}`,
      '-f',
      `o=${owner}`,
      '-f',
      `n=${name}`,
      '-f',
      `b=${BRANCHE}`,
    ]),
  ) as Reponse
  const [pr, autre] = r.data.repository.pullRequests.nodes
  if (!pr) return null
  const contextes = pr.commits.nodes[0]?.commit.statusCheckRollup?.contexts
  const controles: PrOuverte['controles'] = {}
  for (const nom of EXIGES)
    controles[nom] = pire(
      (contextes?.nodes ?? [])
        .filter((c) => (c.name ?? c.context) === nom)
        .map((c) => c.conclusion ?? c.state ?? 'PENDING'),
    )
  return {
    number: pr.number,
    head: pr.headRefOid,
    fork: pr.isCrossRepository,
    conflit: pr.mergeable === 'CONFLICTING',
    fichiers: pr.files.nodes.map((f) => f.path),
    tronquee:
      Boolean(autre) ||
      pr.files.totalCount > pr.files.nodes.length ||
      pr.reviewThreads.totalCount > pr.reviewThreads.nodes.length ||
      Boolean(contextes?.pageInfo.hasNextPage),
    filsOuverts: pr.reviewThreads.nodes.filter((t) => !t.isResolved).length,
    controles,
  }
}

function publier(dryRun: boolean) {
  const avant = certifies()
  lancer(['bun', 'scripts/noyau.ts', 'generer'])
  const changes = lancer(['git', 'status', '--porcelain', '-uall', '--', 'certificats'])
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3))
  const { publier: oui, erreur } = aPublier(changes, avant, certifies())
  if (erreur) throw new Error(erreur)
  if (!oui) return dire(`rien à publier : ${avant} certificats à jour`)
  lancer(['bun', 'scripts/noyau.ts', 'verifier'])
  const ids = [...new Set(changes.flatMap((c) => /^certificats\/(LEGIARTI\d{12})\//.exec(c)?.[1] ?? []))]
  const resume = `${ids.length} certificat(s) ajouté(s), retiré(s) ou régénéré(s) ; ${certifies()} au total, ${avant} avant.`
  if (dryRun) return dire(`publierait : ${resume}`)
  lancer(['git', 'add', '--', 'certificats'])
  lancer([
    'git',
    'commit',
    '-q',
    '-m',
    `Suivre LEGI : ${certifies()} articles certifiés\n\n${resume}\nFichiers engendrés par le noyau de main.`,
  ])
  const sha = lancer(['git', 'rev-parse', 'HEAD']).trim()
  // Noté avant l'envoi : une coupure entre les deux laisse une PR que le prochain passage reconnaît.
  writeFileSync(ENVOYE, sha)
  lancer(['git', 'push', '-q', '--force', 'origin', BRANCHE])
  if (!lirePr())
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
      `Suivre LEGI : ${certifies()} articles certifiés`,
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
  actualiser()
  const pr = lirePr()
  const d = decider(pr, existsSync(ENVOYE) ? readFileSync(ENVOYE, 'utf8').trim() : null)
  dire(`${pr ? `PR #${pr.number}` : 'aucune PR'} : ${d.action}${'raison' in d ? `, ${d.raison}` : ''}`)
  if (d.action === 'generer' || d.action === 'refaire') publier(dryRun)
  else if (d.action === 'fusionner' && pr && !dryRun) {
    lancer([
      'gh',
      'pr',
      'comment',
      String(pr.number),
      '--repo',
      REPO,
      '--body',
      `Décision : fusion autorisée au SHA ${pr.head}. Motif : fichiers engendrés par le noyau de main, contrôles exigés verts.`,
    ])
    lancer([
      'gh',
      'pr',
      'merge',
      String(pr.number),
      '--repo',
      REPO,
      '--squash',
      '--match-head-commit',
      pr.head,
    ])
    dire(`PR #${pr.number} fusionnée`)
  } else if (d.action === 'examiner') process.exit(1)
}
