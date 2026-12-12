import { propose } from './review-guidance.ts'

const files = {
  'AGENTS.md': '## 2. Glossaire',
  'apps/web/src/lib/join-text.ts': 'PR ET LOTS',
  '.github/PULL_REQUEST_TEMPLATE.md': '## Provenance déclarée',
}
const log =
  'REJECTED (N3 · oracles, code 1)\n| oracles_generated_1.catala_fr:1 Assertion failed\nNE PAS COPIER'
const failure = { pr: 11, run: 101, log }

test('deux PR distinctes, aucun texte de log, conseil idempotent', () => {
  expect(propose(files, [failure, { ...failure, run: 102 }]).changed.size).toBe(0)
  const failures = [failure, { ...failure, pr: 12, run: 103 }]
  const { changed, findings } = propose(files, failures)
  expect([...changed.keys()]).toEqual(['AGENTS.md', 'apps/web/src/lib/join-text.ts'])
  expect([...changed.values(), ...findings].join('')).not.toContain('NE PAS COPIER')
  expect(findings[0]).toContain('/runs/103')
  expect(propose({ ...files, ...Object.fromEntries(changed) }, failures).changed.size).toBe(0)
})

test('isole la plateforme et ignore les pannes sans diagnostic reconnu', () => {
  const results = (log: string) =>
    propose(
      files,
      [1, 2].map((pr) => ({ pr, run: pr, log })),
    )
  expect([...results('error TS2741: Property is missing').changed.keys()]).toEqual([
    'AGENTS.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
  ])
  expect(results('FAULT (docker pull)').changed.size).toBe(0)
  expect(results('REJECTED (N3 · oracles, code 1)').changed.size).toBe(0)
})
