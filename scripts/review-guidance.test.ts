import { propose } from './review-guidance.ts'

const files = {
  'AGENTS.md': '## 2. Glossaire',
  'tools/bdl.guide-pr.md': '## Déposer',
  '.github/PULL_REQUEST_TEMPLATE.md': '## Provenance déclarée',
}
const log =
  'REJECTED (N3 · oracles, code 1)\n| oracles_generated_1.catala_fr:1 Assertion failed\nNE PAS COPIER'
const failure = { pr: 11, run: 101, log }

test('deux PR distinctes, aucun texte de log, conseil idempotent', () => {
  expect(propose(files, [failure, { ...failure, run: 102 }]).changed.size).toBe(0)
  const failures = [failure, { ...failure, pr: 12, run: 103 }]
  const { changed, findings } = propose(files, failures)
  expect([...changed.keys()]).toEqual(['AGENTS.md', 'tools/bdl.guide-pr.md'])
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
  expect(results('constante sans citation').changed.size).toBe(0)
  expect(
    results('[N1 ECHEC] a.md : syntaxe Catala invalide : une variante commence par « -- »').changed.get(
      'AGENTS.md',
    ),
  ).toContain('deux tirets')
  expect(
    results("[N2 ECHEC] a.catala_fr : champ d'application #[test] sans « assertion » : TestA").changed.get(
      'AGENTS.md',
    ),
  ).toContain('résultat attendu')
  const citation = results(
    '[N2 ECHEC] a.catala_fr : constante sans citation dans les trois lignes au-dessus (AGENTS.md §8).',
  )
  expect(citation.changed.get('tools/bdl.guide-pr.md')).toContain('l’alinéa qui fixe la valeur')
  expect(results('REJECTED (N3 · oracles, code 1)').changed.size).toBe(0)
})

test('les conseils d’interface et de doublon couvrent la fiche actualisée et chaque déclaration contrôlée', () => {
  const guide = (log: string) =>
    propose(
      files,
      [1, 2].map((pr) => ({ pr, run: pr, log })),
    ).changed.get('tools/bdl.guide-pr.md')
  const contract = guide('[N2 ECHEC] a.catala_fr : interface figée différente')
  expect(contract).toContain('refais ce contrôle contre la fiche déjà fusionnée')
  expect(contract).toContain('PR séparée')
  expect(guide('[N1 DOUBLON] "champ d\'application A" est déjà défini')).toContain(
    'structure, énumération et champ d’application',
  )
})
