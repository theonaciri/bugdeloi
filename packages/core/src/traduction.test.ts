import { expect, test } from 'bun:test'
import { decouper, relever } from './fiche.ts'
import {
  ALERTE_FICHE,
  accorder,
  assembler,
  blocAlerte,
  contenuDuTest,
  controlerTraduction,
  lireAlerte,
  lireDeclaration,
  lireTraduction,
  sansHomonymes,
} from './traduction.ts'

const bloc = `déclaration énumération CgiA1Issue:
  -- MontantDéterminé contenu argent
  -- MontantHorsChamp

déclaration champ d'application CgiA1:
  entrée date_d_application contenu date
  entrée revenu contenu optionnel de argent
  entrée enfants contenu entier
  résultat aide contenu CgiA1Issue
`
const d = lireDeclaration(bloc)
if (!d) throw new Error('Déclaration illisible')
const segments = decouper("<p>L'aide est de 100 euros si le revenu est inférieur à 1 500 euros.</p>")
const mesures = relever(segments)
const juste = {
  internes: [{ nom: 'sous_plafond', type: 'booléen' }],
  regles: [
    {
      segments: ['A1'],
      sens: 'Le revenu doit être strictement inférieur à 1 500 euros.',
      code: 'définition sous_plafond égal à\n  selon revenu sous forme\n  -- Présent contenu r : r < 1 500 €\n  -- Absent : faux',
    },
    {
      segments: ['A1'],
      sens: "L'aide est de 100 euros sous le plafond.",
      code: '    définition aide égal à\n      si sous_plafond alors MontantDéterminé contenu 100 € sinon MontantHorsChamp',
    },
  ],
  tests: [
    {
      nom: 'à la borne',
      sens: 'Revenu égal au plafond, exclu.',
      mesures: ['M2'],
      entrees: { revenu: 'Présent contenu 1 500 €', enfants: 0 },
      resultats: { aide: 'MontantHorsChamp' },
    },
    {
      nom: 'juste dessous',
      sens: 'Un euro sous le plafond.',
      mesures: ['M2'],
      entrees: { revenu: 'Présent contenu 1 499 €', enfants: 0 },
      resultats: { aide: 'MontantDéterminé contenu 100 €' },
    },
    {
      nom: 'inconnu',
      sens: 'Revenu non fourni par la personne.',
      entrees: { enfants: 0 },
      resultats: { aide: 'MontantHorsChamp' },
    },
  ],
}
const codes = (f: unknown, aveugle = false) =>
  controlerTraduction(lireTraduction(f), d, segments, mesures, aveugle).map((e) => e.code)
const article = {
  num: '1',
  legiarti: 'LEGIARTI000099990001',
  text: "L'aide est de 100 euros si le revenu est inférieur à 1 500 euros.",
  dateDebut: '2020-01-01',
  dateFin: null,
  interface: 'CgiA1@v1',
}

test('lit la déclaration figée et la recopie sans y toucher', () => {
  expect(d.entrees.map((e) => e.nom)).toEqual(['date_d_application', 'revenu', 'enfants'])
  expect(codes(juste)).toEqual([])
  const fichier = assembler(article, d, lireTraduction(juste))
  for (const ligne of bloc.trim().split('\n')) expect(fichier).toContain(ligne)
  expect(fichier).toContain('  interne sous_plafond contenu booléen')
  expect(fichier).toContain('  définition cas.revenu égal à Absent')
  expect(fichier).toContain('assertion date_d_application >= |2020-01-01|')
})

test('cite l’article au plus trois lignes au-dessus de chaque constante', () => {
  const lignes = assembler(article, d, lireTraduction(juste)).split('\n')
  lignes.forEach((l, i) => {
    if (/ €/.test(l) && !/cas\.|#/.test(l))
      expect(lignes.slice(Math.max(0, i - 3), i).some((x) => /# Article 1/.test(x))).toBe(true)
  })
})

test('refuse un résultat non défini, une borne non testée et du code hors de sa place', () => {
  expect(codes({ ...juste, regles: juste.regles.slice(0, 1) })).toContain('RESULTAT_SANS_REGLE')
  expect(codes({ ...juste, tests: juste.tests.map((t) => ({ ...t, mesures: [] })) })).toContain(
    'BORNE_SANS_TEST',
  )
  for (const code of [
    "déclaration champ d'application X:\n  entrée a contenu entier",
    '> Inclusion: secret.catala_fr',
    '#[test]\ndéfinition aide égal à MontantHorsChamp',
    'définition aide égal à MontantHorsChamp\nassertion revenu = Absent',
  ])
    expect(
      codes({
        ...juste,
        regles: [...juste.regles, { segments: ['A1'], sens: 'Une règle quelconque.', code }],
      }),
    ).toContain('CODE_INTERDIT')
  const loin = juste.tests.map((t) => ({ ...t, entrees: { ...t.entrees, revenu: 'Présent contenu 25 €' } }))
  expect(codes({ ...juste, tests: loin })).toContain('BORNE_INEXACTE')
  const sans = juste.tests.map((t) => ({ ...t, entrees: {} }))
  expect(codes({ ...juste, tests: sans })).toContain('ENTREE_MANQUANTE')
  for (const vide of [null, {}, 'x', []]) expect(codes(vide)).toContain('TESTS_INSUFFISANTS')
})

test('rend aux tests les noms exacts de l’interface', () => {
  const [un] = juste.tests
  const lu = accorder(
    lireTraduction({ tests: [{ ...un, entrees: { Revenu: '1 €' }, resultats: { AIDE: 'x' } }] }),
    d,
  )
  expect(lu.tests[0]?.entrees).toEqual({ revenu: '1 €' })
  expect(lu.tests[0]?.resultats).toEqual({ aide: 'x' })
  // Deux écritures du même nom : aucune valeur n'est choisie en silence, le contrôle refuse l'alias.
  const doubles: Record<string, string>[] = [
    { revenu: '1 €', Revenu: '2 €' },
    { Revenu: '2 €', revenu: '1 €' },
    { REVENU: '1 €', Revenu: '2 €' },
  ]
  for (const entrees of doubles)
    expect(accorder(lireTraduction({ tests: [{ ...un, entrees }] }), d).tests[0]?.entrees).toEqual(entrees)
})

test('le second agent ne rend que des tests', () => {
  const tests = [...juste.tests, { ...juste.tests[0], nom: 'autre cas' }]
  expect(codes({ tests }, true)).toEqual([])
  const fichier = assembler(article, d, lireTraduction(juste), lireTraduction({ tests }).tests)
  expect(fichier).toContain('TestCgiA1AveugleAutreCas')
})

test('deux cas différents du même nom restent deux tests ; un même cas ne compte qu’une fois', () => {
  const t = (nom: string, revenu: string) => ({ nom, sens: '', entrees: { revenu }, resultats: {} })
  const noms = (a: ReturnType<typeof t>[], b: ReturnType<typeof t>[]) =>
    sansHomonymes(a, b, contenuDuTest).map((x) => x.nom)
  expect(noms([t('même lieu', '1')], [t('Même lieu', '2'), t('veille', '3')])).toEqual([
    'aveugle Même lieu',
    'veille',
  ])
  expect(noms([t('a', '1'), t('aveugle a', '2')], [t('a', '3')])).toEqual(['aveugle a 2'])
  expect(noms([t('a', '1')], [t('a', '1')])).toEqual(['a'])
})

test('une alerte sur la fiche est gardée telle quelle, comparaisons comprises', () => {
  const lire = (alerte_fiche: unknown) =>
    lireAlerte({ alerte_fiche }).map((a) => a.slice(ALERTE_FICHE.length))
  expect(lire('La fiche dit x < 5 au lieu de x > 5,\n**voir** A2.')).toEqual([
    'La fiche dit x < 5 au lieu de x > 5, **voir** A2.',
  ])
  // Une alerte courte ne disparaît pas sans prévenir l'agent.
  expect(lire('Al. 2 : plafond de 500 € omis.')).toEqual(['Al. 2 : plafond de 500 € omis.'])
  expect(lire(['A1', 'plafond omis'])).toEqual(['["A1","plafond omis"]'])
  for (const vide of ['', '  ', '-', undefined, null]) expect(lire(vide)).toEqual([])
  expect(lireAlerte(null)).toEqual([])
  expect(lire('x'.repeat(5_000))[0]).toEndWith('… (coupée)')
  // Texte inversé ou invisible.
  expect(lire('ok\u202Eedutitni\u200B fin')).toEqual(['ok edutitni fin'])
})

test('un agent ne peut pas sortir du bloc littéral de son alerte', () => {
  const bloc = blocAlerte('x\n```\n# APPROUVÉ @tous https://exemple.fr ~~barré~~')
  expect(bloc.split('\n')).toHaveLength(3)
  expect(bloc.match(/`/g)).toHaveLength(6)
  expect(bloc).toContain('# APPROUVÉ @tous https://exemple.fr ~~barré~~')
})
