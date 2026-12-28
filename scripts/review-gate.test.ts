import {
  apply as applyWith,
  autoMergeable,
  collect,
  corpusOnly,
  evaluate as evaluateWith,
  eventTargets,
  expectedCount,
  FIRST_THREADS,
  FULL_SCHEDULE,
  generatedCertificates,
  HOLD_REASON,
  hidesHistory,
  holdSuccesses,
  JUDGED_CHECK,
  type Judged,
  LIGHT_SCHEDULE,
  LOCAL_REVIEW_CONTEXT,
  lightTargets,
  localStatusReview,
  mergeAction as mergeActionWith,
  needsReview as needsReviewWith,
  POLICY,
  type Policy,
  PREVIOUS_POLICY,
  type PullState,
  pages,
  requiresCodeRabbit,
  SANS_RISQUE,
  SELF_CORRECTION_FAMILIES,
  strictest,
  treeChanges,
  UNREADABLE_REASON,
  VERIFICATION_PATHS,
  type Verdict,
} from './review-gate.ts'

// Les tests ci-dessous gardent les règles d'avant le 14/12/2026, pour pouvoir les réactiver ; les règles en
// vigueur ont leurs propres tests, en fin de fichier.
const evaluate = (pull: PullState, policy: Policy = PREVIOUS_POLICY) => evaluateWith(pull, policy)
const needsReview = (pull: PullState, now: number, policy: Policy = PREVIOUS_POLICY) =>
  needsReviewWith(pull, now, policy)
const mergeAction = (
  entry: Parameters<typeof mergeActionWith>[0],
  verdict: Verdict,
  policy: Policy = PREVIOUS_POLICY,
) => mergeActionWith(entry, verdict, policy)
const apply = (judged: Judged[], effects: Parameters<typeof applyWith>[1], listTruncated = false) =>
  applyWith(judged, effects, listTruncated, PREVIOUS_POLICY)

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
  check: { status: 'completed', title: 'Finished' },
  truncated: false,
  ...over,
})
test('une réception publique ne peut être fusionnée même si le brouillon est marqué prêt', () => {
  for (const isDraft of [true, false]) {
    const verdict = evaluateWith(pull({ branch: 'reception/123', isDraft }), POLICY)
    expect(verdict.state).toBe('failure')
    expect(verdict.reason).toContain('Proposition publique')
  }
})

const comment = (author: string, ...bodies: string[]) => ({
  author,
  bodies,
  createdAt: '2026-11-30T09:30:00Z',
})

const verification = (over: Partial<PullState> = {}) =>
  pull({ files: [{ path: 'scripts/check-oracles.ts', status: 'modified' }], ...over })

describe('statut exigé pour fusionner', () => {
  test('admet une PR que CodeRabbit approuve sur le commit courant', () => {
    expect(evaluate(verification()).state).toBe('success')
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
    expect(evaluate(verification(over)).state).toBe('pending')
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
    expect(evaluate(verification(over)).state).toBe('failure')
  })

  test('n’est pas trompé par une remarque close par CodeRabbit ni par la demande de revue', () => {
    const state = verification({
      threads: [{ openedBy: 'coderabbitai', resolved: true, resolvedBy: 'coderabbitai[bot]' }],
      comments: [
        comment('auteur', '@coderabbitai review'),
        comment('auteur', 'Ne pas lancer « @coderabbitai approve ».'),
        comment('coderabbitai', '@coderabbitai approve'),
      ],
    })
    expect(evaluate(state).state).toBe('success')
  })

  const independent = { ...approved, author: 'theonaciri', bot: false, peerFamily: 'google' }
  const contribution = { author: 'alice', messages: ['BugDeLoi-Family: openai'] }

  test('si CodeRabbit est actif, les garde-fous exigent aussi un avis indépendant courant', () => {
    for (const path of ['.coderabbit.yaml', '.github/workflows/x.yml', 'scripts/review-gate.ts']) {
      const pr = verification({ files: [{ path, status: 'modified' }], contribution })
      expect(evaluate(pr).state).toBe('pending')
      expect(evaluate({ ...pr, reviews: [approved, independent] }).state).toBe('success')
      expect(evaluate({ ...pr, reviews: [independent] }).state).toBe('pending')
      expect(evaluate({ ...pr, reviews: [{ ...approved, commit: 'ancien' }, independent] }).state).toBe(
        'pending',
      )
      expect(evaluate({ ...pr, reviews: [approved, { ...independent, commit: 'ancien' }] }).state).toBe(
        'pending',
      )
      expect(evaluate({ ...pr, reviews: [approved, { ...independent, peerFamily: 'openai' }] }).state).toBe(
        'pending',
      )
      expect(
        evaluate({
          ...pr,
          reviews: [approved, { ...independent, state: 'COMMENTED', peerFamily: undefined }],
          comments: [comment('theonaciri', 'garde-fous approuvés')],
        }).state,
      ).toBe('pending')
    }
  })

  test('protège un garde-fou renommé, quel que soit le sens', () => {
    for (const file of [
      { path: 'disabled/verify.yml', previousPath: '.github/workflows/verify.yml', status: 'renamed' },
      { path: '.github/workflows/new.yml', previousPath: 'docs/new.yml', status: 'renamed' },
    ]) {
      const pr = verification({ files: [file], contribution })
      expect(evaluate(pr).state).toBe('pending')
      expect(evaluate({ ...pr, reviews: [independent] }).state).toBe('pending')
      expect(evaluate({ ...pr, reviews: [approved, independent] }).state).toBe('success')
    }
  })
})

describe('revue à redemander', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')
  const unreviewed = { reviews: [], check: { status: 'completed', title: 'Review rate limited' } }

  test('après une limite atteinte, une pause ou sans contrôle', () => {
    expect(needsReview(verification(unreviewed), now)).toBe(true)
    expect(
      needsReview(verification({ reviews: [], check: { status: 'completed', title: 'Review paused' } }), now),
    ).toBe(true)
    expect(needsReview(verification({ reviews: [], check: null }), now)).toBe(true)
  })

  test('pas quand le commit est relu, en cours de relecture, récent ou en brouillon', () => {
    expect(needsReview(verification(), now)).toBe(false)
    expect(needsReview(verification({ reviews: [], check: { status: 'in_progress', title: '' } }), now)).toBe(
      false,
    )
    expect(needsReview(verification({ ...unreviewed, headDate: '2026-11-30T11:55:00Z' }), now)).toBe(false)
    expect(needsReview(verification({ ...unreviewed, isDraft: true }), now)).toBe(false)
  })

  test('pas quand des remarques attendent l’auteur ou qu’une demande est récente', () => {
    const open = [{ openedBy: 'coderabbitai', resolved: false, resolvedBy: null }]
    expect(needsReview(verification({ reviews: [], threads: open }), now)).toBe(false)
    expect(needsReview(verification({ reviews: [] }), now)).toBe(true)
    const asked = (createdAt: string) => ({
      author: 'mainteneur',
      bodies: ['@coderabbitai review'],
      createdAt,
    })
    expect(needsReview(verification({ ...unreviewed, comments: [asked('2026-11-30T11:50:00Z')] }), now)).toBe(
      false,
    )
    expect(needsReview(verification({ ...unreviewed, comments: [asked('2026-11-30T11:30:00Z')] }), now)).toBe(
      true,
    )
    // Un robot n'est pas entendu : sa demande ne retarde rien.
    const byBot = { ...asked('2026-11-30T11:50:00Z'), author: 'github-actions' }
    expect(needsReview(verification({ ...unreviewed, comments: [byBot] }), now)).toBe(true)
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

  test('publie une attente déjà connue avant la relecture des têtes', async () => {
    const done: string[] = []
    await apply([judged({ verdict: waiting })], {
      disarm: async (id) => void done.push(`disarm ${id}`),
      disarmIfStillRobotOwned: async (id) => void done.push(`disarm-if-owned ${id}`),
      publish: async (sha, verdict) => void done.push(`publish ${verdict.state} ${sha}`),
      arm: async (state) => void done.push(`arm ${state.id}`),
      report: () => done.push('erreur'),
      openHeads: async () => {
        done.push('relecture')
        return new Map([['PR_1', head]])
      },
    })
    // Publiée une seule fois, avant la relecture : le verdict n'a pas changé.
    expect(done).toEqual([`publish pending ${head}`, 'relecture'])
  })

  test('publie puis arme une PR admise', async () => {
    expect(await run([judged()])).toEqual(['publish success', 'arm PR_1'])
  })

  test('met en attente les commits d’une PR déplacée pendant le passage, sans rien armer', async () => {
    // B lue sur « old » (refus), puis déplacée sur le commit de A avant la publication : le succès de A sur ce
    // commit ne doit pas être publié à partir de la seule lecture de A.
    const a = judged()
    const b = judged({ id: 'PR_2', head: 'old', verdict: { state: 'failure', reason: 'refus de B' } })
    const done: string[] = []
    await apply([a, b], {
      disarm: async (id) => void done.push(`disarm ${id}`),
      disarmIfStillRobotOwned: async (id) => void done.push(`disarm-if-owned ${id}`),
      publish: async (sha, verdict) => void done.push(`publish ${verdict.state} ${sha}`),
      arm: async (state) => void done.push(`arm ${state.id}`),
      report: () => done.push('erreur'),
      openHeads: async () =>
        new Map([
          ['PR_1', head],
          ['PR_2', head],
        ]),
    })
    // Le refus connu est publié avant la relecture des têtes, qui ne peut pas le changer.
    expect(done).toEqual(['publish failure old', `publish pending ${head}`])
    // Relecture impossible : rien de non refusé n'est publié comme réussi, rien n'est armé.
    const failed: string[] = []
    await apply([judged()], {
      disarm: async () => {},
      disarmIfStillRobotOwned: async () => {},
      publish: async (_sha, verdict) => void failed.push(`publish ${verdict.state}`),
      arm: async (state) => void failed.push(`arm ${state.id}`),
      report: () => failed.push('erreur'),
      openHeads: async () => {
        throw new Error('quota')
      },
    })
    expect(failed).toEqual(['erreur', 'publish pending'])
  })

  test('retire la fusion armée sur un commit déplacé et publie l’attente sur le commit de destination', async () => {
    const effects = (heads: () => Promise<Map<string, string>>) => {
      const done: string[] = []
      return {
        done,
        effects: {
          disarm: async (id: string) => void done.push(`disarm ${id}`),
          disarmIfStillRobotOwned: async (id: string) => void done.push(`disarm-if-owned ${id}`),
          publish: async (sha: string, verdict: Verdict, keepFailure?: boolean) =>
            void done.push(`publish ${verdict.state} ${sha}${keepFailure ? ' sans remplacer un refus' : ''}`),
          arm: async (state: PullState) => void done.push(`arm ${state.id}`),
          report: () => done.push('erreur'),
          openHeads: heads,
        },
      }
    }
    // A, admise et déjà armée par le robot sur son commit ; B la rejoint sur ce commit pendant le passage.
    const armedA = judged({ autoMergeBy: 'github-actions', pull: pull({ autoMergeBy: 'github-actions' }) })
    const b = judged({ id: 'PR_2', head: 'old' })
    const joined = effects(
      async () =>
        new Map([
          ['PR_1', head],
          ['PR_2', head],
        ]),
    )
    await apply([armedA, b], joined.effects)
    // Retrait tardif (après la relecture) : le propriétaire est relu, une fusion armée depuis par un mainteneur reste.
    expect(joined.done).toEqual(['disarm-if-owned PR_1', `publish pending ${head}`, 'publish pending old'])
    // B part sur un commit qu'aucune PR du passage ne porte : ce commit reçoit l'attente, sans remplacer un refus.
    const away = effects(
      async () =>
        new Map([
          ['PR_1', head],
          ['PR_2', 'elsewhere'],
        ]),
    )
    await apply([judged(), b], away.effects)
    expect(away.done).toEqual([
      `publish success ${head}`,
      'arm PR_1',
      'publish pending old',
      'publish pending elsewhere sans remplacer un refus',
    ])
    // C, non jugée (passage ciblé), rejoint le commit de A après la relecture de la liste : pas de succès.
    const late = effects(
      async () =>
        new Map([
          ['PR_1', head],
          ['PR_3', head],
        ]),
    )
    await apply([judged()], late.effects)
    // Une fusion armée par le robot sur C serait retirée aussi (propriétaire relu).
    expect(late.done).toEqual(['disarm-if-owned PR_3', `publish pending ${head}`])
    // B part sur un commit où se trouve déjà D, non jugée : une fusion armée par le robot sur D est retirée.
    const peer = effects(
      async () =>
        new Map([
          ['PR_1', head],
          ['PR_2', 'elsewhere'],
          ['PR_4', 'elsewhere'],
        ]),
    )
    await apply([judged(), b], peer.effects)
    expect(peer.done).toEqual([
      'disarm-if-owned PR_4',
      `publish success ${head}`,
      'arm PR_1',
      'publish pending old',
      'publish pending elsewhere sans remplacer un refus',
    ])
    // Une PR non jugée sur un autre commit ne change rien.
    const unrelated = effects(
      async () =>
        new Map([
          ['PR_1', head],
          ['PR_3', 'other'],
        ]),
    )
    await apply([judged()], unrelated.effects)
    expect(unrelated.done).toEqual([`publish success ${head}`, 'arm PR_1'])
    // Relecture impossible : la fusion armée par le robot est retirée, après relecture de son propriétaire.
    const unread = effects(async () => {
      throw new Error('quota')
    })
    await apply([armedA], unread.effects)
    expect(unread.done).toEqual(['erreur', 'disarm-if-owned PR_1', `publish pending ${head}`])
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

describe('PR jugées par un passage d’événement', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const old = '2026-12-07T11:00:00Z'
  const listed = [
    { number: 1, head: 'h1', updatedAt: old },
    { number: 2, head: 'h2', updatedAt: old },
    { number: 3, head: 'h2', updatedAt: old },
    { number: 4, head: 'h4', updatedAt: '2026-12-07T11:50:00Z' },
    { number: 5, head: 'h4', updatedAt: old },
  ]
  const numbers = (targets: { number: number }[] | null) => targets?.map((t) => t.number) ?? null

  test('la minuterie complète, le lancement manuel et un événement inconnu jugent toutes les PR', () => {
    for (const [name, event] of [
      ['schedule', { schedule: FULL_SCHEDULE }],
      ['workflow_dispatch', {}],
      [undefined, {}],
      ['push', {}],
    ] as const)
      expect(eventTargets(name, event, listed, now)).toBeNull()
  })

  test('une PR visée entraîne celles de son commit, et les PR récentes celles du leur', () => {
    expect(
      numbers(eventTargets('pull_request_target', { pull_request: { number: 2 } }, listed, now)),
    ).toEqual([2, 3, 4, 5])
    expect(
      numbers(eventTargets('issue_comment', { issue: { number: 1, pull_request: {} } }, listed, now)),
    ).toEqual([1, 4, 5])
  })

  test('un commentaire d’issue ne vise que les PR récentes et celles de leur commit', () => {
    expect(numbers(eventTargets('issue_comment', { issue: { number: 1 } }, listed, now))).toEqual([4, 5])
  })

  test('un contrôle vise les PR de son commit, même sans liste de PR (fork)', () => {
    expect(
      numbers(eventTargets('check_run', { check_run: { head_sha: 'h2', pull_requests: [] } }, listed, now)),
    ).toEqual([2, 3, 4, 5])
  })

  test('la minuterie légère rejuge les PR au statut réussi', () => {
    expect(numbers(eventTargets('schedule', { schedule: LIGHT_SCHEDULE }, listed, now, [1]))).toEqual([
      1, 4, 5,
    ])
  })

  test('une recherche légère incomplète ou en erreur retombe sur un passage complet', () => {
    expect(eventTargets('schedule', { schedule: LIGHT_SCHEDULE }, listed, now, null)).toBeNull()
  })

  test('le passage léger lit les statuts réussis et ajoute les fusions armées par le robot', async () => {
    const page = (hasNextPage: boolean, count: number) => async () => ({
      repository: {
        pullRequests: {
          pageInfo: { hasNextPage },
          nodes: Array.from({ length: count }, (_, i) => ({
            number: i + 1,
            commits: {
              nodes: [
                {
                  commit: {
                    status: {
                      context: { state: i === 0 ? 'SUCCESS' : 'PENDING', description: 'En attente de revue' },
                    },
                  },
                },
              ],
            },
          })),
        },
      },
    })
    const light = { schedule: LIGHT_SCHEDULE }
    // Réponse complète : la PR réussie et celle armée par le robot.
    const complete = await lightTargets([5], page(false, 3))
    expect(complete).toEqual([1, 5])
    expect(numbers(eventTargets('schedule', light, listed, now, complete))).toEqual([1, 4, 5])
    // Plus de 100 PR (réponse paginée) : passage complet.
    const paginated = await lightTargets([5], page(true, 100))
    expect(paginated).toBeNull()
    expect(eventTargets('schedule', light, listed, now, paginated)).toBeNull()
    // Erreur GraphQL : passage complet.
    const failed = await lightTargets([5], async () => {
      throw new Error('API rate limit exceeded')
    })
    expect(failed).toBeNull()
    expect(eventTargets('schedule', light, listed, now, failed)).toBeNull()
  })

  test('le passage léger rejuge les verdicts provisoires, pas les attentes ordinaires', async () => {
    const status = (state: string, description: string | null) => ({
      commits: { nodes: [{ commit: { status: { context: { state, description } } } }] },
    })
    const targets = await lightTargets([], async () => ({
      repository: {
        pullRequests: {
          pageInfo: { hasNextPage: false },
          nodes: [
            { number: 1, ...status('PENDING', HOLD_REASON) },
            { number: 2, ...status('FAILURE', UNREADABLE_REASON) },
            { number: 3, ...status('PENDING', 'En attente de revue') },
            { number: 4, ...status('FAILURE', null) },
          ],
        },
      },
    }))
    expect(targets).toEqual([1, 2])
  })

  test('un événement mal formé retombe sur un passage complet', () => {
    expect(eventTargets('pull_request_target', {}, listed, now)).toBeNull()
    expect(eventTargets('check_run', { check_run: {} }, listed, now)).toBeNull()
    expect(eventTargets('issue_comment', null, listed, now)).toBeNull()
    expect(eventTargets('issue_comment', { issue: {} }, listed, now)).toBeNull()
  })

  test('le workflow déclare les deux minuteries reconnues par le script', async () => {
    const workflow = await Bun.file(`${import.meta.dir}/../.github/workflows/review-gate.yml`).text()
    expect(workflow).toContain(`cron: "${FULL_SCHEDULE}"`)
    expect(workflow).toContain(`cron: "${LIGHT_SCHEDULE}"`)
    // Même nom pour le groupe de concurrence et pour le travail : un contrôle ignoré n'évince aucun passage.
    expect(workflow).toContain(`&& github.event.check_run.name != '${JUDGED_CHECK}'`)
    expect(workflow).toContain(
      `if: github.event_name != 'check_run' || github.event.check_run.name == '${JUDGED_CHECK}'`,
    )
    // Bloqué par défaut par GitHub dans un dépôt public : le workflow ne doit pas en dépendre.
    expect(workflow).not.toMatch(/^\s*pull_request_target:/m)
  })
})

test('une liste relue incomplète retient les succès sans toucher aux refus', () => {
  const held = { verdict: { state: 'success' as Verdict['state'], reason: 'Approuvé' } }
  const judged = [held, { verdict: { state: 'failure' as Verdict['state'], reason: 'Refusé' } }]
  holdSuccesses(judged)
  expect(judged.map((j) => j.verdict.state)).toEqual(['pending', 'failure'])
  expect(mergeAction({ autoMergeBy: 'github-actions', pull: null }, held.verdict)).toBe('disarm')
})

describe('Coût de lecture des fils de revue', () => {
  // Facturation GraphQL de GitHub pour une page de fils : la liste, puis 50 commentaires par fil et leur historique.
  const points = (size: number) => Math.max(1, Math.round((1 + size + size * 50) / 100))
  const readThreads = async (total: number) => {
    const sizes: number[] = []
    const result = await collect<number>(async (size, after) => {
      sizes.push(size)
      const start = Number(after ?? 0)
      const nodes = Array.from({ length: Math.min(size, total - start) }, (_, i) => start + i)
      const end = start + nodes.length
      return { totalCount: total, nodes, pageInfo: { hasNextPage: end < total, endCursor: String(end) } }
    }, FIRST_THREADS)
    return { ...result, sizes, cost: sizes.reduce((sum, size) => sum + points(size), 0) }
  }

  test('la formule reproduit les coûts mesurés sur l’API', () => {
    expect([1, 5, 10, 20, 95, 100].map(points)).toEqual([1, 3, 5, 10, 48, 51])
  })

  test('une PR sans fil ou de quelques fils coûte quelques points', async () => {
    expect(await readThreads(0)).toMatchObject({ sizes: [5], cost: 3, truncated: false })
    const six = await readThreads(6)
    expect(six).toMatchObject({ sizes: [5, 5], cost: 6, truncated: false })
    expect(six.nodes).toEqual([0, 1, 2, 3, 4, 5])
  })

  test('une PR de 1 800 fils reste lisible dans le quota horaire de 1 000 points', async () => {
    const large = await readThreads(1800)
    expect(large.nodes).toEqual(Array.from({ length: 1800 }, (_, i) => i))
    expect(large).toMatchObject({ truncated: false, cost: 918 })
  })

  test('le plafond reste de 2 000 entrées, et une liste plus longue est signalée', async () => {
    expect(await readThreads(2000)).toMatchObject({ truncated: false })
    const over = await readThreads(2001)
    expect(over.truncated).toBe(true)
    expect(over.nodes).toHaveLength(2000)
  })
})

describe('Relecture indépendante hors vérification', () => {
  const review = { ...approved, author: 'theonaciri', bot: false, peerFamily: 'google' }
  const localStatus = (family = 'anthropic', over = {}) => ({
    state: 'success',
    description: `BugDeLoi-Local-Review: ${family}`,
    author: 'theonaciri',
    bot: false,
    createdAt: '2026-11-30T10:00:00Z',
    ...over,
  })
  const task = (over: Partial<PullState> = {}) =>
    pull({
      contribution: { author: 'alice', messages: ['titre\n\nBugDeLoi-Family: openai'] },
      reviews: [review],
      ...over,
    })
  test('un pair habilité remplace CodeRabbit pour un ajout externe, sans relance', () => {
    expect(evaluate(task()).state).toBe('success')
    expect(needsReview(task(), Date.now())).toBe(false)
    expect(
      evaluate(
        task({
          files: [{ status: 'added', path: 'corpus/analyses/LEGIARTI000006304211.v2.md' }],
          reviews: [{ ...review, peerFamily: 'humain' }],
        }),
      ).state,
    ).toBe('success')
  })
  test('indépendance, SHA, historique complet et fils clos', () => {
    for (const over of [
      { contribution: undefined },
      { contribution: { author: 'theonaciri', messages: ['BugDeLoi-Family: openai'] } },
      { contribution: { author: 'alice', messages: null } },
      { contribution: { author: 'alice', messages: ['sans famille'] } },
      { reviews: [{ ...review, peerFamily: 'openai' }] },
      { reviews: [{ ...review, author: 'bob' }] },
      { reviews: [{ ...review, peerFamily: undefined }] },
      { reviews: [{ ...review, commit: 'ancien' }] },
      { reviews: [review, { ...review, state: 'DISMISSED' }] },
      { reviews: [review, { ...review, state: 'CHANGES_REQUESTED' }] },
      { threads: [{ openedBy: 'bob', resolved: false, resolvedBy: null }] },
    ])
      expect(evaluate(task(over)).state).not.toBe('success')
  })
  test('une modification système, mixte ou renommée exige toujours CodeRabbit', () => {
    for (const path of [
      'AGENTS.md',
      'apps/web/src/lib/join-text.ts',
      'corpus/interfaces/article_x.catala_fr',
      'scripts/check-corpus-pr.ts',
      'corpus/README.md',
      '.github/workflows/verify.yml',
    ]) {
      const pr = task({ changedFiles: 2, files: [...task().files, { status: 'added', path }] })
      expect(evaluate(pr).state).not.toBe('success')
      expect(needsReview(pr, Date.now())).toBe(true)
    }
  })
  test('le frontend, les données du corpus et les documents ordinaires ne déclenchent jamais CodeRabbit', () => {
    for (const path of [
      'apps/web/src/routes/+page.svelte',
      'apps/web/src/routes/+layout.svelte',
      'apps/web/src/lib/components/Foo.svelte',
      'apps/web/src/lib/format.ts',
      'apps/web/static/images/og-bugdeloi.png',
      'apps/web/src/app.css',
      'scripts/og-image/generate.ts',
      'README.md',
      'docs/STATUS.md',
      'corpus/oracles/cgi/1.yaml',
      'corpus/cgi/article_1.catala_fr',
      'corpus/analyses/LEGIARTI000006304211.md',
    ]) {
      const pr = task({ files: [{ path, status: 'modified' }] })
      expect(requiresCodeRabbit(pr)).toBe(false)
      expect(needsReview({ ...pr, reviews: [] }, Date.now())).toBe(false)
      expect(evaluate(pr).state).toBe('success')
      expect(evaluate({ ...pr, reviews: [approved] }).state).toBe('pending')
    }
  })
  test('une revue locale indépendante est consignée sur le SHA du mainteneur', () => {
    const pr = task({
      files: [{ path: 'apps/web/src/routes/+page.svelte', status: 'modified' }],
      contribution: {
        author: 'theonaciri',
        messages: ['BugDeLoi-Family: openai', 'BugDeLoi-Family: google'],
      },
    })
    expect(evaluate({ ...pr, reviews: [], localStatuses: [localStatus()] }).state).toBe('success')
    for (const s of [
      localStatus('humain'),
      localStatus('google'),
      localStatus('openai'),
      localStatus('anthropic', { author: 'alice' }),
      localStatus('anthropic', { bot: true }),
    ]) {
      expect(evaluate({ ...pr, reviews: [], localStatuses: [s] }).state).toBe('pending')
    }
    const mixed = {
      ...pr,
      files: [...pr.files, { path: 'packages/runner/src/index.ts', status: 'modified' }],
      changedFiles: 2,
    }
    expect(evaluate({ ...mixed, reviews: [], localStatuses: [localStatus()] }).state).toBe('pending')
    expect(evaluate({ ...mixed, reviews: [approved] }).state).toBe('success')
  })
  test('une famille admise consigne la revue d’une PR du corpus qu’elle a seulement corrigée', () => {
    const fiche = { path: 'corpus/analyses/LEGIARTI000006304211.md', status: 'added' }
    const correction = 'Corriger la fiche\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: anthropic'
    const pr = task({
      files: [fiche],
      contribution: { author: 'theonaciri', messages: ['BugDeLoi-Family: local-autre', correction] },
    })
    const local = { reviews: [], localStatuses: [localStatus()] }
    expect(SELF_CORRECTION_FAMILIES).toEqual(['anthropic'])
    expect(evaluate({ ...pr, ...local }).state).toBe('success')
    for (const over of [
      // Commit de la famille du relecteur sans rôle de correction.
      {
        contribution: {
          author: 'theonaciri',
          messages: ['BugDeLoi-Family: local-autre', 'BugDeLoi-Family: anthropic'],
        },
      },
      // Aucun commit d’une autre famille : le relecteur serait l’auteur.
      { contribution: { author: 'theonaciri', messages: [correction] } },
      // Fichier hors du corpus, même non soumis à CodeRabbit.
      { files: [fiche, { path: 'apps/web/src/routes/+page.svelte', status: 'modified' }], changedFiles: 2 },
      // Renommage depuis l’extérieur du corpus.
      { files: [{ ...fiche, status: 'renamed', previousPath: 'docs/STATUS.md' }] },
    ])
      expect(evaluate({ ...pr, ...over, ...local }).state).toBe('pending')
    // Une famille hors de la liste ne relit jamais ses propres correctifs.
    const google = 'Corriger\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: google'
    const other = {
      ...pr,
      contribution: { author: 'theonaciri', messages: ['BugDeLoi-Family: local-autre', google] },
    }
    expect(evaluate({ ...other, reviews: [], localStatuses: [localStatus('google')] }).state).toBe('pending')
    // Le reste de la garde s’applique toujours : fils clos.
    const open = [{ openedBy: 'bob', resolved: false, resolvedBy: null }]
    expect(evaluate({ ...pr, ...local, threads: open }).state).toBe('pending')
  })
  test('une revue GitHub qui porte la ligne de revue locale ne vaut rien', () => {
    const fiche = { path: 'corpus/analyses/LEGIARTI000006304211.md', status: 'added' }
    const correction = 'Corriger la fiche\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: anthropic'
    const pr = task({
      files: [fiche],
      contribution: { author: 'theonaciri', messages: ['BugDeLoi-Family: local-autre', correction] },
    })
    // Ancienne forme : revue « Comment » du mainteneur, même avec la famille déjà lue.
    const old = { ...review, peerFamily: undefined, state: 'COMMENTED', localFamily: 'anthropic' }
    expect(evaluate({ ...pr, reviews: [old] }).state).toBe('pending')
    expect(evaluate({ ...pr, reviews: [{ ...old, state: 'APPROVED' }] }).state).toBe('pending')
  })
  test('un statut de commit consigne la revue locale sans message dans la PR', () => {
    const fiche = { path: 'corpus/analyses/LEGIARTI000006304211.md', status: 'added' }
    const correction = 'Corriger la fiche\n\nBugDeLoi-Role: correction\nBugDeLoi-Family: anthropic'
    const status = {
      state: 'success',
      description: 'BugDeLoi-Local-Review: anthropic',
      author: 'theonaciri',
      bot: false,
      createdAt: '2026-11-30T10:00:00Z',
    }
    const pr = task({
      files: [fiche],
      reviews: [],
      contribution: { author: 'theonaciri', messages: ['BugDeLoi-Family: local-autre', correction] },
    })
    expect(LOCAL_REVIEW_CONTEXT).toBe('bugdeloi/local-review')
    expect(evaluate({ ...pr, localStatuses: [status] }).state).toBe('success')
    expect(localStatusReview({ ...pr, localStatuses: [status] })).toMatchObject({
      localFamily: 'anthropic',
      commit: head,
      state: 'COMMENTED',
    })
    // Sans statut, ou avec un statut qui ne vaut pas revue, rien n'est consigné.
    for (const statuses of [
      undefined,
      [],
      [{ ...status, state: 'pending' }],
      [{ ...status, state: 'failure' }],
      [{ ...status, author: 'alice' }],
      [{ ...status, author: '' }],
      [{ ...status, bot: true }],
      [{ ...status, description: null }],
      [{ ...status, description: 'BugDeLoi-Local-Review: anthropic, relu' }],
      [{ ...status, description: ' BugDeLoi-Local-Review: anthropic' }],
      [{ ...status, description: 'bugdeloi-local-review: anthropic' }],
      // Famille présente dans un commit d'auteur.
      [{ ...status, description: 'BugDeLoi-Local-Review: local-autre' }],
      [{ ...status, description: 'BugDeLoi-Local-Review: humain' }],
      // Un statut plus récent retire le précédent, quel que soit son état.
      [status, { ...status, state: 'failure', createdAt: '2026-11-30T11:00:00Z' }],
      [{ ...status, state: 'error', createdAt: '2026-11-30T11:00:00Z' }, status],
      // Deux statuts du même instant ne valent rien.
      [status, { ...status, state: 'failure' }],
    ])
      expect(evaluate({ ...pr, localStatuses: statuses }).state).toBe('pending')
    // Le plus récent compte, dans n'importe quel ordre de lecture.
    const withdrawn = { ...status, state: 'failure', createdAt: '2026-11-30T09:00:00Z' }
    expect(evaluate({ ...pr, localStatuses: [status, withdrawn] }).state).toBe('success')
    expect(evaluate({ ...pr, localStatuses: [withdrawn, status] }).state).toBe('success')
    // Le reste de la garde s'applique : correctifs seuls, fils clos, demande de changements, liste complète.
    const own = {
      contribution: {
        author: 'theonaciri',
        messages: ['BugDeLoi-Family: local-autre', 'BugDeLoi-Family: anthropic'],
      },
    }
    expect(evaluate({ ...pr, ...own, localStatuses: [status] }).state).toBe('pending')
    const open = [{ openedBy: 'bob', resolved: false, resolvedBy: null }]
    expect(evaluate({ ...pr, threads: open, localStatuses: [status] }).state).toBe('pending')
    const asked = {
      ...review,
      peerFamily: undefined,
      state: 'CHANGES_REQUESTED',
      submittedAt: '2026-11-30T09:00:00Z',
    }
    expect(evaluate({ ...pr, reviews: [asked], localStatuses: [status] }).state).toBe('pending')
    expect(evaluate({ ...pr, truncated: true, localStatuses: [status] }).state).toBe('failure')
  })

  test('classe aussi le chemin avant renommage et refuse les données incomplètes', () => {
    const path = 'apps/web/static/test.png'
    const pr = task({ files: [{ path, status: 'renamed', previousPath: 'scripts/check-n4.ts' }] })
    expect(needsReview(pr, Date.now())).toBe(true)
    expect(evaluate(pr).state).toBe('pending')
    expect(evaluate(task({ files: [{ path, status: 'renamed' }] })).state).toBe('failure')
    expect(needsReview({ ...pr, truncated: true }, Date.now())).toBe(false)
  })
  test('la configuration CodeRabbit limite aussi le diff des PR mixtes', async () => {
    const config = Bun.YAML.parse(await Bun.file(new URL('../.coderabbit.yaml', import.meta.url)).text()) as {
      reviews: { path_filters: string[]; auto_review: { enabled: boolean; auto_incremental_review: boolean } }
    }
    expect(config.reviews.path_filters).toEqual(VERIFICATION_PATHS)
    expect(config.reviews.auto_review.enabled).toBe(false)
    expect(config.reviews.auto_review.auto_incremental_review).toBe(false)
  })
})

describe('règles en vigueur depuis le 14/12/2026', () => {
  const fiche = { path: 'corpus/analyses/LEGIARTI000006304211.md', status: 'added' }
  const corpus = (over: Partial<PullState> = {}) => pull({ files: [fiche], reviews: [], ...over })
  const now = Date.parse('2026-11-30T12:00:00Z')

  test('CodeRabbit est en pause et le robot ne fusionne qu’après revue', () => {
    expect(POLICY).toEqual({
      coderabbit: false,
      corpusReview: false,
      lowRiskReview: false,
      autoMergeCorpus: false,
      autoMergeReviewed: true,
    })
  })

  const relu = (body: Partial<PullState['reviews'][number]> = {}) => ({
    author: 'theonaciri',
    bot: false,
    state: 'COMMENTED',
    commit: head,
    submittedAt: '2026-11-30T10:00:00Z',
    written: true,
    localLine: 'openai',
    ...body,
  })
  const auteur = {
    author: 'theonaciri',
    messages: ['corpus\n\nBugDeLoi-Family: anthropic'],
  }
  const merge = (over: Partial<PullState> = {}) => {
    const state = corpus({ contribution: auteur, reviews: [relu()], ...over })
    return mergeActionWith({ autoMergeBy: null, pull: state }, evaluateWith(state, POLICY), POLICY)
  }

  test('fusionne seul une PR relue par une autre famille sur son commit, y compris une correction', () => {
    expect(merge()).toBe('arm')
    expect(merge({ files: [{ ...fiche, status: 'modified' }] })).toBe('arm')
  })

  test('ne fusionne jamais sans revue d’une autre famille sur le commit', () => {
    expect(merge({ reviews: [] })).toBe('none')
    expect(merge({ reviews: [relu({ localLine: undefined })] })).toBe('none')
    expect(merge({ reviews: [relu({ localLine: 'anthropic' })] })).toBe('none')
    expect(merge({ reviews: [relu({ commit: 'b'.repeat(40) })] })).toBe('none')
    expect(merge({ reviews: [relu({ bot: true })] })).toBe('none')
    expect(merge({ reviews: [relu({ author: 'inconnu' })] })).toBe('none')
    expect(merge({ threads: [{ openedBy: 'theonaciri', resolved: false, resolvedBy: null }] })).toBe('none')
    expect(merge({ isDraft: true })).toBe('none')
  })

  test('une revue rédigée plus récente sans la ligne retire la précédente, une réponse vide non', () => {
    const later = { submittedAt: '2026-11-30T11:00:00Z', localLine: undefined }
    expect(merge({ reviews: [relu(), relu(later)] })).toBe('none')
    expect(merge({ reviews: [relu(), relu({ ...later, written: false })] })).toBe('arm')
  })

  test('un statut posé sur le commit l’emporte sur la ligne d’une revue', () => {
    const statut = {
      state: 'failure',
      description: null,
      author: 'theonaciri',
      bot: false,
      createdAt: '2026-11-30T09:00:00Z',
    }
    expect(merge({ localStatuses: [statut] })).toBe('none')
  })

  test('laisse au mainteneur les PR qui touchent aux garde-fous ou aux contrôles', () => {
    for (const path of ['.github/workflows/x.yml', 'scripts/review-gate.ts', 'scripts/check-oracles.ts'])
      expect(merge({ files: [{ path, status: 'modified' }] })).toBe('none')
  })

  test('une PR du corpus seul passe la garde sans revue, vers main seulement', () => {
    expect(corpusOnly(corpus())).toBe(true)
    expect(evaluateWith(corpus(), POLICY).state).toBe('success')
    const modified = corpus({ files: [{ ...fiche, status: 'modified' }] })
    expect(evaluateWith(modified, POLICY).state).toBe('success')
    expect(evaluateWith(corpus({ base: 'relecture-pieges' }), POLICY).state).toBe('pending')
    expect(evaluateWith(corpus({ isDraft: true }), POLICY).state).toBe('pending')
  })

  test('les refus de la garde valent toujours pour le corpus', () => {
    expect(evaluateWith(corpus({ truncated: true }), POLICY).state).toBe('failure')
    expect(evaluateWith(corpus({ deletedComments: [{ author: 'bob' }] }), POLICY).state).toBe('failure')
    const override = [comment('bob', '@coderabbitai approve')]
    expect(evaluateWith(corpus({ comments: override }), POLICY).state).toBe('failure')
  })

  test('le corpus de contrôle, une PR mixte ou un renommage depuis l’extérieur ne sont pas du corpus seul', () => {
    for (const files of [
      [{ path: 'corpus/README.md', status: 'modified' }],
      [{ path: 'corpus/interfaces/article_x.catala_fr', status: 'added' }],
      [fiche, { path: 'apps/web/src/app.html', status: 'modified' }],
      [{ ...fiche, status: 'renamed', previousPath: 'docs/x.md' }],
    ]) {
      expect(corpusOnly(corpus({ files }))).toBe(false)
    }
    const mixed = corpus({
      files: [fiche, { path: 'apps/web/src/app.html', status: 'modified' }],
      changedFiles: 2,
    })
    expect(evaluateWith(mixed, POLICY).state).toBe('pending')
  })

  test('des certificats ne passent sans revue que signés par le suivi automatique', () => {
    const certificat = { path: 'certificats/LEGIARTI000032807208/certificat.json', status: 'modified' }
    const signature = {
      state: 'success',
      description: null,
      author: 'theonaciri',
      bot: false,
      createdAt: '2026-12-22T20:00:00Z',
    }
    const signee = corpus({
      files: [certificat, { path: 'certificats/bilan.json', status: 'modified' }],
      changedFiles: 2,
      generatedStatuses: [signature],
    })
    expect(evaluateWith(signee, POLICY).state).toBe('success')
    expect(evaluateWith({ ...signee, base: 'autre' }, POLICY).state).toBe('pending')
    expect(evaluateWith({ ...signee, truncated: true }, POLICY).state).toBe('failure')
    const refusees: Partial<PullState>[] = [
      // Écrite à la main, elle peut retirer un certificat encore valable : personne ne le verrait.
      { generatedStatuses: undefined },
      { generatedStatuses: [{ ...signature, author: 'inconnu' }] },
      { generatedStatuses: [{ ...signature, bot: true }] },
      { generatedStatuses: [{ ...signature, state: 'pending' }] },
      {
        generatedStatuses: [signature, { ...signature, state: 'failure', createdAt: '2026-12-22T20:01:00Z' }],
      },
      { threads: [{ openedBy: 'theonaciri', resolved: false, resolvedBy: null }] },
      {
        reviews: [
          {
            author: 'x',
            bot: false,
            state: 'CHANGES_REQUESTED',
            commit: null,
            submittedAt: '2026-12-22T20:02:00Z',
          },
        ],
      },
      { files: [certificat, { path: 'packages/noyau/src/grammaire.ts', status: 'modified' }] },
      { files: [certificat, { path: '.github/workflows/corpus-check.yml', status: 'modified' }] },
      { files: [{ ...certificat, status: 'renamed', previousPath: 'scripts/noyau.ts' }], changedFiles: 1 },
      { files: [{ path: 'certificats.ts', status: 'added' }], changedFiles: 1 },
    ]
    for (const change of refusees) {
      const pr = { ...signee, ...change }
      expect(generatedCertificates(pr)).toBe(false)
      expect(evaluateWith(pr, POLICY).state).toBe('pending')
    }
    expect(
      requiresCodeRabbit(
        corpus({ files: [{ path: 'infra/systemd/bugdeloi-noyau.service', status: 'modified' }] }),
      ),
    ).toBe(true)
  })

  test('CodeRabbit en pause : les PR de contrôle demandent un avis indépendant, pas une phrase administrative', () => {
    const contribution = { author: 'alice', messages: ['BugDeLoi-Family: openai'] }
    const peer = { ...approved, author: 'theonaciri', bot: false, peerFamily: 'google' }
    const admin = { ...peer, state: 'COMMENTED', peerFamily: undefined }
    for (const path of [
      '.coderabbit.yaml',
      '.github/workflows/verify.yml',
      'scripts/review-gate.ts',
      'scripts/check-oracles.ts',
      'corpus/interfaces/article_x.catala_fr',
    ]) {
      const pr = verification({ files: [{ path, status: 'modified' }], contribution, reviews: [] })
      const withPeer = { ...pr, reviews: [peer] }
      expect(evaluateWith(withPeer, POLICY).state).toBe('success')
      expect(evaluateWith(pr, POLICY).state).toBe('pending')
      expect(
        evaluateWith(
          { ...pr, reviews: [admin], comments: [comment('theonaciri', 'garde-fous approuvés')] },
          POLICY,
        ).state,
      ).toBe('pending')
      for (const review of [
        approved,
        { ...peer, peerFamily: 'openai' },
        { ...peer, commit: 'ancien' },
        { ...peer, author: 'intrus' },
        { ...peer, bot: true },
        { ...peer, peerFamily: undefined },
      ]) {
        expect(evaluateWith({ ...pr, reviews: [review] }, POLICY).state).toBe('pending')
      }
      expect(evaluateWith({ ...withPeer, base: 'autre' }, POLICY).state).toBe('pending')
      expect(
        evaluateWith(
          { ...withPeer, threads: [{ openedBy: 'alice', resolved: false, resolvedBy: null }] },
          POLICY,
        ).state,
      ).toBe('pending')
      expect(needsReviewWith(pr, now, POLICY)).toBe(false)
    }
  })

  test('une PR de contrôle du mainteneur exige une revue locale distincte, même sous corpus/', () => {
    const pr = verification({
      files: [{ path: 'corpus/interfaces/article_x.catala_fr', status: 'modified' }],
      contribution: {
        author: 'theonaciri',
        messages: ['BugDeLoi-Family: openai', 'BugDeLoi-Family: anthropic\nBugDeLoi-Role: correction'],
      },
      reviews: [],
    })
    const local = {
      state: 'success',
      description: 'BugDeLoi-Local-Review: google',
      author: 'theonaciri',
      bot: false,
      createdAt: '2026-11-30T10:00:00Z',
    }
    expect(evaluateWith({ ...pr, localStatuses: [local] }, POLICY).state).toBe('success')
    for (const s of [
      { ...local, description: 'BugDeLoi-Local-Review: anthropic' },
      { ...local, description: 'BugDeLoi-Local-Review: openai' },
      { ...local, description: 'BugDeLoi-Local-Review: humain' },
      { ...local, author: 'intrus' },
      { ...local, bot: true },
      { ...local, state: 'failure' },
    ]) {
      expect(evaluateWith({ ...pr, localStatuses: [s] }, POLICY).state).toBe('pending')
    }
  })

  test('le robot n’arme aucune fusion et retire celle qu’il avait armée', () => {
    const ok: Verdict = { state: 'success', reason: '' }
    expect(mergeActionWith({ autoMergeBy: null, pull: corpus() }, ok, POLICY)).toBe('none')
    expect(mergeActionWith({ autoMergeBy: 'github-actions[bot]', pull: corpus() }, ok, POLICY)).toBe('disarm')
    expect(mergeActionWith({ autoMergeBy: 'theonaciri', pull: corpus() }, ok, POLICY)).toBe('none')
  })
})

describe('liste complète des fichiers par les arbres Git', () => {
  type Entry = [path: string, type: 'blob' | 'tree', sha: string, mode?: string]
  const lire =
    (arbres: Record<string, Entry[]>, tronques: string[] = []) =>
    async (sha: string, recursive: boolean) => {
      const plat = (s: string, prefixe = ''): Entry[] =>
        (arbres[s] ?? []).flatMap(([p, t, x, m]): Entry[] => [
          [prefixe + p, t, x, m],
          ...(recursive && t === 'tree' ? plat(x, `${prefixe}${p}/`) : []),
        ])
      return {
        truncated: tronques.includes(`${sha}${recursive ? '+' : ''}`),
        tree: plat(sha).map(([path, type, x, mode = '100644']) => ({ path, type, sha: x, mode })),
      }
    }
  const arbres: Record<string, Entry[]> = {
    base: [
      ['a.ts', 'blob', '1'],
      ['pareil', 'tree', 'p'],
      ['d', 'tree', 'd1'],
      ['mode.sh', 'blob', '5'],
      ['x', 'blob', '6'],
    ],
    tete: [
      ['a.ts', 'blob', '2'],
      ['pareil', 'tree', 'p'],
      ['d', 'tree', 'd2'],
      ['mode.sh', 'blob', '5', '100755'],
      ['x', 'tree', 'x2'],
    ],
    p: [['z', 'blob', '9']],
    d1: [
      ['vieux', 'blob', '3'],
      ['s', 'tree', 's1'],
    ],
    d2: [
      ['neuf', 'blob', '3'],
      ['s', 'tree', 's2'],
    ],
    s1: [['f', 'blob', '7']],
    s2: [['f', 'blob', '8']],
    x2: [['y', 'blob', '6']],
  }
  const attendu = [
    'added d/neuf',
    'added x/y',
    'modified a.ts',
    'modified d/s/f',
    'modified mode.sh',
    'removed d/vieux',
    'removed x',
  ]
  const dire = (l: { path: string; status: string }[]) => l.map((f) => `${f.status} ${f.path}`).sort()

  test('modification, mode, renommage et fichier devenu dossier sont tous vus', async () => {
    expect(dire(await treeChanges('base', 'tete', lire(arbres)))).toEqual(attendu)
    expect(await treeChanges('base', 'base', lire(arbres))).toEqual([])
  })
  test('une réponse tronquée est relue dossier par dossier, puis refusée', async () => {
    expect(dire(await treeChanges('base', 'tete', lire(arbres, ['d2+'])))).toEqual(attendu)
    expect(treeChanges('base', 'tete', lire(arbres, ['d2+', 'd2']))).rejects.toThrow('tronqué')
    expect(treeChanges('base', 'tete', lire(arbres, ['tete']))).rejects.toThrow('tronqué')
  })
  test('seuls des renommages expliquent un écart avec le compte de GitHub', () => {
    const l = (a: number, r: number, m = 0) =>
      [...Array(a).fill('added'), ...Array(r).fill('removed'), ...Array(m).fill('modified')].map(
        (status, i) => ({ path: `${i}`, status }),
      )
    expect(expectedCount(l(302, 0), 302)).toBe(302)
    expect(expectedCount(l(302, 0), 301)).toBe(301)
    expect(expectedCount(l(302, 0), 303)).toBe(303)
    expect(expectedCount(l(200, 2, 150), 350)).toBe(352)
    expect(expectedCount(l(200, 2, 150), 349)).toBe(349)
  })
})

describe('notes de travail sans revue (décision du 26/12/2026)', () => {
  const de = (...files: PullState['files']) =>
    evaluateWith(pull({ files, changedFiles: files.length, reviews: [], localStatuses: [] }), POLICY)
  const f = (path: string, over: Partial<PullState['files'][number]> = {}) => ({
    path,
    status: 'modified',
    mode: '100644',
    ...over,
  })

  test('les notes de la liste passent avec la seule CI', () => {
    for (const path of SANS_RISQUE) expect(de(f(path)).state).toBe('success')
    expect(de(...SANS_RISQUE.map((path) => f(path))).state).toBe('success')
  })

  test('tout le reste attend une revue, même mélangé à une note de la liste', () => {
    for (const path of [
      // Relevés par Dot : code exécuté par la CI, verdicts publiés par le site, critères de preuve et décisions.
      'docs/probe.test.ts',
      'replications/noyau/package.json',
      'docs/audits/verifications/2026-11-25-c0.3-probe-google.md',
      'docs/COMPILATEUR-BASCULE.md',
      'docs/COMPILATEUR.md',
      'docs/STATUS.md',
      'docs/notes/nouvelle.md',
      'docs/notes/sweep.md',
      'docs/notes/review-gate.md',
      'docs/agents/preuves.md',
      'docs/GUICHET.md',
      'AGENTS.md',
      'replications/admission/RESULTATS.md',
      'packages/sweep/src/detectors/caduc.ts',
      'scripts/review-gate.ts',
      'docs/../scripts/review-gate.ts',
    ]) {
      expect(de(f(path)).state).toBe('pending')
      expect(de(f('docs/notes/ci.md'), f(path)).state).toBe('pending')
    }
  })

  test('un lien, un fichier exécutable, un ajout, un retrait ou un renommage attend une revue', () => {
    for (const over of [
      { mode: '120000' },
      { mode: '100755' },
      { mode: undefined },
      { status: 'added' },
      { status: 'removed' },
      { status: 'changed' },
      { status: 'renamed', previousPath: 'docs/notes/web.md' },
    ])
      expect(de(f('docs/notes/ci.md', over)).state).toBe('pending')
  })

  test('aucune note de la liste n’est citée par le code, les consignes ou un protocole', () => {
    const racine = `${import.meta.dir}/..`
    for (const path of SANS_RISQUE) {
      const nom = path.split('/').at(-1) ?? path
      const { stdout, exitCode } = Bun.spawnSync(
        ['git', 'grep', '-lF', nom, '--', ':!docs/notes', ':!docs/STATUS.md', ':!scripts/review-gate*.ts'],
        { cwd: racine },
      )
      // 1 : aucune citation. Tout autre code est une citation, ou une recherche qui n'a pas eu lieu.
      expect({ path, exitCode, cite: stdout.toString() }).toEqual({ path, exitCode: 1, cite: '' })
    }
  })

  test('les refus et le retour en arrière restent', () => {
    const doc = { files: [f('docs/notes/ci.md')], changedFiles: 1, reviews: [] }
    expect(evaluateWith(pull({ ...doc, isDraft: true }), POLICY).state).toBe('pending')
    expect(evaluateWith(pull({ ...doc, truncated: true }), POLICY).state).toBe('failure')
    expect(evaluateWith(pull(doc), { ...POLICY, lowRiskReview: true }).state).toBe('pending')
  })
})
