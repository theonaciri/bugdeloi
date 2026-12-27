import { expect, test } from 'bun:test'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { empreinteFichier } from '../packages/core/src/traduction.ts'
import {
  aMettreAJour,
  aRelancer,
  brancheReception,
  composer,
  corpsOrigines,
  decider,
  depassee,
  fichesEnErreur,
  fichiersRelus,
  lireTrain,
  lotsParRelecteur,
  memeContenu,
  messageCommit,
  oublies,
  parcours,
  placeDuDepot,
  receptionEnAttente,
  relecteurAttendu,
  remettreAuDepart,
  reprisePermise,
  requeteFusions,
  resteAuteur,
  siteAJour,
  sortDuDepot,
  type Train,
  toujoursOublie,
  viseLaFiche,
} from './integrateur.ts'
import { signer, type Verdict } from './lib/verdict.ts'

const a = 'corpus/analyses/LEGIARTI000000000001.md'
const b = 'corpus/analyses/LEGIARTI000000000002.md'
const vert = { verify: 'success', 'corpus-check': 'success', 'coderabbit-gate': 'success' } as const
const SHA = `abcdef0123${'0'.repeat(30)}`
const paire = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return {
    publique: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    privee: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  }
}
const [openai, anthropic] = [paire(), paire()]
const cles = { openai: [openai.publique], anthropic: [anthropic.publique] }
const pied = (v: Partial<Verdict> = {}, cle = openai) =>
  signer(
    {
      depot: 'theonaciri/bugdeloi',
      pr: 1,
      commit: SHA,
      famille: 'openai',
      avis: 'favorable',
      defauts: 0,
      date: '2026-12-26T20:00:00Z',
      ...v,
    },
    cle.privee,
  )
const train: Train = {
  number: 1,
  head: 'x',
  branch: 'train/1',
  createdAt: 0,
  checks: vert,
  relectures: ['x'],
  bloque: false,
  tronque: false,
  remarques: [],
  fichiers: [a, b],
  alteres: [],
  attendus: [a, b],
}

test('les dates de fusion de plusieurs PR se lisent en une requête', () => {
  expect(requeteFusions([1080, 1124])).toBe(
    'query($owner:String!,$name:String!){repository(owner:$owner,name:$name){p1080:pullRequest(number:1080){mergedAt} p1124:pullRequest(number:1124){mergedAt}}}',
  )
})

test('un train vert et relu fusionne ; une remarque ne retient que sa fiche', () => {
  expect(decider(train)).toEqual({ action: 'fusionner' })
  const remarques = [
    { thread: 't1', path: a, body: 'Cas faux.', robot: false },
    { thread: 't2', path: a, body: 'Autre cas.', robot: false },
  ]
  expect(decider({ ...train, remarques })).toEqual({ action: 'retirer', paths: [a] })
  // Même pendant la CI : la fiche repart sans attendre.
  expect(decider({ ...train, remarques, checks: {} }).action).toBe('retirer')
})

test('ne fusionne jamais sans contrôle vert, sans relecture ou avec un fil ouvert', () => {
  for (const nom of Object.keys(vert)) {
    const { [nom as keyof typeof vert]: _, ...reste } = vert
    expect(decider({ ...train, checks: reste }).action).toBe('attendre')
    expect(decider({ ...train, checks: { ...vert, [nom]: 'failure' } }).action).toBe('examiner')
  }
  // Ouvert depuis 1970 : le temps ne remplace jamais une relecture, même pour des fiches sans interface.
  expect(decider({ ...train, relectures: [] }).action).toBe('attendre')
  const ailleurs = [{ thread: 't', path: 'README.md', body: 'x', robot: false }]
  expect(decider({ ...train, remarques: ailleurs }).action).toBe('examiner')
})

test('retrouve les fiches citées par la CI, par chemin ou par identifiant', () => {
  const sortie = `[N1 ECHEC] ${a} : empreinte fausse.\n[À RELIRE] ${b} : indice\n[N2 MIGRATION] x (LEGIARTI000000000002) : retrait`
  expect([...fichesEnErreur(sortie, [a, b]).keys()]).toEqual([a, b])
  const code = 'corpus/css/livre1/article_1.catala_fr'
  expect(fichesEnErreur('[N1 DOUBLON] x redéfini dans css/livre1/article_1.catala_fr.', [code]).size).toBe(1)
  expect(decider({ ...train, fichiers: [code], attendus: [code] }).action).toBe('fusionner')
  expect(fichesEnErreur(`[À RELIRE] ${b} : indice`, [a, b]).size).toBe(0)
})

test('le commit déclare la tâche, le rôle, la famille et le modèle', () => {
  const message = messageCommit([{ taskId: 'analyst-1', family: 'deepseek', model: 'm', role: 'analyst' }])
  expect(message).toContain('BugDeLoi-Task: analyst-1')
  expect(message).toContain('BugDeLoi-Family: deepseek')
})

test('un dépôt reçu sans compte GitHub nomme son auteur dans le commit et la PR', () => {
  const depot = {
    taskId: 'translate-1',
    family: 'humain',
    model: 'humain',
    role: 'translate',
    auteur: 'marie',
  }
  const message = messageCommit([depot])
  expect(message).toContain('BugDeLoi-Origine: translate-1')
  expect(message).toContain('Co-authored-by: marie (dépôt externe) <marie@depot-externe.invalid>')
  const corps = corpsOrigines(new Map([['translate-1', { auteur: 'marie' }]]))
  expect(corps).toContain("n'est pas l'auteur")
  expect(corps).toContain('écrit par « marie »')
  expect(corpsOrigines(new Map())).toBe('')

  // Arbitrage interne : le déposant garde le crédit, sans être présenté comme l'auteur des règles.
  expect(resteAuteur('api:marie', 'marie')).toBe(true)
  expect(resteAuteur('anonymous', 'marie')).toBe(false)
  const arbitre = messageCommit([{ ...depot, remaniee: true }])
  expect(arbitre).toContain('proposition initiale de « marie »')
  expect(arbitre).toContain('Co-authored-by: marie')
  expect(corpsOrigines(new Map([['translate-1', { auteur: 'marie', remaniee: true }]]))).toContain(
    'proposé par « marie », puis corrigé ou arbitré',
  )
})

test('reprend un retrait interrompu, puis clôt les fils des fiches parties', () => {
  // La base a déjà rendu la fiche, la PR la contient encore.
  expect(decider({ ...train, attendus: [b] })).toEqual({ action: 'retirer', paths: [a] })
  const remarques = [{ thread: 't', path: a, body: 'Cas faux.', robot: false }]
  expect(decider({ ...train, fichiers: [b], attendus: [b], remarques })).toEqual({ action: 'clore' })
  const robot = remarques.map((r) => ({ ...r, robot: true }))
  expect(decider({ ...train, fichiers: [b], attendus: [b], remarques: robot }).action).toBe('attendre')
})

test('une fiche attendue mais absente de la PR empêche la fusion et repart en attente', () => {
  expect(decider({ ...train, fichiers: [b] })).toEqual({ action: 'detacher', paths: [a] })
})

test('ne décide rien sur une PR tronquée, bloquée ou qui sort de corpus/analyses', () => {
  expect(decider({ ...train, tronque: true }).action).toBe('examiner')
  expect(decider({ ...train, bloque: true }).action).toBe('examiner')
  expect(decider({ ...train, alteres: [a] }).action).toBe('examiner')
  expect(decider({ ...train, fichiers: [a, b, 'package.json'] }).action).toBe('examiner')
})

test('distingue une remarque sur la fiche d’une remarque sur la traduction', () => {
  expect(viseLaFiche('Fiche : **A2 — Date inconnue.** Cas.')).toBe(true)
  expect(viseLaFiche('**A8 — Décision future.** Cas.\n\nFiche : **A8.2 — Champ.**')).toBe(true)
  expect(viseLaFiche('**A1.** La fiche dit : 3 mois.')).toBe(false)
})

test('une fin de ligne réécrite par Git n’est pas une modification ; le reste en est une', () => {
  expect(memeContenu('Titre \r\nTexte\n', 'Titre \nTexte')).toBe(true)
  expect(memeContenu('A\rB', 'A\rB')).toBe(true)
  expect(memeContenu('A\rB', 'AB')).toBe(false)
  expect(memeContenu('aide de 100 €', 'aide de 200 €')).toBe(false)
})

test('la PR dit ce que chaque fiche a vraiment traversé', () => {
  const d = (step: string | null, reviewerModel: string | null = null, divergences: string[] = []) =>
    parcours({ step, reviewerModel, divergences })
  expect(d('approbation', 'gemini-4-neon', ['x'])).toBe(
    'validée sans changement par un critique (gemini-4-neon), 1 point(s) discuté(s)',
  )
  expect(d('critique')).toContain('non confirmée')
  expect(d('arbitrage')).toContain('Jamais critiquée')
  expect(d('seconde_lecture')).toContain('Jamais critiquée')
  expect(d('lecture')).toContain('Jamais critiquée')
  expect(d('correction')).toContain('Pas encore critiquée')
  expect(d('revision')).toContain('Jamais critiquée')
  expect(d(null)).toBe('parcours inconnu')
})

test('une retraduction demandée remplace le fichier publié, et lui seul', () => {
  const node = 'LEGIARTI000000000001'
  const publie = `#### Article 1|${node}\n\nancienne règle\n`
  const depot = { role: 'translate', node, content: publie.replace('ancienne', 'nouvelle') }
  expect(placeDuDepot(depot, null, false)).toBe('ajouter')
  expect(placeDuDepot(depot, publie, true)).toBe('remplacer')
  // Sans demande, un fichier déjà fusionné par un autre chemin gagne.
  expect(placeDuDepot(depot, publie, false)).toBe('ecarter')
  expect(placeDuDepot({ ...depot, role: 'analyst' }, publie, true)).toBe('ecarter')
  // Autre article au même chemin, ou rien à changer.
  expect(placeDuDepot(depot, publie.replace(node, 'LEGIARTI000000000002'), true)).toBe('ecarter')
  expect(placeDuDepot({ ...depot, content: publie }, publie, true)).toBe('ecarter')
  // Un fichier de plusieurs articles ne se remplace pas par un seul.
  const plusieurs = `${publie}\n#### Article 2|LEGIARTI000000000002\n`
  expect(placeDuDepot(depot, plusieurs, true)).toBe('ecarter')
})

test('une traduction reprise puis rendue est retirée même si le premier retrait a échoué', () => {
  const t = 'corpus/ct/partie8/livre1/article_l1.catala_fr'
  const page = <T>(nodes: T[]) => ({ totalCount: nodes.length, nodes })
  const pr = {
    number: 1,
    state: 'OPEN',
    headRefOid: 'x',
    mergedAt: null,
    headRefName: 'train/1',
    baseRefName: 'main',
    isCrossRepository: false,
    createdAt: '2026-12-22T00:00:00Z',
    commits: { nodes: [] },
    files: page([{ path: t, changeType: 'MODIFIED' }]),
    reviews: page([]),
    reviewThreads: page([]),
  } as Parameters<typeof lireTrain>[0]
  expect(decider(lireTrain(pr, [t]))).toMatchObject({ action: 'attendre' })
  // La base l'a rendue, GitHub la porte encore.
  expect(decider(lireTrain(pr, [], [t]))).toEqual({ action: 'retirer', paths: [t] })
  // Un fichier modifié que ce train n'a jamais porté reste à examiner.
  expect(decider(lireTrain(pr, []))).toMatchObject({ action: 'examiner' })
})

test('un retrait sort le fichier de la PR même si main a avancé dessus', () => {
  const depot = mkdtempSync(join(tmpdir(), 'bdl-retrait-'))
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: depot })
    if (!r.success) throw new Error(r.stderr.toString())
    return r.stdout.toString().trim()
  }
  const ecrire = (nom: string, texte: string) => writeFileSync(join(depot, nom), texte)
  const commit = (m: string) => {
    git('add', '.')
    git('commit', '--quiet', '-m', m)
  }
  try {
    git('init', '--quiet', '-b', 'main')
    ecrire('publie', 'v1')
    commit('départ')
    git('checkout', '--quiet', '-b', 'train')
    ecrire('publie', 'v2')
    ecrire('nouveau', 'x')
    ecrire('garde', 'x')
    commit('train')
    git('checkout', '--quiet', 'main')
    ecrire('publie', 'v3')
    commit('main avance')
    git('update-ref', 'refs/remotes/origin/main', 'main')
    git('checkout', '--quiet', 'train')
    remettreAuDepart(['publie', 'nouveau'], depot)
    git('commit', '--quiet', '-m', 'retrait')
    expect(git('diff', '--name-only', 'origin/main...HEAD')).toBe('garde')
    git('merge', '--quiet', '--no-edit', 'origin/main')
    expect(readFileSync(join(depot, 'publie'), 'utf8')).toBe('v3')
  } finally {
    rmSync(depot, { recursive: true, force: true })
  }
})

test('une reprise ne remplace que le fichier exact dont elle est partie, sans perdre de test', () => {
  const essai = (nom: string) =>
    `#[test]\ndéclaration champ d'application TestX${nom}:\n  cas champ d'application X\n\nchamp d'application TestX${nom}:\n  assertion (cas.a = vrai)\n`
  const publie = `règle v1\n\n${essai('Borne')}\n${essai('Veille')}`
  const reprise = { motif: 'm', base: empreinteFichier(publie) }
  const nouveau = publie.replace('v1', 'v2')
  expect(depassee(reprise, publie, nouveau)).toBe(false)
  // Fins de ligne réécrites par Git : même fichier.
  expect(depassee(reprise, publie.replace(/\n/g, '\r\n'), nouveau)).toBe(false)
  // Une autre PR a corrigé la règle sans toucher aux tests, et le guichet servait encore l'ancien fichier.
  expect(depassee(reprise, publie.replace('v1', 'v1 corrigée'), nouveau)).toBe(true)
  expect(depassee(reprise, publie, `règle v2\n\n${essai('Borne')}`)).toBe(true)
  expect(depassee({ motif: 'm' }, publie, nouveau)).toBe(true)
})

test('une reprise dépassée attend que le site serve la version de main', () => {
  const version = mkdtempSync(join(tmpdir(), 'bdl-site-'))
  try {
    writeFileSync(join(version, 'article'), 'version 1\r\n')
    expect(siteAJour('article', 'version 1\n', version)).toBe(true)
    expect(siteAJour('article', 'version 2\n', version)).toBe(false)
    expect(siteAJour('absent', 'version 1\n', version)).toBe(false)
  } finally {
    rmSync(version, { recursive: true, force: true })
  }
})

test('des reprises en attente ne retiennent pas les dépôts suivants', () => {
  const etats = {
    a: 'attendre',
    b: 'attendre',
    c: 'attendre',
    d: 'attendre',
    e: 'partir',
    f: 'recommencer',
    g: 'abandonner',
  } as const
  const depots = Object.keys(etats) as (keyof typeof etats)[]
  expect(composer(depots, (d) => etats[d], 4)).toEqual({
    partent: ['e'],
    attendent: ['a', 'b', 'c', 'd'],
    recommencent: ['f'],
    abandonnes: ['g'],
  })
  expect(composer(['1', '2', '3', '4', '5'], () => 'partir', 4).partent).toEqual(['1', '2', '3', '4'])
})

test('le sort d’une reprise dépend du fichier de main et de celui que le site sert', () => {
  const main = mkdtempSync(join(tmpdir(), 'bdl-main-'))
  const site = mkdtempSync(join(tmpdir(), 'bdl-site-'))
  const d = { path: 'article', content: 'règle v2' }
  const reprise = { motif: 'm', base: empreinteFichier('règle v1') }
  const sort = () => sortDuDepot(d, reprise, main, site)
  try {
    // Fichier retiré de main : la reprise ne le remet pas en ligne. Une première traduction, elle, part.
    expect(sort()).toBe('abandonner')
    expect(sortDuDepot(d, undefined, main, site)).toBe('partir')
    writeFileSync(join(main, 'article'), 'règle v1')
    expect(sort()).toBe('partir')
    writeFileSync(join(main, 'article'), 'règle corrigée ailleurs')
    writeFileSync(join(site, 'article'), 'règle v1')
    expect(sort()).toBe('attendre')
    writeFileSync(join(site, 'article'), 'règle corrigée ailleurs')
    expect(sort()).toBe('recommencer')
  } finally {
    rmSync(main, { recursive: true, force: true })
    rmSync(site, { recursive: true, force: true })
  }
})

test('un contrôle en échec est relancé une seule fois, et seulement sur la branche du train', () => {
  const e = (id: number, conclusion: string | null, run_attempt = 1, head_branch = 'train/1') => ({
    id,
    conclusion,
    run_attempt,
    head_branch,
    // Par défaut, chaque exécution est celle d'un contrôle différent.
    workflow_id: id,
  })
  expect(aRelancer([e(1, 'failure'), e(2, 'success'), e(3, null)], 'train/1')).toEqual([1])
  expect(aRelancer([e(1, 'failure', 2)], 'train/1')).toEqual([])
  expect(aRelancer([e(1, 'failure', 2), e(2, 'failure')], 'train/1')).toEqual([2])
  expect(aRelancer([e(1, 'failure', 1, 'main')], 'train/1')).toEqual([])
  expect(aRelancer([], 'train/1')).toEqual([])
  // Arrêt faute de temps : relancé. Remplacée par une exécution plus récente du même contrôle : jamais (26/12/2026).
  expect(aRelancer([e(1, 'cancelled')], 'train/1')).toEqual([1])
  expect(
    aRelancer(
      [e(1, 'failure'), e(2, 'success')].map((x) => ({ ...x, workflow_id: 7 })),
      'train/1',
    ),
  ).toEqual([])
  expect(
    aRelancer(
      [e(1, 'cancelled'), e(2, null)].map((x) => ({ ...x, workflow_id: 7 })),
      'train/1',
    ),
  ).toEqual([])
})

test('l’intégrateur ne reprend seul qu’un contrôle échoué, sur un train de fiches lu en entier', () => {
  const rouge: Train = { ...train, checks: { ...train.checks, verify: 'failure' } }
  expect(reprisePermise(rouge)).toBe(true)
  // Cas de la relecture openai du 26/12/2026.
  expect(reprisePermise({ ...rouge, tronque: true })).toBe(false)
  expect(reprisePermise({ ...rouge, fichiers: [...rouge.fichiers, 'package.json'] })).toBe(false)
  expect(reprisePermise({ ...rouge, alteres: [rouge.fichiers[0] as string] })).toBe(false)
  expect(reprisePermise({ ...rouge, bloque: true })).toBe(false)
  expect(reprisePermise({ ...rouge, fichiers: [], attendus: [] })).toBe(false)
  expect(reprisePermise(train)).toBe(false)
})

test('une branche en retard se met à jour une seule fois', () => {
  expect(aMettreAJour('a1', 3)).toBe(true)
  expect(aMettreAJour('a1', 0)).toBe(false)
  expect(aMettreAJour('a1 b2', 3)).toBe(false)
})

test('seule l’exécution la plus récente d’un contrôle compte', () => {
  const page = <T>(nodes: T[]) => ({ totalCount: nodes.length, nodes })
  const run = (name: string, conclusion: string | null, databaseId: number) => ({
    __typename: 'CheckRun',
    name,
    status: conclusion ? 'COMPLETED' : 'IN_PROGRESS',
    conclusion,
    checkSuite: { workflowRun: { databaseId } },
  })
  const lire = (nodes: ReturnType<typeof run>[]) =>
    lireTrain(
      {
        number: 1,
        state: 'OPEN',
        headRefOid: 'x',
        mergedAt: null,
        headRefName: 'train/1',
        baseRefName: 'main',
        isCrossRepository: false,
        createdAt: '2026-12-26T00:00:00Z',
        commits: { nodes: [{ commit: { statusCheckRollup: { contexts: page(nodes) } } }] },
        files: page([]),
        reviews: page([]),
        reviewThreads: page([]),
      } as Parameters<typeof lireTrain>[0],
      [],
    ).checks
  // L'ordre de GitHub ne compte pas, et une vieille réussite ne couvre pas un échec récent.
  expect(lire([run('verify', 'FAILURE', 1), run('verify', 'SUCCESS', 2)])).toEqual({ verify: 'success' })
  expect(lire([run('verify', 'SUCCESS', 2), run('verify', 'FAILURE', 1)])).toEqual({ verify: 'success' })
  expect(lire([run('verify', 'SUCCESS', 1), run('verify', 'FAILURE', 2)])).toEqual({ verify: 'failure' })
  expect(lire([run('verify', 'SUCCESS', 1), run('verify', null, 2)])).toEqual({ verify: 'pending' })
  expect(lire([run('verify', 'SUCCESS', 2), run('verify', 'FAILURE', 2)])).toEqual({ verify: 'failure' })
})

test('un train relu pendant le passage n’est pas fermé', () => {
  type Pr = Parameters<typeof lireTrain>[0]
  const page = <T>(nodes: T[]) => ({ totalCount: nodes.length, nodes })
  const ouvert = '2026-12-22T00:00:00Z'
  const checks = Object.keys(vert).map((name) => ({
    __typename: 'CheckRun',
    name,
    status: 'COMPLETED',
    conclusion: 'SUCCESS',
  }))
  const pr = {
    number: 1,
    state: 'OPEN',
    headRefOid: 'x',
    headRefName: 'train/1',
    createdAt: ouvert,
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: page(checks) } } }] },
    files: page([a, b].map((path) => ({ path, changeType: 'ADDED' }))),
    reviews: page([]),
    reviewThreads: page([]),
  } as unknown as Pr
  const avant = { ...train, relectures: [] }
  const reste = (change: object, t: Train = avant) => toujoursOublie(t, { ...pr, ...change } as Pr)
  expect(reste({})).toBe(true)
  // Arrivées après l'état lu au début du passage : une approbation, même courte, ou une remarque.
  const revue = { authorAssociation: 'OWNER', state: 'APPROVED', body: 'ok', commit: { oid: 'abcdef0123' } }
  expect(reste({ reviews: page([revue]) })).toBe(false)
  // Seule une relecture annoncée comme faite autorise la fusion, quelle que soit la longueur du commentaire.
  const relu = (body: string) =>
    lireTrain(
      {
        ...pr,
        headRefOid: SHA,
        reviews: page([
          {
            ...revue,
            state: 'COMMENTED',
            commit: { oid: SHA },
            submittedAt: '2026-12-26T20:01:00Z',
            body: `${body}\n\n${pied({ commit: SHA })}`,
            comments: { totalCount: 0 },
          },
        ]),
      } as Pr,
      [a, b],
      [],
      [],
      cles,
    ).relectures
  expect(relu('Je ne peux pas faire la relecture de cette PR cette semaine.')).toEqual([])
  expect(relu('Relecture impossible : quota atteint, je reviendrai plus tard.')).toEqual([])
  expect(relu('Relecture terminée au SHA abcdef0123 : aucun défaut retenu.')).toEqual([SHA])
  expect(relu('Revue statique des deux fiches au SHA `abcdef0`.')).toEqual([SHA])
  expect(relu('Relecture terminée au SHA 9999999 : aucun défaut.')).toEqual([])
  expect(relu('Relecture terminée au SHA abcdef0999 : aucun défaut.')).toEqual([])
  expect(relu('Relecture du commit abcdef0123 reportée à demain. Je n’ai examiné aucun changement.')).toEqual(
    [],
  )
  // Le train porte deux fiches : une relecture en cours, partielle ou sans nombre ne le couvre pas.
  expect(relu('Relecture statique des fiches au SHA abcdef0123 en cours. Je poursuis.')).toEqual([])
  expect(relu('Relecture statique des deux fiches au SHA abcdef0123 en cours.')).toEqual([])
  for (const partielle of [
    'Relecture statique des deux fiches (SHA abcdef0123) en cours. Première fiche relue, je poursuis sur la seconde.',
    'Relecture statique des deux fiches au SHA abcdef0123, en cours.',
    'Relecture statique des deux fiches au SHA abcdef0123. Première relue, je passe à la seconde.',
    'Relecture statique des deux alinéas de la première fiche au SHA abcdef0123. Je passe à la seconde fiche.',
    'Relecture statique des deux premières fiches au SHA abcdef0123.',
  ])
    expect(relu(partielle)).toEqual([])
  expect(
    relu('Relecture statique des deux fiches N1 au SHA abcdef0123, textes LEGI compris. CI en cours.'),
  ).toEqual([SHA])
  expect(relu('Relecture statique de la première fiche au SHA abcdef0123. La seconde suivra.')).toEqual([])
  const seule = { body: 'Relecture statique de la fiche au SHA abcdef0123.', commit: { oid: 'abcdef0123' } }
  expect(fichiersRelus(seule)).toBe(1)
  expect(relu(seule.body)).toEqual([])
  expect(relu('Relecture statique des quatre fiches v2 au SHA `abcdef0123`, comparées à LEGI.')).toEqual([
    SHA,
  ])
  expect(relu('Relecture terminée au SHA abcdef0123. Aucun défaut sur le report des déficits.')).toEqual([
    SHA,
  ])
  expect(relu('Relecture statique impossible, commit abcdef0123 inaccessible.')).toEqual([])
  expect(relu('Relecture statique des fiches au SHA abcdef0123 : je n’ai pas pu les lire.')).toEqual([])
  const fil = { id: 't', path: a, isResolved: false, comments: { nodes: [{ body: 'Cas faux.' }] } }
  expect(reste({ reviewThreads: page([fil]) })).toBe(false)
  expect(reste({ headRefOid: 'autre' })).toBe(false)
  expect(reste({ state: 'MERGED' })).toBe(false)
  expect(reste({ commits: { nodes: [] } })).toBe(false)
  expect(reste({}, { ...avant, alteres: [a] })).toBe(false)
  expect(toujoursOublie(avant, undefined)).toBe(false)
})

test('un train oublié par la relecture repart, sauf si la relecture est en panne', () => {
  const minute = 60_000
  const t = (number: number, ouvert: number, relu: boolean): Train => ({
    ...train,
    number,
    createdAt: ouvert * minute,
    relectures: relu ? ['x'] : [],
  })
  const numeros = (trains: Train[], now: number) => oublies(trains, now * minute).map((x) => x.number)
  expect(numeros([t(1, 0, false), t(2, 5, true)], 20)).toEqual([1])
  // Trop tôt, déjà relu, ou aucune PR plus récente relue.
  expect(numeros([t(1, 0, false), t(2, 5, true)], 19)).toEqual([])
  expect(numeros([t(1, 0, true), t(2, 5, true)], 60)).toEqual([])
  expect(numeros([t(1, 5, false), t(2, 0, true)], 60)).toEqual([])
  expect(numeros([t(1, 0, false), t(2, 5, false)], 60)).toEqual([])
})

test('une réception est exclusivement un dépôt externe compilé qui attend les tests aveugles', () => {
  const d = { role: 'translate', step: 'traduction', status: 'lecture', handle: 'api:marie' } as const
  expect(brancheReception(42)).toBe('reception/42')
  expect(receptionEnAttente(d)).toBe(true)
  expect(receptionEnAttente({ ...d, status: 'retenue' })).toBe(false)
  expect(receptionEnAttente({ ...d, status: 'ecartee' })).toBe(false)
  expect(receptionEnAttente({ ...d, handle: 'agent' })).toBe(false)
  expect(receptionEnAttente({ ...d, step: 'tests' })).toBe(false)
})

test('#1652 : seul le verdict authentifié et complet de la famille attendue autorise la fusion', () => {
  const page = <T>(nodes: T[]) => ({ totalCount: nodes.length, nodes })
  type Revue = {
    body: string
    n?: number
    commit?: string | null
    authorAssociation?: string
    lastEditedAt?: string
    submittedAt?: string | null
  }
  const pr = (...revues: Revue[]) =>
    ({
      number: 1,
      state: 'OPEN',
      headRefOid: SHA,
      headRefName: 'train/1',
      createdAt: '2026-12-26T18:00:00Z',
      commits: {
        nodes: [
          {
            commit: {
              statusCheckRollup: {
                contexts: page(
                  Object.keys(vert).map((name) => ({
                    __typename: 'CheckRun',
                    name,
                    status: 'COMPLETED',
                    conclusion: 'SUCCESS',
                  })),
                ),
              },
            },
          },
        ],
      },
      files: page([{ path: a, changeType: 'ADDED' }]),
      reviews: page(
        revues.map(
          ({
            body,
            n = 0,
            commit = SHA,
            authorAssociation = 'OWNER',
            lastEditedAt,
            submittedAt = '2026-12-26T21:00:00Z',
          }) => ({
            body,
            lastEditedAt,
            submittedAt,
            state: 'COMMENTED',
            authorAssociation,
            author: { login: 'theonaciri' },
            commit: commit === null ? null : { oid: commit },
            comments: { totalCount: n },
          }),
        ),
      ),
      reviewThreads: page([]),
    }) as unknown as Parameters<typeof lireTrain>[0]
  const action = (auteurs: string[], ...revues: Revue[]) =>
    decider(lireTrain(pr(...revues), [a], [], auteurs, cles)).action
  const debut = `Relecture terminée au SHA ${SHA} : un fichier lu.`
  const avis = (v: Partial<Verdict> = {}, cle = openai) => `${debut}\n\n${pied(v, cle)}`

  expect(action(['meta'], { body: avis() })).toBe('fusionner')
  expect(action(['openai'], { body: avis({ famille: 'anthropic' }, anthropic) })).toBe('fusionner')
  const refuses: Revue[][] = [
    [{ body: `${debut} Aucun défaut démontrable retenu.` }],
    // Relevé par Dot : une ligne auto-déclarée sur le compte partagé, écrite par une autre famille.
    [{ body: `${debut}\n\nDéfauts : 0\nBugDeLoi-Local-Review: openai\n\nRelecture écrite par Anthropic.` }],
    [{ body: avis({}, anthropic) }],
    [{ body: avis({ famille: 'anthropic' }, anthropic) }],
    [{ body: avis({ pr: 2 }) }],
    [{ body: avis({ depot: 'autre/depot' }) }],
    [{ body: avis(), commit: 'b'.repeat(40) }],
    [{ body: avis(), authorAssociation: 'NONE' }],
    [{ body: avis({ avis: 'defavorable' }) }],
    // Remarques annoncées mais refusées par GitHub, ou publiées sans être annoncées.
    [{ body: avis({ defauts: 2 }) }],
    [{ body: avis(), n: 1 }],
    // Relevé par Dot : la signature n'est qu'un exemple cité, ou un verdict mal formé suit le premier.
    [{ body: `${debut}\n\nExemple attendu :\n\`\`\`\n${pied()}\n\`\`\`` }],
    [{ body: avis() }, { body: `${debut}\n\n${pied()}\n${pied()}` }],
    [{ body: avis() }, { body: `${debut}\n\nBugDeLoi-Local-Review: openai\nBugDeLoi-Local-Review: openai` }],
    [{ body: avis() }, { body: avis({ avis: 'defavorable', date: '2026-12-26T21:00:00Z' }) }],
  ]
  for (const revues of refuses) expect(action(['meta'], ...revues)).toBe('attendre')
  // Relevé par Dot : un avis qui compte un défaut fusionnait dès que le fil était clos, fichier inchangé.
  expect(action(['meta'], { body: avis({ defauts: 1 }), n: 1 })).toBe('attendre')
  // Relevé par Dot : une révocation signée, puis réécrite par le compte partagé, laissait revivre l'avis favorable.
  const reecrite = { body: 'Relecture à compléter.', lastEditedAt: '2026-12-26T21:30:00Z' }
  expect(action(['meta'], { body: avis() }, reecrite)).toBe('attendre')
  expect(action(['meta'], { body: avis(), lastEditedAt: '2026-12-26T21:30:00Z' })).toBe('attendre')
  // Relevé par Dot : un favorable signé avant la modification, mais publié après, la levait.
  expect(action(['meta'], reecrite, { body: avis() })).toBe('attendre')
  const contre = { body: 'Relecture à compléter.', lastEditedAt: '2026-12-26T21:30:00Z' }
  expect(action(['meta'], { body: avis() }, contre, { body: avis({ date: '2026-12-26T20:30:00Z' }) })).toBe(
    'attendre',
  )
  const apres = { body: avis({ date: '2026-12-26T21:33:00Z' }), submittedAt: '2026-12-26T21:33:10Z' }
  expect(action(['meta'], { body: avis() }, contre, apres)).toBe('fusionner')
  expect(action(['meta'], { body: avis(), submittedAt: null })).toBe('attendre')
  // Relevé par Dot : un refus signé, mais ancré sur un autre commit ou sur aucun, était ignoré.
  const refus = {
    body: avis({ avis: 'defavorable', date: '2026-12-26T21:00:00Z' }),
    submittedAt: '2026-12-26T21:01:00Z',
  }
  for (const ou of [{}, { commit: 'b'.repeat(40) }, { commit: null }])
    expect(action(['meta'], { body: avis() }, { ...refus, ...ou })).toBe('attendre')
  // Un avis favorable mal ancré ne permet pas non plus de s'appuyer sur un plus ancien.
  expect(
    action(['meta'], { body: avis() }, { body: avis({ date: '2026-12-26T20:30:00Z' }), commit: null }),
  ).toBe('attendre')
  // Modifié ensuite, il bloque encore, quel que soit son ancrage.
  for (const commit of [SHA, 'b'.repeat(40), null])
    expect(
      action(['meta'], { body: avis() }, { body: avis(), commit, lastEditedAt: '2026-12-26T21:30:00Z' }),
    ).toBe('attendre')
  // Un compte étranger au dépôt n'autorise ni ne bloque rien, même avec un pied authentique : il pourrait l'effacer ensuite.
  expect(action(['meta'], { body: avis() }, { ...refus, authorAssociation: 'NONE' })).toBe('fusionner')
  expect(
    action(['meta'], { body: avis() }, { body: 'BugDeLoi-Local-Review: openai', authorAssociation: 'NONE' }),
  ).toBe('fusionner')
  // Sans clé enregistrée, personne n'autorise rien.
  expect(lireTrain(pr({ body: avis() }), [a], [], ['meta'], {}).relectures).toEqual([])
})

test('une famille ne juge jamais un train qu’elle a écrit, et chaque train a un relecteur', () => {
  expect(relecteurAttendu(['meta', 'google'])).toBe('openai')
  expect(relecteurAttendu(['openai'])).toBe('anthropic')
  expect(relecteurAttendu(['openai', 'anthropic'])).toBeNull()
  const lots = lotsParRelecteur(
    ['anthropic', 'openai', 'meta', 'openai'].map((family, id) => ({ family, id })),
  )
  expect(lots.map((l) => l.map((d) => d.id))).toEqual([
    [0, 2],
    [1, 3],
  ])
  for (const l of lots) expect(relecteurAttendu(l.map((d) => d.family))).not.toBeNull()
})
