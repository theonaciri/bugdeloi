import {
  apply,
  autoMergeable,
  evaluate,
  hidesHistory,
  isGuardReview,
  type Judged,
  mergeAction,
  needsReview,
  type PullState,
  pages,
  strictest,
} from './review-gate.ts'

const head = 'a'.repeat(40)
const approved = {
  author: 'coderabbitai',
  bot: true,
  state: 'APPROVED',
  commit: head,
  submittedAt: '2026-11-30T10:00:00Z',
}
const pull = (over: Partial<PullState> = {}): PullState => ({
  id: 'PR_1',
  number: 1,
  isDraft: false,
  head,
  headDate: '2026-11-30T09:00:00Z',
  base: 'main',
  corpusPassed: true,
  autoMergeBy: null,
  files: [{ path: 'corpus/cgi/article_1.catala_fr', status: 'added' }],
  changedFiles: 1,
  reviews: [approved],
  threads: [],
  comments: [],
  deletedComments: [],
  guardApprovals: [],
  check: { status: 'completed', title: 'Finished' },
  truncated: false,
  ...over,
})
const comment = (author: string, ...bodies: string[]) => ({
  author,
  bodies,
  createdAt: '2026-11-30T09:30:00Z',
})

describe('statut exigé pour fusionner', () => {
  test('admet une PR que CodeRabbit approuve sur le commit courant', () => {
    expect(evaluate(pull()).state).toBe('success')
  })

  test.each([
    ['aucune revue', { reviews: [] }],
    ['approbation d’un commit antérieur', { reviews: [{ ...approved, commit: 'b'.repeat(40) }] }],
    ['approbation d’un compte humain de même nom', { reviews: [{ ...approved, bot: false }] }],
    ['approbation d’un autre robot', { reviews: [{ ...approved, author: 'github-actions' }] }],
    [
      'changements demandés ensuite',
      {
        reviews: [approved, { ...approved, state: 'CHANGES_REQUESTED', submittedAt: '2026-11-30T11:00:00Z' }],
      },
    ],
    ['approbation retirée', { reviews: [{ ...approved, state: 'DISMISSED' }] }],
    ['brouillon', { isDraft: true }],
  ])('attend : %s', (_, over) => {
    expect(evaluate(pull(over)).state).toBe('pending')
  })

  test.each([
    ['commande approve', { comments: [comment('intrus', '@coderabbitai approve')] }],
    ['commande resolve', { comments: [comment('auteur', 'Merci.\n@CodeRabbit resolve')] }],
    ['commande effacée par édition', { comments: [comment('auteur', 'bonjour', '@coderabbitai approve')] }],
    ['commentaire supprimé', { deletedComments: [{ author: 'auteur' }] }],
    [
      'remarque close par l’auteur',
      { threads: [{ openedBy: 'coderabbitai', resolved: true, resolvedBy: 'auteur' }] },
    ],
    ['liste incomplète', { truncated: true }],
    ['fichiers manquants', { changedFiles: 2 }],
  ])('refuse : %s', (_, over) => {
    expect(evaluate(pull(over)).state).toBe('failure')
  })

  test('n’est pas trompé par une remarque close par CodeRabbit ni par la demande de revue', () => {
    const state = pull({
      threads: [{ openedBy: 'coderabbitai', resolved: true, resolvedBy: 'coderabbitai[bot]' }],
      comments: [
        comment('auteur', '@coderabbitai review'),
        comment('auteur', 'Ne pas lancer « @coderabbitai approve ».'),
        comment('coderabbitai', '@coderabbitai approve'),
      ],
    })
    expect(evaluate(state).state).toBe('success')
  })

  const validation = { admin: true, commit: head, edited: false }

  test('exige la validation d’un administrateur sur ce commit quand les règles de relecture changent', () => {
    for (const path of ['.coderabbit.yaml', '.github/workflows/x.yml', 'scripts/review-gate.ts']) {
      const files = [{ path, status: 'modified' }]
      expect(evaluate(pull({ files })).state).toBe('pending')
      for (const refused of [
        { ...validation, admin: false },
        { ...validation, commit: 'b'.repeat(40) },
        { ...validation, edited: true },
      ])
        expect(evaluate(pull({ files, guardApprovals: [refused] })).state).toBe('pending')
      expect(evaluate(pull({ files, guardApprovals: [validation] })).state).toBe('success')
      // La validation ne remplace jamais l'approbation.
      expect(evaluate(pull({ files, guardApprovals: [validation], reviews: [] })).state).toBe('pending')
    }
  })

  test('protège un garde-fou renommé, quel que soit le sens', () => {
    for (const file of [
      { path: 'disabled/verify.yml', previousPath: '.github/workflows/verify.yml', status: 'renamed' },
      { path: '.github/workflows/new.yml', previousPath: 'docs/new.yml', status: 'renamed' },
    ])
      expect(evaluate(pull({ files: [file] })).state).toBe('pending')
  })
})

describe('revue à redemander', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')
  const unreviewed = { reviews: [], check: { status: 'completed', title: 'Review rate limited' } }

  test('après une limite atteinte, une pause ou sans contrôle', () => {
    expect(needsReview(pull(unreviewed), now)).toBe(true)
    expect(
      needsReview(pull({ reviews: [], check: { status: 'completed', title: 'Review paused' } }), now),
    ).toBe(true)
    expect(needsReview(pull({ reviews: [], check: null }), now)).toBe(true)
  })

  test('pas quand le commit est relu, en cours de relecture, récent ou en brouillon', () => {
    expect(needsReview(pull(), now)).toBe(false)
    expect(needsReview(pull({ reviews: [], check: { status: 'in_progress', title: '' } }), now)).toBe(false)
    expect(needsReview(pull({ ...unreviewed, headDate: '2026-11-30T11:55:00Z' }), now)).toBe(false)
    expect(needsReview(pull({ ...unreviewed, isDraft: true }), now)).toBe(false)
  })

  test('pas quand des remarques attendent l’auteur ou qu’une demande est récente', () => {
    const open = [{ openedBy: 'coderabbitai', resolved: false, resolvedBy: null }]
    expect(needsReview(pull({ reviews: [], threads: open }), now)).toBe(false)
    expect(needsReview(pull({ reviews: [] }), now)).toBe(true)
    const asked = (createdAt: string) => ({
      author: 'mainteneur',
      bodies: ['@coderabbitai review'],
      createdAt,
    })
    expect(needsReview(pull({ ...unreviewed, comments: [asked('2026-11-30T11:50:00Z')] }), now)).toBe(false)
    expect(needsReview(pull({ ...unreviewed, comments: [asked('2026-11-30T11:30:00Z')] }), now)).toBe(true)
    // Un robot n'est pas entendu : sa demande ne retarde rien.
    const byBot = { ...asked('2026-11-30T11:50:00Z'), author: 'github-actions' }
    expect(needsReview(pull({ ...unreviewed, comments: [byBot] }), now)).toBe(true)
  })
})

test('ne fusionne sans humain que des fichiers nouveaux du corpus', () => {
  expect(autoMergeable(pull())).toBe(true)
  for (const file of [
    { path: 'corpus/cgi/article_1.catala_fr', status: 'modified' },
    { path: 'scripts/x.ts', status: 'added' },
    { path: 'corpus/oracles/x.yaml', status: 'added' },
  ])
    expect(autoMergeable(pull({ files: [file] }))).toBe(false)
  expect(autoMergeable(pull({ files: [], changedFiles: 0 }))).toBe(false)
})

test('retient le verdict le plus sévère quand des PR partagent un commit', () => {
  const ok = { state: 'success' as const, reason: 'a' }
  const waiting = { state: 'pending' as const, reason: 'b' }
  const refused = { state: 'failure' as const, reason: 'c' }
  expect(strictest([ok, waiting])).toEqual(waiting)
  expect(strictest([refused, ok])).toEqual(refused)
  expect(strictest([ok])).toEqual(ok)
})

test('lit toutes les pages d’une liste', async () => {
  const asked: string[] = []
  const read = async (url: string) => {
    asked.push(url)
    const hasNextPage = asked.length === 1
    return { nodes: Array.from({ length: hasNextPage ? 100 : 1 }, (_, i) => i), hasNextPage }
  }
  expect((await pages('/pulls?state=open', read)).nodes).toHaveLength(101)
  expect(asked).toEqual(['/pulls?state=open&per_page=100&page=1', '/pulls?state=open&per_page=100&page=2'])
})

test('distingue la trentième page complète d’une liste tronquée', async () => {
  for (const extraPage of [false, true]) {
    let read = 0
    const result = await pages('/pulls', async () => ({
      nodes: Array.from({ length: 100 }, (_, i) => i),
      hasNextPage: ++read < 30 || extraPage,
    }))
    expect(result.nodes).toHaveLength(3_000)
    expect(result.truncated).toBe(extraPage)
  }
})

describe('fusion sans humain', () => {
  const ok = { state: 'success' as const, reason: '' }
  const waiting = { state: 'pending' as const, reason: '' }
  const action = (over: Partial<PullState> = {}, verdict: typeof ok | typeof waiting = ok) => {
    const state = pull(over)
    return mergeAction({ autoMergeBy: state.autoMergeBy, pull: state }, verdict)
  }

  test('n’est armée que pour la branche protégée, avec le corpus contrôlé et un verdict réussi', () => {
    expect(action()).toBe('arm')
    expect(action({ base: 'autre' })).toBe('none')
    expect(action({ corpusPassed: false })).toBe('none')
    expect(action({}, waiting)).toBe('none')
  })

  test('est retirée quand le robot l’a armée et qu’une condition manque', () => {
    const armed = { autoMergeBy: 'github-actions' }
    expect(action(armed)).toBe('none')
    expect(action(armed, waiting)).toBe('disarm')
    expect(action({ ...armed, base: 'autre' })).toBe('disarm')
    expect(action({ ...armed, corpusPassed: false })).toBe('disarm')
    expect(mergeAction({ autoMergeBy: 'github-actions[bot]', pull: null }, ok)).toBe('disarm')
    // Une fusion armée par une personne lui appartient.
    expect(action({ autoMergeBy: 'mainteneur' }, waiting)).toBe('none')
  })

  const judged = (over: Partial<Judged> = {}): Judged => ({
    id: 'PR_1',
    head,
    autoMergeBy: null,
    pull: pull(),
    verdict: ok,
    ...over,
  })
  /** « failing » : débuts des effets qui échouent, par exemple « publish » ou « disarm PR_2 ». */
  const run = async (entries: Judged[], failing: string[] = [], listTruncated = false) => {
    const done: string[] = []
    const effect = async (name: 'disarm' | 'disarm-if-owned' | 'publish' | 'arm', detail: string) => {
      const line = `${name} ${detail}`
      if (failing.some((f) => line.startsWith(f))) throw new Error(line)
      done.push(line)
    }
    await apply(
      entries,
      {
        disarm: (id) => effect('disarm', id),
        disarmIfStillRobotOwned: (id) => effect('disarm-if-owned', id),
        publish: (sha, verdict) =>
          effect('publish', sha === head ? verdict.state : `${verdict.state} ${sha}`),
        arm: (state) => effect('arm', state.id),
        report: () => done.push('erreur'),
      },
      listTruncated,
    )
    return done
  }
  const unreadable = judged({
    id: 'PR_2',
    autoMergeBy: 'github-actions',
    pull: null,
    verdict: { state: 'failure', reason: '' },
  })

  test('publie puis arme une PR admise', async () => {
    expect(await run([judged()])).toEqual(['publish success', 'arm PR_1'])
  })

  test('publie les statuts bloquants dans l’ordre de lecture et conserve les fusions du mainteneur', async () => {
    const armed = judged({ id: 'PR_2', autoMergeBy: 'github-actions' })
    const denied = { ...unreadable, id: 'PR_3', head: 'another' }
    const manual = judged({ id: 'PR_4', autoMergeBy: 'mainteneur' })
    const pending = judged({ id: 'PR_5', head: 'pending', verdict: waiting })
    const done = await run([pending, judged(), armed, manual, denied], [], true)
    expect(done.filter((effect) => effect.startsWith('publish'))).toEqual([
      'publish failure pending',
      'publish failure',
      'publish failure another',
    ])
    expect(done.filter((effect) => effect.startsWith('disarm'))).toEqual([
      'disarm PR_3',
      'disarm-if-owned PR_2',
    ])
  })

  test('retire aussi une fusion admissible si la liste est tronquée et que la publication échoue', async () => {
    const armed = judged({ id: 'PR_2', autoMergeBy: 'github-actions' })
    expect((await run([armed], ['publish'], true)).sort()).toEqual(['disarm-if-owned PR_2', 'erreur'])
  })

  test('traite les retraits usuels dans l’ordre de lecture avant ceux dus à la troncature', async () => {
    const armed = judged({ id: 'PR_1', autoMergeBy: 'github-actions' })
    const pending = judged({
      id: 'PR_2',
      head: 'pending',
      autoMergeBy: 'github-actions',
      verdict: waiting,
    })
    const denied = { ...unreadable, id: 'PR_3', head: 'another' }
    const done = await run([armed, pending, denied], [], true)
    expect(done.filter((effect) => effect.startsWith('disarm'))).toEqual([
      'disarm PR_2',
      'disarm PR_3',
      'disarm-if-owned PR_1',
    ])
  })

  test('retente un statut en échec sur les PR du même commit jusqu’à la première publication réussie', async () => {
    const attempts: [string, string][] = []
    const errors: unknown[] = []
    const transient = new Error('publication indisponible')
    let sharedAttempts = 0
    await apply(
      [
        judged({ verdict: unreadable.verdict }),
        judged({ id: 'PR_2', head: 'another', verdict: unreadable.verdict }),
        judged({ id: 'PR_3' }),
        judged({ id: 'PR_4' }),
        judged({ id: 'PR_5' }),
        judged({ id: 'PR_6', head: 'later' }),
      ],
      {
        publish: async (sha, verdict) => {
          attempts.push([sha, verdict.state])
          if (sha === head && ++sharedAttempts <= 2) throw transient
        },
        disarm: async () => {},
        disarmIfStillRobotOwned: async () => {},
        arm: async () => {
          throw new Error('fusion armée malgré une liste tronquée')
        },
        report: (error) => errors.push(error),
      },
      true,
    )
    expect(attempts).toEqual([
      [head, 'failure'],
      ['another', 'failure'],
      [head, 'failure'],
      [head, 'failure'],
      ['later', 'failure'],
    ])
    expect(errors).toEqual([transient, transient])
  })

  test('poursuit les retraits pendant la publication du premier statut bloquant', async () => {
    const first = { ...unreadable, id: 'PR_3', head: 'another' }
    const unblock = Promise.withResolvers<void>()
    const disarmed: string[] = []
    const work = apply(
      [first, unreadable],
      {
        publish: (sha) => (sha === first.head ? unblock.promise : Promise.resolve()),
        disarm: async (id) => {
          disarmed.push(id)
        },
        disarmIfStillRobotOwned: async (id) => {
          throw new Error(`vérification superflue pour ${id}`)
        },
        arm: async () => {
          throw new Error('fusion armée malgré une liste tronquée')
        },
        report: (error) => {
          throw error
        },
      },
      true,
    )
    await Bun.sleep(0)
    const disarmedDuringPublish = [...disarmed]
    unblock.resolve()
    await work
    expect(disarmedDuringPublish).toEqual(['PR_3', 'PR_2'])
  })

  test('retire la fusion d’une PR illisible, même si la publication échoue', async () => {
    expect(await run([unreadable])).toEqual(['disarm PR_2', 'publish failure'])
    expect(await run([unreadable], ['publish'])).toEqual(['disarm PR_2', 'erreur'])
  })

  test('met le commit en échec quand un retrait échoue, y compris pour une autre PR du même commit', async () => {
    // Verdict réussi, mais le robot a armé vers une autre branche : seul l'échec du retrait change le statut.
    const elsewhere = pull({ id: 'PR_2', base: 'autre', autoMergeBy: 'github-actions' })
    const stuck = judged({ id: 'PR_2', autoMergeBy: 'github-actions', pull: elsewhere })
    expect(await run([judged(), stuck], ['disarm'])).toEqual(['erreur', 'publish failure', 'publish failure'])
  })

  test('retire aussi les autres fusions du robot quand leur commit passe en échec', async () => {
    const kept = judged({ autoMergeBy: 'github-actions', pull: pull({ autoMergeBy: 'github-actions' }) })
    const elsewhere = pull({ id: 'PR_2', base: 'autre', autoMergeBy: 'github-actions' })
    const stuck = judged({ id: 'PR_2', autoMergeBy: 'github-actions', pull: elsewhere })
    // Si le retrait réussit, la première PR, admise, garde sa fusion.
    expect(await run([kept, stuck])).toEqual(['disarm PR_2', 'publish success', 'publish success'])
    expect(await run([kept, stuck], ['disarm PR_2'])).toEqual([
      'erreur',
      'disarm PR_1',
      'publish failure',
      'publish failure',
    ])
  })

  test('n’arme rien sans statut publié', async () => {
    expect(await run([judged()], ['publish'])).toEqual(['erreur'])
  })
})

test('ne retient comme validation des garde-fous qu’un « Comment » en cours d’une personne', () => {
  const review = {
    author: { login: 'a', __typename: 'User' },
    state: 'COMMENTED',
    body: 'garde-fous approuvés',
  }
  expect(isGuardReview(review)).toBe(true)
  expect(isGuardReview({ ...review, state: 'DISMISSED' })).toBe(false)
  expect(isGuardReview({ ...review, author: { login: 'a', __typename: 'Bot' } })).toBe(false)
  expect(isGuardReview({ ...review, body: 'les garde-fous approuvés ?' })).toBe(false)
})

test('tient pour illisible un texte dont une version est effacée, expurgée ou non lue', () => {
  const text = (nodes: { diff: string | null; deletedAt: string | null }[], hasNextPage = false) => ({
    author: { login: 'auteur' },
    userContentEdits: { pageInfo: { hasNextPage }, nodes },
  })
  expect(hidesHistory(text([{ diff: 'a', deletedAt: null }]))).toBe(false)
  expect(hidesHistory(text([{ diff: null, deletedAt: null }]))).toBe(true)
  expect(hidesHistory(text([{ diff: 'a', deletedAt: '2026-11-30T10:00:00Z' }]))).toBe(true)
  expect(hidesHistory(text([], true))).toBe(true)
  expect(
    hidesHistory({ ...text([{ diff: null, deletedAt: null }]), author: { login: 'coderabbitai' } }),
  ).toBe(false)
})
