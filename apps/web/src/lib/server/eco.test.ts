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
  if (!r.brouillon || !r.revision) throw Error('brouillon absent')
  const base = { ...r.brouillon, revision: r.revision }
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
  // Sans mesure à citer, la clé peut manquer.
  const { mesures: _, ...sansMesures } = nomme
  expect(lire({ ...sansMesures, cas: 'limite' })).toEqual(attendu)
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

const fiche = (change: object = {}) => ({
  segments: [['A1', 'calculable', 'Désigne qui assure le secrétariat.']],
  champ: [[['A1'], 'commission_visee', 'La commission est celle de cet article.']],
  entrees: [
    ['demande', 'booléen', 'Le secrétariat est demandé.'],
    ['refus', 'booléen', 'La commission refuse.'],
  ],
  resultats: [['secretariat_du', 'booléen', 'La commission doit assurer le secrétariat.']],
  regles: [[['A1'], 'demande est vrai et refus est faux', 'secretariat_du = vrai']],
  exemples: [
    ['courant', [], 'commission visée, demande faite, aucun refus', 'secretariat_du = vrai'],
    ['inconnu', [], 'commission visée, demande inconnue', 'secretariat_du : donnée manquante'],
    ['hors_champ', [], 'une autre commission', 'secretariat_du : hors champ'],
  ],
  ...change,
})
const codes = (change: object) => analyserCourt(s, fiche(change)).erreurs.map((e) => e.code)

test('le serveur écrit les règles hors champ et donnée manquante depuis champ', () => {
  const { form, erreurs } = analyserCourt(s, fiche())
  expect(erreurs).toEqual([])
  expect(form?.entrees.map((e) => e.nom)).toEqual(['commission_visee', 'demande', 'refus'])
  expect(form?.regles).toHaveLength(3)
  expect(form?.regles[0]).toMatchObject({ segments: ['A1'], si: 'commission_visee est faux' })
  expect(form?.regles[0]?.alors).toStartWith('hors champ pour secretariat_du')
  expect(form?.regles[2]?.alors).toStartWith('donnée manquante')
})

test('les règles du serveur ne cachent ni un résultat ni un alinéa oublié', () => {
  expect(codes({ regles: [] })).toContain('RESULTAT_SANS_REGLE')
  expect(codes({ resultats: [...fiche().resultats, ['delai_du', 'booléen', 'Un délai est dû.']] })).toEqual([
    'RESULTAT_SANS_REGLE',
  ])
  const deux = '<p>Le secrétariat est assuré par la commission.</p><p>Elle répond à chaque demande.</p>'
  const texte = normalizeLegalText(deux)
  const long = { ...s, html: deux, text: texte, sha256: sha256Hex(texte) }
  const envoi = fiche({
    segments: [...fiche().segments, ['A2', 'calculable', 'Impose une réponse à chaque demande.']],
    champ: [[['A1', 'A2'], 'commission_visee', 'La commission est celle de cet article.']],
  })
  expect(analyserCourt(long, envoi).erreurs.map((e) => e.code)).toContain('SEGMENT_SANS_REGLE')
})

test('un fait de champ est nettoyé, booléen, unique et cite son segment', () => {
  const injecte = ['La commission.', '## Titre', '```catala', '[x](y)', ' suite'.repeat(400)].join('\n')
  const { form } = analyserCourt(s, fiche({ champ: [[['A1', 'A1'], 'Commission visée', injecte]] }))
  expect(form?.entrees[0]?.nom).toBe('commission_visée')
  expect(form?.regles[0]?.segments).toEqual(['A1'])
  const publie = JSON.stringify(form)
  for (const interdit of ['##', '```', '\\n', '[x]']) expect(publie).not.toContain(interdit)
  expect(form?.entrees[0]?.sens.length).toBeLessThanOrEqual(1200)
  const fait = (nom: string, segments = ['A1']) => [segments, nom, 'Condition pour que l’article s’applique.']
  expect(codes({ champ: [fait('demande')] })).toEqual([])
  for (const champ of [
    [fait('secretariat_du')],
    [fait('date_d_application')],
    [fait('visee'), fait('visee')],
    [fait('visee', [])],
    [fait('visee', ['M1'])],
    [fait('condition')],
    [['A1', 'visee', 'x']],
  ])
    expect(codes({ champ })).toContain('FORMAT_COURT')
  const typee = [['montant', 'argent', 'Une somme due.'], ...fiche().entrees]
  expect(codes({ entrees: typee, champ: [fait('montant')] })).toContain('FORMAT_COURT')
})

test('une correction vise les lignes du modèle et garde champ', () => {
  const premier = analyserCourt(s, fiche({ resultats: [] }))
  if (!premier.brouillon || !premier.revision) throw Error('brouillon absent')
  // Le brouillon garde l'ordre envoyé : ni fait ni règle du serveur ne décale les numéros.
  expect(premier.brouillon.form.entrees.map((e) => e.nom)).toEqual(['demande', 'refus'])
  const base = { ...premier.brouillon, revision: premier.revision }
  const [nom, type, sens] = fiche().resultats[0] as string[]
  const corriger = (envoi: object) => analyserCourt(s, { revision: premier.revision, ...envoi }, base)
  const ajouter = { resultats: [{ nom, type, sens }] }
  const corrige = corriger({
    modifications: {
      ajouter,
      retirer: { entrees: [2] },
      remplacer: {
        regles: { 1: { segments: ['A1'], si: 'demande est vrai', alors: 'secretariat_du = vrai' } },
      },
    },
  })
  expect(corrige.erreurs).toEqual([])
  expect(corrige.form?.entrees.map((e) => e.nom)).toEqual(['commission_visee', 'demande'])
  expect(corrige.form?.regles.map((r) => r.si.slice(0, 16))).toEqual([
    'commission_visee',
    'demande est vrai',
    'une donnée incon',
  ])
  const change = corriger({ modifications: { ajouter }, champ: [[['A1'], 'autre', 'Une autre condition.']] })
  expect(change.form?.entrees[0]?.nom).toBe('autre')

  // Seul champ est à corriger : avec ou sans « modifications » vides.
  const faux = analyserCourt(s, fiche({ champ: [[['A1', 'A99'], 'visee', 'La commission est visée.']] }))
  expect(faux.erreurs.map((e) => e.message)).toEqual([expect.stringContaining('champ n°1 : A99')])
  if (!faux.brouillon || !faux.revision) throw Error('brouillon absent')
  const { revision } = faux
  const champ = [[['A1'], 'visee', 'La commission est visée.']]
  for (const envoi of [{ champ }, { champ, modifications: {} }])
    expect(analyserCourt(s, { revision, ...envoi }, { ...faux.brouillon, revision }).erreurs).toEqual([])
  expect(analyserCourt(s, { revision }, { ...faux.brouillon, revision }).erreurs).not.toEqual([])
})

test('les libellés de cas au pluriel, accordés ou après un repère sont lus', () => {
  const lire = (cas: string) =>
    analyserCourt(s, { segments: [segment], exemples: [[cas, [], 'données', 'résultat']] }).form?.exemples[0]
      ?.cas
  expect(['Donnée inconnue', 'Cas limites', 'Hors champs', 'A1 : limite'].map(lire)).toEqual([
    'inconnu',
    'limite',
    'hors_champ',
    'limite',
  ])
  expect(lire('?')).toBeUndefined()
})
