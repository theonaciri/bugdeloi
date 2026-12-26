import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { decouper, relever } from './fiche.ts'
import {
  accorder,
  assembler,
  assertionEntreeManquante,
  contenuDuTest,
  controlerTraduction,
  formulaireTestPublie,
  lireAlerte,
  lireDeclaration,
  lireTraduction,
  minimumTests,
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
      sens: "L'aide est de 100 euros sous le plafond . Sans effet : enfants car le plafond dépend uniquement du revenu.",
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

test('refuse une entrée que rien ne lit, sauf si une phrase dit pourquoi', () => {
  const [un, deux] = juste.regles
  if (!un || !deux) throw new Error('Règles absentes')
  const sans = { ...deux, sens: "L'aide est de 100 euros sous le plafond." }
  expect(codes({ ...juste, regles: [un, sans] })).toEqual(['ENTREE_IGNOREE'])
  expect(
    codes({ ...juste, regles: [un, { ...sans, sens: 'Le nombre enfants est pris en compte.' }] }),
  ).toContain('ENTREE_IGNOREE')
  // Un commentaire ou un nom plus long ne compte pas comme une lecture.
  const feinte = { ...sans, code: `${sans.code}\n  # enfants\n  définition enfants_à_charge égal à 2` }
  expect(codes({ ...juste, regles: [un, feinte] })).toContain('ENTREE_IGNOREE')
  // L'agent des tests n'écrit aucune règle.
  expect(codes({ tests: juste.tests }, true)).not.toContain('ENTREE_IGNOREE')
})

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
  const loin = juste.tests.map((t, i) => ({
    ...t,
    entrees: { ...t.entrees, revenu: `Présent contenu ${25 + i} €` },
  }))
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
  const tests = [
    ...juste.tests,
    {
      ...juste.tests[0],
      nom: 'autre cas',
      entrees: { ...juste.tests[0]?.entrees, revenu: 'Présent contenu 1 501 €' },
    },
  ]
  expect(codes({ tests }, true)).toEqual([])
  expect(codes({ tests, regles: juste.regles }, true)).toContain('TEST_PROGRAMME_INTERDIT')
  expect(codes({ tests, internes: juste.internes }, true)).toContain('TEST_PROGRAMME_INTERDIT')
  expect(codes({ tests, regles: [], internes: [] }, true)).toEqual([])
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
  const lire = (alerte_fiche: unknown) => lireAlerte({ alerte_fiche })
  expect(lire('La fiche dit x < 5 au lieu de x > 5,\nvoir A2.')).toBe(
    'La fiche dit x < 5 au lieu de x > 5, voir A2.',
  )
  expect(lire(['A1', 'plafond omis'])).toBe('["A1","plafond omis"]')
  for (const vide of ['', '  ', '-', undefined, null]) expect(lire(vide)).toBeNull()
  expect(lireAlerte(null)).toBeNull()
  expect(lire('x'.repeat(5_000))).toHaveLength(2_000)
  expect(lire('ok\u202Eedutitni\u200B fin')).toBe('ok edutitni fin')
})

test('Le minimum s’adapte au domaine fini et ne compte pas des renommages', () => {
  const d = lireDeclaration(`déclaration champ d'application UnCas:
  entrée date_d_application contenu date
  entrée accepte contenu optionnel de booléen
  résultat sortie contenu booléen`)
  if (!d) throw new Error('Interface')
  const version = { dateDebut: '2008-05-01', dateFin: '2009-01-01' }
  const cas = (nom: string, valeur?: string, date?: string) => ({
    nom,
    sens: 'Cas de la situation légale',
    entrees: { ...(valeur ? { accepte: valeur } : {}), ...(date ? { date_d_application: date } : {}) },
    resultats: { sortie: 'vrai' },
  })
  const controle = (tests: unknown[]) =>
    controlerTraduction(lireTraduction({ tests }), d, [], [], true, version).map((e) => e.code)
  expect(minimumTests(d, true)).toBe(3)
  const testes = [cas('absent'), cas('vrai', 'Présent contenu vrai'), cas('faux', 'Présent contenu faux')]
  expect(controle(testes)).toEqual([])
  expect(
    controle([
      cas('un'),
      cas('deux', 'Absent'),
      cas('trois', 'Absent', '|2008-06-01|'),
      cas('quatre', 'Présent contenu vrai'),
    ]),
  ).toContain('TESTS_INSUFFISANTS')
  expect(
    controle([cas('un'), cas('deux', 'Présent contenu vrai'), cas('trois', 'Présent contenu 1 = 1')]),
  ).toContain('VALEUR_INVALIDE')
  expect(controle([cas('un', 'Absent', '|2009-01-01|'), ...testes.slice(1)])).toContain(
    'DATE_TEST_HORS_VERSION',
  )
  expect(controle([cas('un', 'Absent', '|2008-02-31|'), ...testes.slice(1)])).toContain(
    'DATE_TEST_HORS_VERSION',
  )
  expect(controle([cas('un', 'Absent', '|2008-12-31|'), ...testes.slice(1)])).toEqual([])
  const fichier = assembler({ ...article, ...version }, d, lireTraduction({ tests: testes }))
  expect(fichier).toContain('définition cas.date_d_application égal à |2008-05-01|')
})

test('Un produit fini et un domaine ouvert ne sont pas abaissés à tort', () => {
  const d = lireDeclaration(`déclaration énumération Choix:
  -- Oui
  -- Non

déclaration champ d'application Cas:
  entrée date_d_application contenu date
  entrée cas contenu optionnel de Choix
  résultat sortie contenu booléen`)
  if (!d) throw new Error('Interface')
  expect(minimumTests(d, true)).toBe(3)
  expect(minimumTests({ ...d, entrees: [...d.entrees, { nom: 'autre', type: 'booléen' }] }, true)).toBe(4)
  expect(minimumTests({ ...d, entrees: [{ nom: 'n', type: 'entier' }] }, true)).toBe(4)
  expect(minimumTests({ ...d, entrees: [{ nom: 'n', type: 'booléen' }] }, true)).toBe(2)
})

test('Les littéraux infrajournaliers sont refusés sans transformer les heures en jours', () => {
  expect(
    codes({
      ...juste,
      regles: [{ ...juste.regles[0], code: 'définition sous_plafond égal à 24 heures' }, juste.regles[1]],
    }),
  ).toContain('DUREE_INFRAJOUR')
  expect(
    codes({
      ...juste,
      tests: juste.tests.map((t, i) =>
        i === 0 ? { ...t, entrees: { ...t.entrees, revenu: 'Présent contenu 30 minutes' } } : t,
      ),
    }),
  ).toContain('DUREE_INFRAJOUR')
  expect(
    codes({
      ...juste,
      regles: [
        { ...juste.regles[0], code: `${juste.regles[0]?.code}\n  # Délai du texte : 24 heures` },
        juste.regles[1],
      ],
    }),
  ).not.toContain('DUREE_INFRAJOUR')
})

test('Une borne datée peut varier selon la date d’application dans la version', () => {
  const d = lireDeclaration(`déclaration champ d'application SeuilDate:
  entrée date_d_application contenu date
  résultat sortie contenu booléen`)
  if (!d) throw new Error('Interface')
  const segments = decouper('<p>À compter du 1er janvier 2020, le droit est ouvert.</p>')
  const mesures = [{ id: 'M1', segment: 'A1', texte: '1er janvier 2020', borne: true }]
  const code = lireTraduction({
    regles: [
      {
        segments: ['A1'],
        sens: 'La date décide de l’ouverture du droit.',
        code: 'définition sortie égal à date_d_application >= |2020-01-01|',
      },
    ],
    tests: ['|2019-12-31|', '|2020-01-01|'].map((date, i) => ({
      nom: `cas${i}`,
      sens: 'Cas limite de la date.',
      mesures: ['M1'],
      entrees: { date_d_application: date },
      resultats: { sortie: i === 1 },
    })),
  })
  const version = { dateDebut: '2019-01-01', dateFin: '2021-01-01' }
  expect(controlerTraduction(code, d, segments, mesures, false, version)).toEqual([])
  const doublons = {
    ...code,
    tests: code.tests.map((t) => ({ ...t, entrees: { date_d_application: '|2020-01-01|' } })),
  }
  expect(controlerTraduction(doublons, d, segments, mesures, false, version).map((e) => e.code)).toContain(
    'BORNE_SANS_TEST',
  )
})

test('tests publiés : reconstitution JSON exacte ou abstention, jamais de fragment', () => {
  const code = [
    "déclaration champ d'application TestScopeExemple:",
    "  cas champ d'application Scope",
    '',
    "champ d'application TestScopeExemple:",
    '  # Cas d’essai synthétique',
    '  définition cas.date_d_application égal à |2020-01-01|',
    '  définition cas.entree égal à Présent contenu (20,0 + 1,0)',
    '  assertion (cas.resultat = (Issue.Déterminé contenu (1 + 2)))',
  ].join('\n')
  const test = { nom: 'Exemple', brut: 'Exemple', sens: 'Un cas', code }
  expect(formulaireTestPublie(test)).toEqual({
    nom: 'Exemple',
    sens: 'Un cas',
    mesures: [],
    entrees: { date_d_application: '|2020-01-01|', entree: 'Présent contenu (20,0 + 1,0)' },
    resultats: { resultat: 'Issue.Déterminé contenu (1 + 2)' },
  })
  expect(formulaireTestPublie({ ...test, code: code + '\n  assertion faux' })).toBeNull()
  expect(
    formulaireTestPublie({
      ...test,
      code: code.replace("champ d'application TestScopeExemple:\n  #", "champ d'application TestAutre:\n  #"),
    }),
  ).toBeNull()
  expect(
    formulaireTestPublie({
      ...test,
      code: code.replace(
        "  cas champ d'application Scope",
        "  cas champ d'application Scope\n  cas champ d'application Autre",
      ),
    }),
  ).toBeNull()
  expect(
    formulaireTestPublie({
      ...test,
      code:
        code +
        "\ndéclaration champ d'application TestAutreDeux:\n  cas champ d'application Autre\nchamp d'application TestAutreDeux:\n  définition cas.autre égal à 1\n  assertion (cas.autre = (1))",
    }),
  ).toBeNull()
})

test('distingue les demandes explicites des mentions de version', () => {
  for (const phrase of [
    "Assertion à écrire dans la traduction : la fin n'est pas antérieure au début.",
    'Cohérence des entrées (assertions de la traduction) : D <= E.',
    'Assertion de concordance : exiger d ≤ E.',
    'Les dates antérieures sont rejetées par assertion de traduction.',
    'La date n’est pas postérieure à la demande (assertion de cohérence).',
    'Une durée négative reçue est une entrée invalide (assertion).',
    'Assertions à écrire dans la traduction : montant ≥ 0.',
  ]) {
    const point = assertionEntreeManquante(`Avant. ${phrase} Après.`)
    expect(point?.message).toContain(`« ${phrase} »`)
  }
  for (const phrase of [
    "Aucune autre assertion n'est nécessaire.",
    "C'est la seule assertion, l'article ne fixe aucune durée à comparer.",
    'L’assertion de version appartient au traducteur.',
    'Assertions de concordance : date_d_application >= |2008-05-01|.',
    'Pas d’assertion de cohérence sur les montants négatifs.',
  ])
    expect(assertionEntreeManquante(phrase)).toBeNull()
})

test('une demande explicite est rendue avec sa citation et le formulaire attendu', () => {
  const citation = 'Assertions à écrire dans la traduction : enfants ≥ 0.'
  const assertion = { condition: 'enfants >= 0', citation }
  const controle = (assertions: unknown) =>
    controlerTraduction(
      lireTraduction({ ...juste, assertions }),
      d,
      segments,
      mesures,
      false,
      article,
      citation,
    )
  expect(controle(undefined)[0]?.message).toContain(JSON.stringify(citation))
  expect(controle([{ ...assertion, condition: 'date_d_application >= |2020-01-01|' }])[0]?.code).toBe(
    'ASSERTION_ENTREE_MANQUANTE',
  )
  expect(controle([assertion])).toEqual([])
  expect(controle([{ ...assertion, citation: article.text }])).toEqual([])
  expect(controle([{ ...assertion, citation: 'Phrase inventée.' }])[0]?.code).toBe('ASSERTION_CITATION')
  for (const condition of ['inconnu >= enfants', 'sous_plafond et enfants > 0', 'aide = enfants', 'vrai'])
    expect(controle([{ ...assertion, condition }])[0]?.code).toBe('ASSERTION_ENTREE')
  for (const condition of [
    'assertion enfants >= 0',
    'enfants >= 0\ndéfinition aide égal à 0',
    'enfants >= 0 #',
    'enfants >= 0) règle aide',
    'enfants >= 0 externe',
    'x'.repeat(1001),
  ])
    expect(controle([{ ...assertion, condition }])[0]?.code).toBe('CODE_INTERDIT')
  expect(controle(Array(13).fill(assertion))[0]?.code).toBe('ASSERTIONS_LIMITE')
  expect(codes({ ...juste, internes: [], regles: [], assertions: [assertion] }, true)).toContain(
    'TEST_PROGRAMME_INTERDIT',
  )
  const sans = assembler(article, d, lireTraduction(juste))
  expect(assembler(article, d, lireTraduction({ ...juste, assertions: [] }))).toBe(sans)
  const avec = assembler(article, d, lireTraduction({ ...juste, assertions: [assertion] }))
  expect(avec).toContain(
    `assertion date_d_application >= |2020-01-01|\n  # Article 1, ${article.legiarti} : ${citation}\n  assertion (enfants >= 0)`,
  )
})

test('L3132-10 et L2343-10 acceptent les comparaisons de dates et le filtrage par variante', () => {
  for (const [id, condition] of [
    ['LEGIARTI000006902589.v2', 'date_fin_période_de_travail >= date_debut_période_de_travail'],
    [
      'LEGIARTI000006902182',
      'selon communication_de_l_ordre_du_jour sous forme -- CommuniquéLe contenu d : d <= date_d_évaluation -- CommuniquéÀUneDateInconnue : vrai -- NonCommuniqué : vrai -- CommunicationInconnue : vrai',
    ],
  ] as const) {
    const analyse = readFileSync(new URL(`../../../corpus/analyses/${id}.md`, import.meta.url), 'utf8')
    const declaration = lireDeclaration(analyse.split('```catala')[1]?.split('```')[0] ?? '')
    if (!declaration) throw new Error(id)
    const citation = analyse.match(/Assertion (?:à écrire|de concordance)[^\n]+/)?.[0] ?? ''
    const erreurs = (assertions: unknown[]) =>
      controlerTraduction(
        lireTraduction({ assertions }),
        declaration,
        [],
        [],
        false,
        undefined,
        analyse,
      ).filter((e) => e.code.startsWith('ASSERTION') || e.code === 'CODE_INTERDIT')
    expect(erreurs([])[0]?.code).toBe('ASSERTION_ENTREE_MANQUANTE')
    expect(erreurs([{ condition, citation }])).toEqual([])
  }
})
