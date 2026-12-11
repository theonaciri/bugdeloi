import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { contestReason, n4ContestFlags, runN4Checks } from './check-n4.ts'

test('une objection ouverte écarte les quatre articles du noyau IR de la promotion', () => {
  const result = runN4Checks('corpus', new Date('2026-12-11T00:00:00Z'), 'redteam/noyau_ir.yaml')
  expect(result.errors).toEqual([])
  expect(result.eligibleN4).toEqual([])
  expect(result.pendingN4).toEqual([])
  for (const entry of result.contestedN4) expect(contestReason(entry)).toBe(entry.objection?.claim)
  expect(result.contestedN4.map(({ legiarti }) => legiarti)).toEqual([
    'LEGIARTI000054373592',
    'LEGIARTI000033817781',
    'LEGIARTI000053542636',
    'LEGIARTI000051219510',
  ])
})

test('retirer l’objection ne rend pas le différentiel interne éligible au N4', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-test-n4-'))
  try {
    writeFileSync(
      join(dir, 'noyau_ir.yaml'),
      `id: noyau
module: Noyau_ir
legal_units: [LEGIARTI000053542636]
differential_report: replications/c0.6/differential-summary.json
mutation_report: replications/c0.6/mutation-summary.json
redteam_opened_at: "2026-11-26T02:12:00Z"
`,
    )
    const result = runN4Checks(dir, new Date('2026-12-11T00:00:00Z'), 'noyau_ir.yaml')
    expect(result.errors).toEqual([
      'noyau_ir.yaml : differential_report indique une comparaison sans implémentation indépendante.',
    ])
    expect(result.eligibleN4).toEqual([])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('la clôture ne retire que le drapeau posé par le dossier N4', () => {
  const added = n4ContestFlags(['refuted'], false, true)
  expect(added).toEqual({ flags: ['refuted', 'contested'], addedByN4: true })
  expect(n4ContestFlags(added.flags, added.addedByN4, true)).toEqual(added)
  expect(n4ContestFlags(added.flags, added.addedByN4, false).flags).toEqual(['refuted'])

  const preexisting = n4ContestFlags(['contested'], false, true)
  expect(preexisting.addedByN4).toBe(false)
  expect(n4ContestFlags(preexisting.flags, preexisting.addedByN4, false).flags).toEqual(['contested'])
})

test('un contre-exemple accepté maintient la contestation même sans objection', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-test-n4-ce-'))
  try {
    writeFileSync(
      join(dir, 'diff.json'),
      JSON.stringify({
        independent: true,
        totalCases: 10000,
        thresholdCasesIncluded: 10,
        unexplainedDivergences: 0,
      }),
    )
    writeFileSync(join(dir, 'mut.json'), JSON.stringify({ killScorePct: 90 }))
    const dossier = `id: dossier-ce
module: TestMod
legal_units: [LEGIARTI000053542636]
differential_report: ${join(dir, 'diff.json')}
mutation_report: ${join(dir, 'mut.json')}
redteam_opened_at: "2026-11-26T02:12:00Z"
accepted_counterexamples:`
    writeFileSync(join(dir, 'dossier.yaml'), `${dossier} [{id: ce-1}]`)
    const result = runN4Checks(dir, new Date('2026-12-11T00:00:00Z'), 'dossier.yaml')
    expect(result.errors).toEqual([])
    expect(result.eligibleN4).toEqual([])
    expect(result.pendingN4).toEqual([])
    expect(result.contestedN4).toEqual([
      { legiarti: 'LEGIARTI000053542636', manifestId: 'dossier-ce', acceptedCounterexamples: 1 },
    ])
    expect(result.contestedN4.map(contestReason)).toEqual(['1 contre-exemple accepté'])
    writeFileSync(join(dir, 'diff.json'), JSON.stringify({ independent: false }))
    expect(runN4Checks(dir, new Date(), 'dossier.yaml').contestedN4).toEqual(result.contestedN4)
    const kept = n4ContestFlags(['contested'], true, result.contestedN4.length > 0)
    expect(kept).toEqual({ flags: ['contested'], addedByN4: true })

    writeFileSync(join(dir, 'dossier.yaml'), `${dossier} [{id: ce-1}, {id: ce-2}]`)
    expect(runN4Checks(dir, new Date(), 'dossier.yaml').contestedN4.map(contestReason)).toEqual([
      '2 contre-exemples acceptés',
    ])
    writeFileSync(join(dir, 'dossier.yaml'), `${dossier} {id: ce-1}`)
    expect(runN4Checks(dir, new Date(), 'dossier.yaml').errors).toEqual([
      'dossier.yaml : accepted_counterexamples doit être une liste.',
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
