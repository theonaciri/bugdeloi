import { describe, expect, test } from 'bun:test'
import { generateKeyPairSync } from 'node:crypto'
import {
  type Commentaire,
  decider,
  type Etat,
  type Fichier,
  toutesLesPages,
  traiter,
} from './fusion-authentifiee.ts'
import { type Avis, signerAvis } from './lib/avis.ts'
import { signer } from './lib/verdict.ts'

const paire = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return {
    publique: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    privee: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  }
}
const openai = paire()
const anthropic = paire()
const CLES = { anthropic: [anthropic.publique], openai: [openai.publique] }

const TETE = 'a'.repeat(40)
const DEPOT = 'theonaciri/bugdeloi'

const BASE = 'b'.repeat(40)
const cible = {
  depot: DEPOT,
  pr: 7,
  commit: TETE,
  base: BASE,
  diff: '1'.repeat(64),
  politique: '2'.repeat(64),
  auteurs: ['anthropic'],
}
const revue = (v: Partial<Avis> = {}, cle = openai.privee, heure = '2026-12-28T10:00:00Z') => ({
  body: `Relu.\n\n${signerAvis(
    { ...cible, role: 'relecteur', famille: 'openai', avis: 'favorable', defauts: 0, date: heure, ...v },
    cle,
  )}`,
  submittedAt: heure,
  lastEditedAt: null,
  commit: { oid: v.commit ?? TETE },
})
const attestation = (v: Partial<Avis> = {}, cle = anthropic.privee, heure?: string) =>
  revue({ role: 'auteur', famille: 'anthropic', ...v }, cle, heure)

const fichier = (path = 'corpus/cch/livre1/article_l111-1.catala_fr', f: Partial<Fichier> = {}) => ({
  path,
  change: 'ADDED',
  mode: '100644',
  ...f,
})

const succes = (name: string, workflow: string) =>
  ({ kind: 'run', name, workflow, producer: 'github-actions', state: 'success' }) as const

const etat = (e: Partial<Etat> = {}): Etat => ({
  depot: DEPOT,
  numero: 7,
  tete: TETE,
  base: BASE,
  diff: cible.diff,
  politique: cible.politique,
  aJour: true,
  source: 'corpus/x',
  robot: [],
  supprimes: [],
  branche: 'main',
  brouillon: false,
  fork: false,
  description: '',
  fichiers: [fichier()],
  commits: [{ message: 'corpus: x\n\nBugDeLoi-Family: anthropic' }],
  checks: [succes('verify', 'Vérification'), succes('corpus-check', 'Vérification du corpus Catala')],
  filsOuverts: 0,
  tronque: false,
  ...e,
  // L'auteur a toujours attesté, sauf dans les essais qui portent sur l'attestation.
  revues: [attestation(), ...(e.revues ?? [revue()])],
})

const action = (e: Partial<Etat> = {}) => decider(etat(e), CLES).action

describe('fusion authentifiée', () => {
  test('autorise le cas ordinaire : traduction, CI verte, avis signé d’une autre famille', () => {
    expect(decider(etat(), CLES)).toEqual({ action: 'fusionner', raisons: ['openai'] })
  })

  // Les cinq contre-cas de la proposition (#1714).
  test('une famille seulement déclarée ne vaut pas attestation', () => {
    const libre = { ...revue(), body: 'Favorable.\n\nBugDeLoi-Local-Review: openai' }
    expect(action({ revues: [libre] })).toBe('attendre')
  })

  test('un refus signé postérieur retire l’avis, sur le même commit', () => {
    const refus = revue({ avis: 'defavorable', defauts: 1 }, openai.privee, '2026-12-28T11:00:00Z')
    expect(action({ revues: [revue(), refus] })).toBe('attendre')
  })

  test.each(['scripts/catala-test-assertions.ts', 'scripts/une-seule.sh'])('%s reste manuel', (path) => {
    expect(action({ fichiers: [fichier(), fichier(path, { change: 'MODIFIED' })] })).toBe('manuel')
  })

  test('une famille contributrice, correcteur compris, ne s’approuve pas', () => {
    const commits = [
      { message: 'x\n\nBugDeLoi-Family: openai' },
      { message: 'y\n\nBugDeLoi-Family: anthropic\nBugDeLoi-Role: correction' },
    ]
    const auteurs = ['anthropic', 'openai']
    const attestent = [attestation({ auteurs }), attestation({ auteurs, famille: 'openai' }, openai.privee)]
    // Son outil refuse de signer ; un bloc qui omet sa contribution ne vise pas ce changement.
    expect(() => revue({ auteurs, famille: 'anthropic' }, anthropic.privee)).toThrow('ne relit pas')
    const omise = revue({ auteurs: ['openai'], famille: 'anthropic' }, anthropic.privee)
    expect(decider({ ...etat({ commits }), revues: [...attestent, omise] }, CLES)).toEqual({
      action: 'attendre',
      raisons: ['aucun avis authentifié d’une autre famille sur la tête exacte'],
    })
  })

  // Contre-cas de la relecture de #1723 : l'auteur réel déclare une autre famille, puis relit avec sa clé.
  test('déclarer une autre famille ne permet pas de se relire', () => {
    const commits = [{ message: 'x\n\nBugDeLoi-Family: openai' }]
    const soi = revue({ auteurs: ['openai'], famille: 'anthropic' }, anthropic.privee)
    const imitee = attestation({ auteurs: ['openai'], famille: 'openai' }, anthropic.privee)
    for (const revues of [[soi], [imitee, soi]])
      expect(decider(etat({ commits, revues }), CLES)).toEqual({
        action: 'attendre',
        raisons: ['auteur openai non authentifié sur ce changement'],
      })
  })

  test('l’attestation manquante, retirée ou périmée retient la fusion', () => {
    const seul = (...revues: Etat['revues']) => decider({ ...etat(), revues }, CLES).action
    expect(seul(attestation(), revue())).toBe('fusionner')
    expect(seul(revue())).toBe('attendre')
    expect(seul(attestation({ base: 'e'.repeat(40) }), revue())).toBe('attendre')
    expect(
      seul(attestation(), revue(), attestation({ avis: 'defavorable' }, undefined, '2026-12-28T11:00:00Z')),
    ).toBe('attendre')
    // La revue Codex dit qui a relu, pas qui a écrit.
    expect(decider({ ...etat(), revues: [], robot: [dit()] }, CLES).action).toBe('attendre')
  })

  // Second contre-cas : un avis valide rejoué quand la base, le diff ou la politique ont changé.
  test.each<[string, Partial<Etat>]>([
    ['la base', { base: 'e'.repeat(40) }],
    ['le diff', { diff: '3'.repeat(64) }],
    ['la politique', { politique: '4'.repeat(64) }],
    ['la politique, illisible', { politique: null }],
  ])('un avis signé ne vaut plus si %s change, même tête', (_, e) => {
    expect(action(e)).toBe('attendre')
  })

  test('un avis favorable recopié après un refus ne le lève pas', () => {
    const refus = revue({ avis: 'defavorable', defauts: 1 }, openai.privee, '2026-12-28T11:00:00Z')
    const rejoue = { ...revue(), submittedAt: '2026-12-28T12:00:00Z' }
    expect(action({ revues: [revue(), refus, rejoue] })).toBe('attendre')
    expect(action({ revues: [revue(), refus, revue({}, undefined, '2026-12-28T13:00:00Z')] })).toBe(
      'fusionner',
    )
  })

  // Contre-cas de la relecture de #1731 : trois familles, un refus V1, puis l'avis V2 d'une autre.
  test('un refus V1 ne se lève que par un avis V2 postérieur de la même famille', () => {
    const google = paire()
    const cles = { ...CLES, google: [google.publique] }
    const v1 = (avis: 'favorable' | 'defavorable') => ({
      ...revue(),
      submittedAt: '2026-12-28T11:00:00Z',
      body: signer(
        {
          depot: DEPOT,
          pr: 7,
          commit: TETE,
          famille: 'google',
          avis,
          defauts: 0,
          date: '2026-12-28T11:00:00Z',
        },
        google.privee,
      ),
    })
    const apres = revue({}, undefined, '2026-12-28T13:00:00Z')
    const leve = revue({ famille: 'google' }, google.privee, '2026-12-28T14:00:00Z')
    const juge = (...revues: Etat['revues']) => decider(etat({ revues }), cles)
    expect(juge(v1('defavorable'), apres)).toEqual({
      action: 'attendre',
      raisons: ['avis google défavorable, retiré ou illisible'],
    })
    expect(juge(v1('defavorable'), apres, leve).action).toBe('fusionner')
    expect(juge(v1('favorable'), apres).action).toBe('fusionner')
  })

  test('une clé retirée du registre n’autorise plus rien, un verdict V1 non plus', () => {
    const nouvelle = { ...CLES, openai: [paire().publique] }
    expect(decider(etat(), nouvelle).action).toBe('attendre')
    const v1 = signer(
      {
        depot: DEPOT,
        pr: 7,
        commit: TETE,
        famille: 'openai',
        avis: 'favorable',
        defauts: 0,
        date: '2026-12-28T10:00:00Z',
      },
      openai.privee,
    )
    expect(action({ revues: [{ ...revue(), body: v1 }] })).toBe('attendre')
  })

  test.each<[string, Partial<Etat>]>([
    ['aucun avis', { revues: [] }],
    ['clé qui n’est pas enregistrée', { revues: [revue({}, paire().privee)] }],
    ['main avancé, tête inchangée', { base: 'e'.repeat(40), aJour: false }],
    ['autre commit', { revues: [revue({ commit: 'c'.repeat(40) })] }],
    ['autre PR', { revues: [revue({ pr: 8 })] }],
    ['remarques en ligne', { revues: [revue({ defauts: 1 })] }],
    ['revue modifiée', { revues: [{ ...revue(), lastEditedAt: '2026-12-28T12:00:00Z' }] }],
    ['brouillon', { brouillon: true }],
    ['fil ouvert', { filsOuverts: 1 }],
    ['liste tronquée', { tronque: true }],
    ['CI absente', { checks: [] }],
    [
      'contrôle homonyme',
      { checks: [succes('verify', 'Autre'), succes('corpus-check', 'Vérification du corpus Catala')] },
    ],
    [
      'seconde exécution neutre à côté d’une réussite',
      { checks: [...etat().checks, { ...succes('verify', 'Vérification'), state: 'neutral' as const }] },
    ],
  ])('attend : %s', (_, e) => {
    expect(action(e)).toBe('attendre')
  })

  test.each<[string, Partial<Etat>]>([
    ['autre branche', { branche: 'dev' }],
    ['fork', { fork: true }],
    ['oracle', { fichiers: [fichier('corpus/oracles/cch/legiarti000000000001.yaml')] }],
    ['lien symbolique', { fichiers: [fichier(undefined, { mode: '120000' })] }],
    ['renommage', { fichiers: [fichier(undefined, { change: 'RENAMED' })] }],
    ['suppression', { fichiers: [fichier(undefined, { change: 'DELETED', mode: null })] }],
    ['commit sans famille', { commits: [{ message: 'x' }] }],
    ...['interfaces', 'oracles', 'redteam', 'doctrine'].map((d): [string, Partial<Etat>] => [
      `répertoire réservé ${d}`,
      { fichiers: [fichier(`corpus/${d}/article_l111-1.catala_fr`)] },
    ]),
  ])('laisse à la main : %s', (_, e) => {
    expect(action(e)).toBe('manuel')
  })
})

const bot = { login: 'chatgpt-codex-connector', __typename: 'Bot' }
const dit = (code: Record<string, unknown> = {}, c: Partial<Commentaire> = {}): Commentaire => ({
  author: bot,
  editor: bot,
  body: `<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ${JSON.stringify({
    code_review: {
      commit_sha: TETE,
      has_any_findings: false,
      has_unresolved_findings: false,
      status: 'completed',
      ...code,
    },
  })} -->\n`,
  ...c,
})

describe('revue Codex', () => {
  const seule = (robot: Commentaire[], e: Partial<Etat> = {}) => action({ revues: [], robot, ...e })

  test('sans constat, elle ne bloque pas un avis signé mais n’en tient jamais lieu', () => {
    expect(seule([dit()])).toBe('attendre')
    expect(action({ robot: [dit()] })).toBe('fusionner')
  })

  // Contre-cas de la relecture de #1731 : même tête, nouvelle cible, seul l'auteur a signé de nouveau.
  test('elle ne se rejoue pas quand la base, le diff et la politique ont changé', () => {
    const nouvelle = { base: 'e'.repeat(40), diff: '3'.repeat(64), politique: '4'.repeat(64) }
    const revues = [attestation(nouvelle, undefined, '2026-12-28T15:00:00Z')]
    expect(decider({ ...etat(nouvelle), revues, robot: [dit()] }, CLES)).toEqual({
      action: 'attendre',
      raisons: ['aucun avis authentifié d’une autre famille sur la tête exacte'],
    })
  })

  test.each<[string, Commentaire]>([
    ['un constat', dit({ has_any_findings: true })],
    ['en cours', dit({ status: 'running', has_any_findings: null })],
    ['un autre commit', dit({ commit_sha: 'c'.repeat(40) })],
    ['le compte partagé imite le robot', dit({}, { author: { login: 'theonaciri', __typename: 'User' } })],
    ['un utilisateur porte le nom du robot', dit({}, { author: { ...bot, __typename: 'User' } })],
    ['modifiée par un autre', dit({}, { editor: { login: 'theonaciri', __typename: 'User' } })],
  ])('ne suffit pas : %s', (_, c) => {
    expect(seule([c])).toBe('attendre')
  })

  test('un constat bloque même à côté d’un avis signé favorable', () => {
    expect(action({ robot: [dit({ has_any_findings: true })] })).toBe('attendre')
  })

  const securite = (etat: Record<string, unknown>): Commentaire =>
    dit({}, { body: dit().body.replace(/\} -->/, `,"security_review":${JSON.stringify(etat)}} -->`) })

  test('une revue de sécurité de la tête avec constat bloque', () => {
    const constat = {
      commit_sha: TETE,
      status: 'completed',
      has_any_findings: true,
      has_unresolved_findings: true,
    }
    expect(seule([securite(constat)])).toBe('attendre')
  })

  test('une revue de sécurité non demandée n’est pas exigée', () => {
    expect(action({ robot: [securite({ commit_sha: null, status: null })] })).toBe('fusionner')
  })

  test('deux résumés contradictoires : le dernier n’efface pas le constat', () => {
    expect(seule([dit({ has_any_findings: true }), dit()])).toBe('attendre')
  })

  test('un texte du robot qui n’est pas son résumé ne compte pas', () => {
    expect(seule([dit({}, { body: `Citation.\n${dit().body}` })])).toBe('attendre')
  })

  test('une revue signée puis modifiée retient la fusion, même avec la revue Codex', () => {
    const effacee = { ...revue(), body: 'Plus rien.', lastEditedAt: '2026-12-28T12:00:00Z' }
    expect(action({ revues: [effacee], robot: [dit()] })).toBe('attendre')
  })

  test('réécrit par un autre, sans son marqueur, il retient encore la fusion', () => {
    const efface = dit({}, { body: 'Plus de constat.', editor: { login: 'theonaciri', __typename: 'User' } })
    expect(action({ robot: [efface] })).toBe('attendre')
  })

  test('un commentaire du robot supprimé retient la fusion', () => {
    expect(seule([dit()], { supprimes: ['chatgpt-codex-connector'] })).toBe('attendre')
    expect(seule([dit()], { supprimes: [''] })).toBe('attendre')
  })

  test('un verdict signé tronqué retient la fusion, même avec la revue Codex', () => {
    const tronque = { ...revue(), body: '-----BEGIN BUGDELOI VERDICT-----\ntroncature' }
    expect(action({ revues: [tronque], robot: [dit()] })).toBe('attendre')
  })

  test('une branche de réception reste manuelle', () => {
    expect(seule([dit()], { source: 'reception/abc' })).toBe('manuel')
  })

  test('une fiche v3 fait partie de la liste', () => {
    expect(action({ fichiers: [fichier('corpus/analyses/LEGIARTI000000000001.v3.md')] })).toBe('fusionner')
  })
})

describe('traiter', () => {
  const depot = (...etats: Etat[]) => {
    const fusions: string[] = []
    let i = 0
    return {
      fusions,
      lire: async () => etats[Math.min(i++, etats.length - 1)] as Etat,
      fusionner: async (_: number, tete: string) => {
        fusions.push(tete)
      },
    }
  }

  test('en mode ombre, aucun appel de fusion', async () => {
    const d = depot(etat())
    expect(await traiter(d, 7, false, CLES)).toMatchObject({ action: 'fusionner', fusionnee: false })
    expect(d.fusions).toEqual([])
  })

  test('actif, ne fusionne pas tant qu’il reste une réserve', async () => {
    const d = depot(etat())
    expect(await traiter(d, 7, true, CLES)).toMatchObject({ action: 'fusionner', fusionnee: false })
    expect(d.fusions).toEqual([])
  })

  test('sans réserve, fusionne la tête relue', async () => {
    const d = depot(etat())
    expect(await traiter(d, 7, true, CLES, [])).toMatchObject({ fusionnee: true })
    expect(d.fusions).toEqual([TETE])
  })

  test.each<[string, Partial<Etat>]>([
    ['un fil s’ouvre', { filsOuverts: 1 }],
    ['la base change', { base: 'd'.repeat(40) }],
    ['la tête change', { tete: 'e'.repeat(40) }],
  ])('ne fusionne pas si %s entre les deux lectures', async (_, e) => {
    const d = depot(etat(), etat(e))
    expect(await traiter(d, 7, true, CLES, [])).toMatchObject({ action: 'attendre', fusionnee: false })
    expect(d.fusions).toEqual([])
  })
})

describe('toutesLesPages', () => {
  test('lit jusqu’à la première page incomplète', async () => {
    const tailles = [100, 100, 3]
    const lues = await toutesLesPages(async (page) =>
      Array.from({ length: tailles[page - 1] ?? 0 }, () => page),
    )
    expect(lues).toHaveLength(203)
  })
})
