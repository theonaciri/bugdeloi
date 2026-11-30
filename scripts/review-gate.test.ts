import { describe, expect, test } from 'bun:test'
import { autoMergeable, evaluate, GUARD_LABEL, needsReview, type PullState } from './review-gate.ts'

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
  autoMerge: false,
  labels: [],
  files: [{ path: 'corpus/cgi/article_1.catala_fr', changeType: 'ADDED' }],
  changedFiles: 1,
  reviews: [approved],
  threads: [],
  comments: [],
  deletedComments: [],
  guardLabelBy: null,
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

  test('exige la validation d’un administrateur quand les règles de relecture changent', () => {
    for (const path of ['.coderabbit.yaml', '.github/workflows/x.yml', 'scripts/review-gate.ts']) {
      const files = [{ path, changeType: 'MODIFIED' }]
      expect(evaluate(pull({ files })).state).toBe('pending')
      const labelled = { files, labels: [GUARD_LABEL] }
      expect(evaluate(pull({ ...labelled, guardLabelBy: { login: 'x', admin: false } })).state).toBe(
        'pending',
      )
      expect(evaluate(pull({ ...labelled, guardLabelBy: { login: 'x', admin: true } })).state).toBe('success')
      // Le libellé ne remplace jamais l'approbation.
      expect(
        evaluate(pull({ ...labelled, guardLabelBy: { login: 'x', admin: true }, reviews: [] })).state,
      ).toBe('pending')
    }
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
      author: 'github-actions',
      bodies: ['@coderabbitai review'],
      createdAt,
    })
    expect(needsReview(pull({ ...unreviewed, comments: [asked('2026-11-30T11:50:00Z')] }), now)).toBe(false)
    expect(needsReview(pull({ ...unreviewed, comments: [asked('2026-11-30T11:30:00Z')] }), now)).toBe(true)
  })
})

test('ne fusionne sans humain que des fichiers nouveaux du corpus', () => {
  expect(autoMergeable(pull())).toBe(true)
  for (const file of [
    { path: 'corpus/cgi/article_1.catala_fr', changeType: 'MODIFIED' },
    { path: 'scripts/x.ts', changeType: 'ADDED' },
    { path: 'corpus/oracles/x.yaml', changeType: 'ADDED' },
  ])
    expect(autoMergeable(pull({ files: [file] }))).toBe(false)
  expect(autoMergeable(pull({ files: [], changedFiles: 0 }))).toBe(false)
})
