import { expect, test } from 'bun:test'
import { generateKeyPairSync } from 'node:crypto'
import { avisEnVigueur, CLES, lireVerdict, type Revue, signer, type Verdict } from './verdict.ts'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const privee = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
const cles = { openai: [publicKey.export({ format: 'der', type: 'spki' }).toString('base64')] }
const base: Verdict = {
  depot: 'theonaciri/bugdeloi',
  pr: 7,
  commit: 'a'.repeat(40),
  famille: 'openai',
  avis: 'favorable',
  defauts: 0,
  date: '2026-12-26T20:00:00Z',
}
const pied = (v: Partial<Verdict> = {}) => signer({ ...base, ...v }, privee)

test('chaque champ du verdict est couvert par la signature', () => {
  expect(lireVerdict(`Avis.\n\n${pied()}\n`, cles)).toEqual(base)
  expect(lireVerdict(pied().replaceAll('\n', '\r\n'), cles)).toEqual(base)
  for (const [avant, apres] of [
    ['pr: 7', 'pr: 8'],
    ['commit: a', 'commit: b'],
    ['avis: favorable', 'avis: defavorable'],
    ['defauts: 0', 'defauts: 1'],
    ['T20:', 'T21:'],
    ['bugdeloi\n', 'bugdeloi2\n'],
  ] as const)
    expect(lireVerdict(pied().replace(avant, apres), cles)).toBeNull()
  expect(lireVerdict(pied(), {})).toBeNull()
  expect(lireVerdict(pied({ famille: 'constructor' }), cles)).toBeNull()
})

test('un verdict cité, indenté, suivi de texte ou en double ne vaut rien', () => {
  for (const corps of [
    `\`\`\`\n${pied()}\n\`\`\``,
    `\`\`\`\n${pied()}`,
    pied().replace(/^/gm, '> '),
    pied().replace(/^/gm, '    '),
    `${pied()}\nPS : sous réserve.`,
    `${pied()}\n${pied()}`,
    // Relevés par Dot : délimiteurs qui ne se ferment pas l'un l'autre, et pied caché dans un commentaire HTML.
    `\`\`\`\n~~~\n${pied()}`,
    `<!--\n${pied()}`,
    `<details>\n${pied()}`,
    `  ~~~~\n${pied()}`,
  ])
    expect(lireVerdict(corps, cles)).toBeNull()
})

test('l’avis le plus récemment signé est en vigueur, et une tentative illisible le suspend', () => {
  // Chaque revue est déposée une heure après la précédente, à partir de 20 h.
  const avis = (...corps: (string | Revue)[]) =>
    avisEnVigueur(
      corps.map((c, i) => ({
        submittedAt: `2026-12-26T${20 + i}:00:30Z`,
        ...(typeof c === 'string' ? { body: c } : c),
      })),
      { depot: base.depot, pr: 7, famille: 'openai' },
      cles,
    )?.verdict.avis ?? null
  const illisible = 'BugDeLoi-Local-Review: openai'
  const contre = pied({ avis: 'defavorable', date: '2026-12-26T21:00:00Z' })
  const ensuite = pied({ date: '2026-12-26T22:00:00Z' })
  expect(avis(pied(), 'Merci, je relis demain.')).toBe('favorable')
  expect(avis(pied(), contre)).toBe('defavorable')
  // Republier l'ancien avis favorable n'efface pas l'avis défavorable.
  expect(avis(pied(), contre, pied())).toBe('defavorable')
  expect(avis(pied(), contre, ensuite)).toBe('favorable')
  expect(avis(pied({ avis: 'defavorable' }), pied())).toBe('defavorable')
  // Une tentative illisible borne tout ce qui a été signé avant elle, où que ce soit publié.
  expect(avis(pied(), illisible)).toBeNull()
  expect(avis(illisible, pied({ date: '2026-12-26T19:00:00Z' }))).toBeNull()
  expect(avis(pied(), illisible, pied({ date: '2026-12-26T20:30:00Z' }))).toBeNull()
  expect(avis(pied(), illisible, ensuite)).toBe('favorable')
  // Une date manquante ou un avis daté du futur ne permet aucune conclusion.
  expect(avis(pied(), { body: illisible, submittedAt: null }, ensuite)).toBeNull()
  expect(avis({ body: pied(), submittedAt: '2026-12-26T19:00:00Z' })).toBeNull()
})

test('aucune clé publique ne sert à deux familles', () => {
  const toutes = Object.values(CLES).flat()
  expect(new Set(toutes).size).toBe(toutes.length)
})
