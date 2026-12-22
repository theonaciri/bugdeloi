import { expect, test } from 'bun:test'
import {
  decider,
  fichesEnErreur,
  memeContenu,
  messageCommit,
  parcours,
  requeteFusions,
  type Train,
  viseLaFiche,
} from './integrateur.ts'

const a = 'corpus/analyses/LEGIARTI000000000001.md'
const b = 'corpus/analyses/LEGIARTI000000000002.md'
const vert = { verify: 'success', 'corpus-check': 'success', 'coderabbit-gate': 'success' } as const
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
  expect(decider(train, 1)).toEqual({ action: 'fusionner' })
  const remarques = [
    { thread: 't1', path: a, body: 'Cas faux.', robot: false },
    { thread: 't2', path: a, body: 'Autre cas.', robot: false },
  ]
  expect(decider({ ...train, remarques }, 1)).toEqual({ action: 'retirer', paths: [a] })
  // Même pendant la CI : la fiche repart sans attendre.
  expect(decider({ ...train, remarques, checks: {} }, 1).action).toBe('retirer')
})

test('ne fusionne jamais sans contrôle vert, sans relecture ou avec un fil ouvert', () => {
  for (const nom of Object.keys(vert)) {
    const { [nom as keyof typeof vert]: _, ...reste } = vert
    expect(decider({ ...train, checks: reste }, 1).action).toBe('attendre')
    expect(decider({ ...train, checks: { ...vert, [nom]: 'failure' } }, 1).action).toBe('examiner')
  }
  expect(decider({ ...train, relectures: [] }, 10, 100).action).toBe('attendre')
  expect(decider({ ...train, relectures: [] }, 100, 100).action).toBe('delester')
  const ailleurs = [{ thread: 't', path: 'README.md', body: 'x', robot: false }]
  expect(decider({ ...train, remarques: ailleurs }, 1).action).toBe('examiner')
})

test('retrouve les fiches citées par la CI, par chemin ou par identifiant', () => {
  const sortie = `[N1 ECHEC] ${a} : empreinte fausse.\n[À RELIRE] ${b} : indice\n[N2 MIGRATION] x (LEGIARTI000000000002) : retrait`
  expect([...fichesEnErreur(sortie, [a, b]).keys()]).toEqual([a, b])
  const code = 'corpus/css/livre1/article_1.catala_fr'
  expect(fichesEnErreur('[N1 DOUBLON] x redéfini dans css/livre1/article_1.catala_fr.', [code]).size).toBe(1)
  expect(decider({ ...train, fichiers: [code], attendus: [code] }, 1).action).toBe('fusionner')
  expect(fichesEnErreur(`[À RELIRE] ${b} : indice`, [a, b]).size).toBe(0)
})

test('le commit déclare la tâche, le rôle, la famille et le modèle', () => {
  const message = messageCommit([{ taskId: 'analyst-1', family: 'deepseek', model: 'm', role: 'analyst' }])
  expect(message).toContain('BugDeLoi-Task: analyst-1')
  expect(message).toContain('BugDeLoi-Family: deepseek')
})

test('reprend un retrait interrompu, puis clôt les fils des fiches parties', () => {
  // La base a déjà rendu la fiche, la PR la contient encore.
  expect(decider({ ...train, attendus: [b] }, 1)).toEqual({ action: 'retirer', paths: [a] })
  const remarques = [{ thread: 't', path: a, body: 'Cas faux.', robot: false }]
  expect(decider({ ...train, fichiers: [b], attendus: [b], remarques }, 1)).toEqual({ action: 'clore' })
  const robot = remarques.map((r) => ({ ...r, robot: true }))
  expect(decider({ ...train, fichiers: [b], attendus: [b], remarques: robot }, 1).action).toBe('attendre')
})

test('une fiche attendue mais absente de la PR empêche la fusion et repart en attente', () => {
  expect(decider({ ...train, fichiers: [b] }, 1)).toEqual({ action: 'detacher', paths: [a] })
})

test('ne décide rien sur une PR tronquée, bloquée ou qui sort de corpus/analyses', () => {
  expect(decider({ ...train, tronque: true }, 1).action).toBe('examiner')
  expect(decider({ ...train, bloque: true }, 1).action).toBe('examiner')
  expect(decider({ ...train, alteres: [a] }, 1).action).toBe('examiner')
  expect(decider({ ...train, fichiers: [a, b, 'package.json'] }, 1).action).toBe('examiner')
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
  expect(d('lecture')).toContain('sans règle')
  expect(d('correction')).toContain('Pas encore critiquée')
  expect(d('revision')).toContain('Jamais critiquée')
  expect(d(null)).toBe('parcours inconnu')
})
