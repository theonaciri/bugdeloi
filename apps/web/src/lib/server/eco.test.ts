import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { analyserCourt, court } from './eco.ts'

const html = '<p>Le secrétariat est assuré par la commission.</p>'
const text = normalizeLegalText(html)
const s = {
  html,
  text,
  sha256: sha256Hex(text),
  textId: 'LEGITEXT000000000001',
  legiarti: 'LEGIARTI000000000001',
  num: '1',
  dateDebut: '2020-01-01',
  dateFin: null,
  sections: [],
  nota: null,
}
const segment = ['A1', 'hors_perimetre', 'Organisation interne du secrétariat.']
test('format court : découpage, identifiants, classes et tuples stricts', () => {
  expect(court(s)).toContain(text)
  expect(analyserCourt(s, { segments: [segment] }).erreurs).toEqual([])
  for (const input of [
    {},
    { segments: [segment, segment] },
    { segments: [['A2', ...segment.slice(1)]] },
    { segments: [['A1', '?', segment[2]]] },
    { segments: [segment], extra: [] },
    { segments: [segment], regles: [['A1', 'x', 'y']] },
  ]) {
    expect(analyserCourt(s, input).erreurs.length).toBeGreaterThan(0)
  }
})
test('un correctif exige la révision du brouillon et repasse tous les contrôles', () => {
  const r = analyserCourt(s, { segments: [['A1', 'hors_perimetre', 'court']] })
  if (!r.form || !r.revision) throw Error('brouillon absent')
  const base = { form: r.form, revision: r.revision }
  const modifications = {
    remplacer: { segments: { 1: { id: 'A1', classe: 'hors_perimetre', raison: segment[2] } } },
  }
  expect(analyserCourt(s, { revision: 'périmée', modifications }, base).erreurs.length).toBeGreaterThan(0)
  expect(analyserCourt(s, { revision: r.revision, modifications }, base).erreurs).toEqual([])
  expect(
    analyserCourt(
      s,
      { revision: r.revision, modifications: { retirer: { segments: [1] } } },
      base,
    ).erreurs.map((e) => e.code),
  ).toContain('SEGMENT_OUBLIE')
  expect(base.form.segments[0]?.raison).toBe('court')
})

test('null ne remplace que le sauf facultatif', () => {
  const codes = (si: unknown, sauf: unknown) =>
    analyserCourt(s, { segments: [segment], regles: [[['A1'], si, 'réponse', sauf]] }).erreurs.map(
      (e) => e.code,
    )
  expect(codes('condition', null)).toEqual(codes('condition', ''))
  expect(codes(null, null)).toContain('FORMAT_COURT')
})

test('une ligne en objet nommé et un cas commenté se lisent comme le tableau', () => {
  const lire = (exemple: unknown) =>
    analyserCourt(s, { segments: [segment], exemples: [exemple] }).form?.exemples[0]
  const attendu = lire(['limite', [], 'données précises', 'résultat précis'])
  expect(attendu?.cas).toBe('limite')
  const nomme = { mesures: [], donnees: 'données précises', resultat: 'résultat précis' }
  expect(lire({ ...nomme, cas: 'A2 - Limite temporelle : au jour près' })).toEqual(attendu)
  expect(lire({ ...nomme, cas: 'Hors champ' })?.cas).toBe('hors_champ')
  // Deux cas à la fois, une clé inconnue ou manquante : le modèle doit choisir.
  expect(lire({ ...nomme, cas: 'limite/courant' })?.cas).not.toBe('limite')
  expect(lire({ ...nomme, cas: 'limite', avis: 'x' })).toBeUndefined()
  expect(lire({ cas: 'limite' })).toBeUndefined()
})

test('un cas sans nom connu est courant', () => {
  const envoi = { segments: [segment], exemples: [['retraite', [], 'données précises', 'résultat précis']] }
  expect(analyserCourt(s, envoi).form?.exemples[0]?.cas).toBe('courant')
  const long = {
    ...envoi,
    exemples: [['Cas limite : dernier jour du mois courant', ['M9'], 'données', 'résultat']],
  }
  expect(analyserCourt(s, long).form?.exemples[0]).toMatchObject({ cas: 'limite', mesures: [] })
  // Une mesure que le texte ne contient pas est ignorée.
  const invente = { segments: [segment], mesures: [['M9', 'delai', 'Un délai que le texte ne donne pas.']] }
  expect(analyserCourt(s, invente)).toMatchObject({ erreurs: [], form: { mesures: [] } })
})

test('une lecture recopiée avec un mauvais type est retirée si les règles nomment chaque lecture', () => {
  const lire = (variantes: string[], lectures: [string, string]) =>
    analyserCourt(s, {
      segments: [['A1', 'calculable', 'Désigne qui assure le secrétariat.']],
      entrees: [['appréciation_lecture_1', 'Choix', 'Lecture choisie.']],
      enumerations: [{ nom: 'Choix', variantes: variantes.map((nom) => ({ nom, sens: 'x' })) }],
      ambiguites: [{ segment: 'A1', question: 'Laquelle ?', lectures: lectures.map((nom) => ({ nom })) }],
      regles: [[['A1'], 'appréciation_lecture_1 est Un ou Deux', 'réponse']],
    }).form
  const retiree = lire(['Un', 'Deux', 'NonChoisie'], ['Un', 'Deux'])
  expect(retiree?.entrees).toEqual([])
  expect(retiree?.enumerations).toEqual([])
  // Énumération juste, ou règles qui ne nomment pas les lectures : rien n'est retiré.
  expect(lire(['Un', 'Deux'], ['Un', 'Deux'])?.entrees).toHaveLength(1)
  expect(lire(['Trois', 'Quatre', 'Cinq'], ['Trois', 'Quatre'])?.entrees).toHaveLength(1)
})

test('le serveur écrit les règles hors champ et donnée manquante depuis champ', () => {
  const form = analyserCourt(s, {
    segments: [['A1', 'calculable', 'Désigne qui assure le secrétariat.']],
    champ: [[['A1'], 'commission_visee', 'La commission est celle de cet article.']],
    entrees: [['demande', 'booléen', 'Le secrétariat est demandé.']],
    resultats: [
      ['secretariat_du', 'booléen', 'La commission doit assurer le secrétariat.'],
      ['delai_du', 'booléen', 'Un délai est dû.'],
    ],
    regles: [[['A1'], 'demande est vrai', 'secretariat_du = vrai']],
  }).form
  expect(form?.entrees.map((e) => e.nom)).toEqual(['commission_visee', 'demande'])
  expect(form?.regles).toHaveLength(3)
  expect(form?.regles[0]).toMatchObject({ segments: ['A1'], si: 'commission_visee est faux' })
  expect(form?.regles[0]?.alors).toStartWith('hors champ pour secretariat_du, delai_du')
  expect(form?.regles[2]?.alors).toStartWith('donnée manquante')
  // Un fait de champ déjà déclaré n'est pas doublé ; un champ mal formé est refusé.
  const deja = { segments: [segment], entrees: [['c', 'booléen', 'x']], resultats: [['r', 'booléen', 'y']] }
  expect(analyserCourt(s, { ...deja, champ: [[['A1'], 'c', 'x']] }).form?.entrees).toHaveLength(1)
  expect(analyserCourt(s, { ...deja, champ: [['A1', 'c', 'x']] }).erreurs[0]?.code).toBe('FORMAT_COURT')
})
