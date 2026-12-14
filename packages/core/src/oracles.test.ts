import { describe, expect, test } from 'bun:test'
import {
  extractDeclaredInterfaceId,
  extractModuleTypes,
  extractScopeSchema,
  formatCatalaLiteral,
  generateOracleCatalaFile,
  interfaceScopeName,
  isQualifyingNonLlmOracle,
  mergeImportedTypes,
  oracleLegiartis,
  validateOracleCases,
} from './oracles.ts'

const SAMPLE_CATALA = `> Module Noyau_ir

\`\`\`catala-metadata
déclaration énumération SituationFamiliale:
  -- Célibataire
  -- ImpositionCommune

déclaration champ d'application CalculImpôtRevenu:
  entrée revenu_net_imposable contenu argent
  entrée situation_familiale contenu SituationFamiliale
  entrée enfants contenu entier
  entrée appréciation_vit_seul contenu booléen
  résultat nombre_de_parts contenu décimal
  résultat impôt_mis_en_recouvrement contenu argent
\`\`\`
`

const VALID_CASE = {
  id: 'openfisca-ir-celibataire-25000',
  interface: 'CalculImpôtRevenu@v1',
  module: 'Noyau_ir',
  source: {
    kind: 'openfisca_test',
    ref: 'openfisca-france 177.1.4 (barème 2025)',
    retrieved: '2026-11-27',
    legal_units: ['LEGIARTI000054373592@2026-07-01', 'LEGIARTI000053542636@2026-02-21'],
  },
  author: {
    handle: 'theonaciri',
    role: 'oracle',
    family: 'humain',
  },
  blind_to: ['corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'],
  inputs: {
    revenu_net_imposable: '25 000 €',
    situation_familiale: 'Célibataire',
    enfants: 0,
    appréciation_vit_seul: false,
  },
  expected: {
    nombre_de_parts: 1,
    impôt_mis_en_recouvrement: '1 281 €',
  },
}

describe('oracles YAML (AGENTS.md §4.3)', () => {
  test('valide un cas OpenFisca conforme et reconnaît un oracle non-LLM', () => {
    const res = validateOracleCases([VALID_CASE], 'test.yaml')
    expect(res.errors).toEqual([])
    expect(res.cases).toHaveLength(1)
    const c = res.cases[0]
    expect(c).toBeDefined()
    if (!c) return
    expect(isQualifyingNonLlmOracle(c)).toBe(true)
    expect(interfaceScopeName(c.interface)).toBe('CalculImpôtRevenu')
    expect(oracleLegiartis(c)).toEqual(['LEGIARTI000054373592', 'LEGIARTI000053542636'])
  })

  test('exclut les cas écrits par le traducteur (role: translate) du seuil N3', () => {
    const translatorCase = {
      ...VALID_CASE,
      id: 'self-test',
      author: { handle: 'codex', role: 'translate', family: 'openai' },
    }
    const res = validateOracleCases([translatorCase], 'self.yaml')
    expect(res.errors).toEqual([])
    expect(res.cases[0] && isQualifyingNonLlmOracle(res.cases[0])).toBe(false)
  })

  test('exige une dérivation pour derivation_manuelle et rejette les doublons', () => {
    const missingDerivation = {
      ...VALID_CASE,
      id: 'no-deriv',
      source: { ...VALID_CASE.source, kind: 'derivation_manuelle' },
    }
    const res = validateOracleCases([missingDerivation, VALID_CASE, VALID_CASE], 'bad.yaml')
    expect(res.errors.length).toBe(2)
    expect(res.errors[0]).toContain('derivation')
    expect(res.errors[1]).toContain('doublon')
  })

  test('isole les types des blocs Catala en LF et CRLF sans absorber la clôture', () => {
    const source = `${SAMPLE_CATALA}\`\`\`catala\nchamp d'application CalculImpôtRevenu:\n\`\`\`\n`
    for (const newline of ['\n', '\r\n']) {
      const schema = extractScopeSchema(source.replaceAll('\n', newline), 'CalculImpôtRevenu')
      expect(schema?.outputs.get('impôt_mis_en_recouvrement')).toBe('argent')
      expect(schema?.enumConstructors.get('Célibataire')).toBe('SituationFamiliale')
    }
  })

  test('extrait le schéma Catala et génère un fichier #[test] valide', () => {
    const schema = extractScopeSchema(SAMPLE_CATALA, 'CalculImpôtRevenu')
    expect(schema).not.toBeNull()
    if (!schema) return
    expect(schema.moduleName).toBe('Noyau_ir')
    expect(schema.inputs.get('revenu_net_imposable')).toBe('argent')
    expect(schema.enumConstructors.has('Célibataire')).toBe(true)

    expect(formatCatalaLiteral('25 000 €', 'argent', schema.enumConstructors, 'Noyau_ir')).toBe('25000€')
    expect(formatCatalaLiteral(1, 'décimal', schema.enumConstructors, 'Noyau_ir')).toBe('1,0')
    expect(formatCatalaLiteral(false, 'booléen', schema.enumConstructors, 'Noyau_ir')).toBe('faux')
    expect(
      formatCatalaLiteral('Célibataire', 'SituationFamiliale', schema.enumConstructors, 'Noyau_ir'),
    ).toBe('Noyau_ir.SituationFamiliale.Célibataire')

    const { cases } = validateOracleCases([VALID_CASE], 'test.yaml')
    const catala = generateOracleCatalaFile(schema, cases)
    expect(catala).toContain('> Usage de Noyau_ir')
    expect(catala).toContain('#[test]')
    expect(catala).toContain("déclaration champ d'application TestOracle_openfisca_ir_celibataire_25000:")
    expect(catala).toContain(
      'définition c.situation_familiale égal à Noyau_ir.SituationFamiliale.Célibataire',
    )
    expect(catala).toContain('assertion c.nombre_de_parts = 1,0')
    expect(catala).toContain('assertion c.impôt_mis_en_recouvrement = 1281€')
  })

  test('valide et génère les types composites Catala (listes, structures, optionnels, énumérations à contenu, durées)', () => {
    const compositeCatala = `> Usage de Prologue_france

\`\`\`catala
déclaration structure RevenuTest:
  donnée montant contenu argent
  donnée source_française contenu booléen

déclaration énumération DécisionTest:
  -- HorsChamp
  -- DélaiRequis contenu durée

déclaration champ d'application AssietteComposite:
  entrée date_d_application contenu date
  entrée collectivité contenu Prologue_france.CollectivitéTerritoriale
  entrée revenus contenu liste de RevenuTest
  entrée seuil_optionnel contenu optionnel de argent
  résultat revenus_retenus contenu liste de RevenuTest
  résultat décision contenu DécisionTest
  résultat retenu_optionnel contenu optionnel de entier
\`\`\`
`
    const schema = extractScopeSchema(compositeCatala, 'AssietteComposite', 'cgi/composite.catala_fr')
    expect(schema).not.toBeNull()
    if (!schema) return

    const compositeCase = {
      id: 'bofip-composite-001',
      interface: 'AssietteComposite@v1',
      source: {
        kind: 'bofip_example',
        ref: 'BOI-TEST § 1',
        retrieved: '2026-12-02',
        legal_units: ['LEGIARTI000006302200@1979-07-01'],
      },
      author: { handle: 'tester', role: 'oracle', family: 'openai' },
      blind_to: ['cgi/composite.catala_fr'],
      inputs: {
        date_d_application: new Date('2024-12-31T00:00:00Z'),
        collectivité: 'Mayotte',
        revenus: [
          { montant: '7 500 €', source_française: true },
          { montant: '1 500 €', source_française: false },
        ],
        seuil_optionnel: null,
      },
      expected: {
        revenus_retenus: [{ montant: '7 500 €', source_française: true }],
        décision: { DélaiRequis: '1 an + 3 mois' },
        retenu_optionnel: { Présent: 42 },
      },
    }
    const res = validateOracleCases([compositeCase], 'composite.yaml')
    expect(res.errors).toEqual([])
    expect(res.cases).toHaveLength(1)

    const catala = generateOracleCatalaFile(schema, res.cases)
    expect(catala).toContain('> Inclusion: cgi/composite.catala_fr')
    expect(catala).toContain('> Usage de Prologue_france')
    expect(catala).toContain('définition c.date_d_application égal à |2024-12-31|')
    expect(catala).toContain(
      'définition c.collectivité égal à Prologue_france.CollectivitéTerritoriale.Mayotte',
    )
    expect(catala).toContain(
      'définition c.revenus égal à [RevenuTest { -- montant: 7500€ -- source_française: vrai }; RevenuTest { -- montant: 1500€ -- source_française: faux }]',
    )
    expect(catala).toContain('définition c.seuil_optionnel égal à Absent')
    expect(catala).toContain(
      'assertion c.revenus_retenus = [RevenuTest { -- montant: 7500€ -- source_française: vrai }]',
    )
    expect(catala).toContain('assertion c.décision = (DécisionTest.DélaiRequis contenu ((1 an + 3 mois)))')
    expect(catala).toContain('assertion c.retenu_optionnel = (Présent contenu (42))')

    // Rejette un champ manquant dans une structure et un champ inconnu.
    expect(() => formatCatalaLiteral({ montant: '10 €' }, 'RevenuTest', schema)).toThrow('Champ obligatoire')
    expect(() =>
      formatCatalaLiteral({ montant: '10 €', source_française: true, inconnu: 1 }, 'RevenuTest', schema),
    ).toThrow('Champ inconnu')

    // Accepte une signature publique brute (sans bloc markdown) telle que `context_pack.objective`.
    const rawSig = `Interface publique :\ndéclaration structure RevenuTest:\n  donnée montant contenu argent\ndéclaration champ d'application BareScope:\n  entrée revenus contenu liste de RevenuTest\n  résultat total contenu argent`
    const bare = extractScopeSchema(rawSig, 'BareScope', 'blind-interface')
    expect(bare?.structs?.get('RevenuTest')?.get('montant')).toBe('argent')
  })

  test('gère les conditions (structure et portée), les types parenthésés, les qualificateurs combinés, les alias, le nom court et les composites importés transitifs', () => {
    const typesModB = `> Module TypesB

\`\`\`catala-metadata
déclaration structure Revenu:
donnée brut contenu entier
\`\`\`
`
    const typesModA = `> Module TypesA
> Usage de TypesB en tant que T

\`\`\`catala-metadata
déclaration structure Revenu:
donnée montant contenu argent
condition source_française
donnée détail contenu optionnel de (T.Revenu)

déclaration énumération Statut:
-- Exonéré
-- Plafonné contenu argent
\`\`\`
`
    const typesShort = `> Module TypesShort

\`\`\`catala-metadata
déclaration structure TypesShort:
donnée valeur contenu entier
\`\`\`
`
    const mainSrc = `> Module CalculImport
> Usage de TypesA en tant que T
> Usage de TypesShort

\`\`\`catala-metadata
déclaration champ d'application EvalImport:
entrée résident condition
entrée résultat ajusté contenu argent
entrée résultat confirmé condition
entrée revenus_a contenu liste de (T.Revenu)
entrée court contenu TypesShort
résultat éligible condition
résultat statut contenu (T.Statut)
\`\`\`

\`\`\`catala
champ d'application EvalImport:
  règle éligible sous condition résident et court.valeur >= 0 conséquence rempli
  définition statut égal à T.Statut.Plafonné contenu 100€
\`\`\`
`
    const modules = new Map([
      ['TypesA', extractModuleTypes(typesModA)],
      ['TypesB', extractModuleTypes(typesModB)],
      ['TypesShort', extractModuleTypes(typesShort)],
    ])
    const extracted = extractScopeSchema(mainSrc, 'EvalImport', 'cgi/eval.catala_fr')
    expect(extracted).not.toBeNull()
    if (!extracted) return
    const schema = mergeImportedTypes(extracted, modules)

    const { cases, errors } = validateOracleCases(
      [
        {
          id: 'import-cond-001',
          interface: 'EvalImport@v1',
          module: 'CalculImport',
          source: {
            kind: 'bofip_example',
            ref: 'BOI-IMPORT § 1',
            retrieved: '2026-12-02',
            legal_units: ['LEGIARTI000006302200@1979-07-01'],
          },
          author: { handle: 'tester', role: 'oracle', family: 'openai' },
          blind_to: [],
          inputs: {
            résident: true,
            ajusté: '250 €',
            confirmé: false,
            revenus_a: [{ montant: '500 €', source_française: false, détail: { brut: '9007199254740993' } }],
            court: { valeur: 7 },
          },
          expected: {
            ajusté: '250 €',
            confirmé: false,
            éligible: true,
            statut: { Plafonné: '100 €' },
          },
        },
      ],
      'import.yaml',
    )
    expect(errors).toEqual([])
    const catala = generateOracleCatalaFile(schema, cases)
    expect(catala).toContain('> Usage de TypesA')
    expect(catala).toContain('> Usage de TypesB')
    expect(catala).toContain('> Usage de TypesShort')
    expect(catala).toContain('  règle c.résident rempli')
    expect(catala).toContain('  définition c.ajusté égal à 250€')
    expect(catala).toContain('  règle c.confirmé non rempli')
    expect(catala).toContain(
      '  définition c.revenus_a égal à [TypesA.Revenu { -- montant: 500€ -- source_française: faux -- détail: (Présent contenu (TypesB.Revenu { -- brut: 9007199254740993 })) }]',
    )
    expect(catala).toContain('  définition c.court égal à TypesShort.TypesShort { -- valeur: 7 }')
    expect(catala).toContain('  assertion c.ajusté = 250€')
    expect(catala).toContain('  assertion c.confirmé = faux')
    expect(catala).toContain('  assertion c.éligible = vrai')
    expect(catala).toContain('  assertion c.statut = (TypesA.Statut.Plafonné contenu (100€))')

    // Une déclaration locale garde la priorité sur le nom court du module importé.
    const shadowedSrc = `> Module CalculShadow
> Usage de TypesShort

\`\`\`catala-metadata
déclaration structure TypesShort:
  donnée local_val contenu argent

déclaration champ d'application EvalShadow:
  entrée loc contenu TypesShort
  entrée ext contenu TypesShort.TypesShort
  résultat ok contenu booléen
\`\`\`
`
    const shadowedRaw = extractScopeSchema(shadowedSrc, 'EvalShadow', 'shadow.catala_fr')
    expect(shadowedRaw).not.toBeNull()
    if (!shadowedRaw) return
    const shadowed = mergeImportedTypes(shadowedRaw, modules)
    expect(formatCatalaLiteral({ local_val: '10 €' }, shadowed.inputs.get('loc') ?? '', shadowed)).toBe(
      'CalculShadow.TypesShort { -- local_val: 10€ }',
    )
    expect(formatCatalaLiteral({ valeur: 3 }, shadowed.inputs.get('ext') ?? '', shadowed)).toBe(
      'TypesShort.TypesShort { -- valeur: 3 }',
    )

    // Avec alias (`en tant que S`), le nom court sans préfixe n'est pas exposé.
    const aliasedShortSrc = `> Module CalculAliasShort
> Usage de TypesShort en tant que S

\`\`\`catala-metadata
déclaration champ d'application EvalAliasShort:
  entrée qual contenu S.TypesShort
  entrée nu contenu TypesShort
  résultat ok contenu booléen
\`\`\`
`
    const aliasedShortRaw = extractScopeSchema(aliasedShortSrc, 'EvalAliasShort', 'alias.catala_fr')
    expect(aliasedShortRaw).not.toBeNull()
    if (!aliasedShortRaw) return
    const aliasedShort = mergeImportedTypes(aliasedShortRaw, modules)
    expect(formatCatalaLiteral({ valeur: 4 }, aliasedShort.inputs.get('qual') ?? '', aliasedShort)).toBe(
      'TypesShort.TypesShort { -- valeur: 4 }',
    )
    expect(() =>
      formatCatalaLiteral({ valeur: 4 }, aliasedShort.inputs.get('nu') ?? '', aliasedShort),
    ).toThrow()
  })

  test('préserve les grands entiers fournis en chaîne, refuse les nombres non sûrs et rejette les dates impossibles', () => {
    const empty = new Map<string, string>()
    expect(formatCatalaLiteral('9007199254740993', 'entier', empty)).toBe('9007199254740993')
    expect(formatCatalaLiteral('-9 007 199 254 740 993', 'entier', empty)).toBe('-9007199254740993')
    expect(formatCatalaLiteral('-000', 'entier', empty)).toBe('0')
    expect(formatCatalaLiteral(['9007199254740993'], 'liste de entier', empty)).toBe('[9007199254740993]')
    expect(() => formatCatalaLiteral(9007199254740992, 'entier', empty)).toThrow('guillemets')

    expect(formatCatalaLiteral('2024-02-29', 'date', empty)).toBe('|2024-02-29|')
    expect(() => formatCatalaLiteral('2024-13-01', 'date', empty)).toThrow('Date Catala invalide')
    expect(() => formatCatalaLiteral('2023-02-29', 'date', empty)).toThrow('Date Catala invalide')
    expect(() => formatCatalaLiteral('2024-04-31', 'date', empty)).toThrow('Date Catala invalide')

    const badRetrieved = validateOracleCases(
      [{ ...VALID_CASE, source: { ...VALID_CASE.source, retrieved: '2024-02-30' } }],
      'bad-date.yaml',
    )
    expect(badRetrieved.errors).toHaveLength(1)
  })

  test('résout les types composites implicites de la bibliothèque standard Catala sans directive Usage de', () => {
    const src = `> Module ExerciceCgi36

\`\`\`catala-metadata
déclaration champ d'application EvalExercice:
  entrée exercice contenu Période.Période
  entrée fenetre contenu Période
  entrée mois_debut contenu MoisAnnée.MoisAnnée
  entrée jour_cloture contenu Date.Jour_de_la_semaine
  résultat periode_retenue contenu Période.Période
\`\`\`
`
    const extracted = extractScopeSchema(src, 'EvalExercice', 'cgi/article_36.catala_fr')
    expect(extracted).not.toBeNull()
    if (!extracted) return
    const schema = mergeImportedTypes(extracted, new Map())

    const { cases, errors } = validateOracleCases(
      [
        {
          id: 'stdlib-periode-001',
          interface: 'EvalExercice@v1',
          module: 'ExerciceCgi36',
          source: {
            kind: 'bofip_example',
            ref: 'BOI-BIC-DECLA § 10',
            retrieved: '2026-12-02',
            legal_units: ['LEGIARTI000006302400@2025-01-01'],
          },
          author: { handle: 'tester', role: 'oracle', family: 'openai' },
          blind_to: [],
          inputs: {
            exercice: { début: '2025-01-01', fin: '2025-12-31' },
            fenetre: { début: '2025-06-01', fin: '2025-06-30' },
            mois_debut: { nom_mois: 'Janvier', année: 2025 },
            jour_cloture: 'Mercredi',
          },
          expected: {
            periode_retenue: { début: '2025-01-01', fin: '2025-12-31' },
          },
        },
      ],
      'stdlib.yaml',
    )
    expect(errors).toEqual([])
    const catala = generateOracleCatalaFile(schema, cases)
    expect(catala).not.toContain('> Usage de Période')
    expect(catala).not.toContain('> Usage de MoisAnnée')
    expect(catala).not.toContain('> Usage de Date\n')
    expect(catala).toContain('> Usage de Date_fr')
    expect(catala).toContain('> Usage de Period_fr')
    expect(catala).toContain('> Usage de MonthYear_fr')
    expect(catala).toContain(
      'définition c.exercice égal à Period_fr.Période { -- début: |2025-01-01| -- fin: |2025-12-31| }',
    )
    expect(catala).toContain(
      'définition c.fenetre égal à Period_fr.Période { -- début: |2025-06-01| -- fin: |2025-06-30| }',
    )
    expect(catala).toContain(
      'définition c.mois_debut égal à MonthYear_fr.MoisAnnée { -- nom_mois: Date_fr.Mois.Janvier -- année: 2025 }',
    )
    expect(catala).toContain('définition c.jour_cloture égal à Date_fr.Jour_de_la_semaine.Mercredi')
    expect(catala).toContain(
      'assertion c.periode_retenue = Period_fr.Période { -- début: |2025-01-01| -- fin: |2025-12-31| }',
    )

    // Un module testé nommé `Date` ne masque pas `MoisAnnée.nom_mois` grâce à `Date_fr.Mois`.
    const modNamedDate = `> Module Date

\`\`\`catala-metadata
déclaration champ d'application EvalDate:
  entrée ma contenu MoisAnnée.MoisAnnée
  résultat annee contenu entier
\`\`\`
`
    const dateSchemaRaw = extractScopeSchema(modNamedDate, 'EvalDate', 'Date.catala_fr')
    expect(dateSchemaRaw).not.toBeNull()
    if (!dateSchemaRaw) return
    const dateSchema = mergeImportedTypes(dateSchemaRaw, new Map())
    const baseCase = cases[0]
    expect(baseCase).toBeDefined()
    if (!baseCase) return
    const dateTest = generateOracleCatalaFile(dateSchema, [
      {
        ...baseCase,
        id: 'date-mod-001',
        interface: 'EvalDate@v1',
        module: 'Date',
        inputs: { ma: { nom_mois: 'Janvier', année: 2025 } },
        expected: { annee: 2025 },
      },
    ])
    expect(dateTest).toContain('> Usage de Date\n> Usage de Date_fr\n> Usage de MonthYear_fr')
    expect(dateTest).toContain(
      'définition c.ma égal à MonthYear_fr.MoisAnnée { -- nom_mois: Date_fr.Mois.Janvier -- année: 2025 }',
    )

    // Un module `Date` explicitement importé du corpus a priorité dans le module qui l'importe,
    // tandis qu'un module voisin sans import `Date` continue à résoudre `Date.Mois` vers `Date_fr.Mois`.
    const corpusDateMod = `> Module Date

\`\`\`catala-metadata
déclaration énumération Mois:
  -- Premier
  -- Second
\`\`\`
`
    const typesUsingStdDate = `> Module TypesStdDate

\`\`\`catala-metadata
déclaration structure InfoStd:
  donnée mois_std contenu Date.Mois
\`\`\`
`
    const usingCorpusDate = `> Module CalculDateCorpus
> Usage de TypesStdDate
> Usage de Date

\`\`\`catala-metadata
déclaration champ d'application EvalCorpusDate:
  entrée m contenu Date.Mois
  entrée info contenu TypesStdDate.InfoStd
  résultat ok contenu booléen
\`\`\`
`
    const corpusDateRaw = extractScopeSchema(usingCorpusDate, 'EvalCorpusDate', 'calc.catala_fr')
    expect(corpusDateRaw).not.toBeNull()
    if (!corpusDateRaw) return
    const corpusDateSchema = mergeImportedTypes(
      corpusDateRaw,
      new Map([
        ['Date', extractModuleTypes(corpusDateMod)],
        ['TypesStdDate', extractModuleTypes(typesUsingStdDate)],
      ]),
    )
    expect(formatCatalaLiteral('Premier', corpusDateSchema.inputs.get('m') ?? '', corpusDateSchema)).toBe(
      'Date.Mois.Premier',
    )
    expect(() =>
      formatCatalaLiteral('Janvier', corpusDateSchema.inputs.get('m') ?? '', corpusDateSchema),
    ).toThrow('Variante inconnue')
    expect(
      formatCatalaLiteral(
        { mois_std: 'Janvier' },
        corpusDateSchema.inputs.get('info') ?? '',
        corpusDateSchema,
      ),
    ).toBe('TypesStdDate.InfoStd { -- mois_std: Date_fr.Mois.Janvier }')

    // Un import transitif explicite du module corpus `Date` (via `TypesCorpusDate`) est conservé en en-tête généré.
    const typesUsingCorpusDate = `> Module TypesCorpusDate
> Usage de Date

\`\`\`catala-metadata
déclaration structure InfoCorpus:
  donnée mois_corpus contenu Date.Mois
\`\`\`
`
    const transitiveCorpusDateSrc = `> Module CalculTransDate
> Usage de TypesCorpusDate

\`\`\`catala-metadata
déclaration champ d'application EvalTransDate:
  entrée info contenu TypesCorpusDate.InfoCorpus
  résultat ok contenu booléen
\`\`\`
`
    const transRaw = extractScopeSchema(transitiveCorpusDateSrc, 'EvalTransDate', 'trans.catala_fr')
    expect(transRaw).not.toBeNull()
    if (!transRaw) return
    const transSchema = mergeImportedTypes(
      transRaw,
      new Map([
        ['Date', extractModuleTypes(corpusDateMod)],
        ['TypesCorpusDate', extractModuleTypes(typesUsingCorpusDate)],
      ]),
    )
    const transTest = generateOracleCatalaFile(transSchema, [
      {
        ...baseCase,
        id: 'trans-date-001',
        interface: 'EvalTransDate@v1',
        module: 'CalculTransDate',
        inputs: { info: { mois_corpus: 'Premier' } },
        expected: { ok: true },
      },
    ])
    expect(transTest).toContain('> Usage de TypesCorpusDate')
    expect(transTest).toContain('> Usage de Date')
    expect(transTest).toContain('TypesCorpusDate.InfoCorpus { -- mois_corpus: Date.Mois.Premier }')

    // Sans import explicite de `Date`, `Date.Mois` se résout vers `Date_fr.Mois`.
    const stdDateSrc = `> Module CalculDateStd

\`\`\`catala-metadata
déclaration champ d'application EvalStdDate:
  entrée m contenu Date.Mois
  résultat ok contenu booléen
\`\`\`
`
    const stdDateRaw = extractScopeSchema(stdDateSrc, 'EvalStdDate', 'std.catala_fr')
    expect(stdDateRaw).not.toBeNull()
    if (!stdDateRaw) return
    const stdDateSchema = mergeImportedTypes(stdDateRaw, new Map())
    expect(formatCatalaLiteral('Janvier', stdDateSchema.inputs.get('m') ?? '', stdDateSchema)).toBe(
      'Date_fr.Mois.Janvier',
    )

    // Une déclaration locale nommée `Période` garde la priorité sur le nom court de la bibliothèque standard.
    const localShadowSrc = `> Module LocalPeriode

\`\`\`catala-metadata
déclaration structure Période:
  donnée libelle contenu entier

déclaration champ d'application EvalLocal:
  entrée loc contenu Période
  entrée std contenu Période.Période
  résultat ok contenu booléen
\`\`\`
`
    const localShadowRaw = extractScopeSchema(localShadowSrc, 'EvalLocal', 'local.catala_fr')
    expect(localShadowRaw).not.toBeNull()
    if (!localShadowRaw) return
    const localShadow = mergeImportedTypes(localShadowRaw, new Map())
    expect(formatCatalaLiteral({ libelle: 1 }, localShadow.inputs.get('loc') ?? '', localShadow)).toBe(
      'LocalPeriode.Période { -- libelle: 1 }',
    )
    expect(
      formatCatalaLiteral(
        { début: '2025-01-01', fin: '2025-12-31' },
        localShadow.inputs.get('std') ?? '',
        localShadow,
      ),
    ).toBe('Period_fr.Période { -- début: |2025-01-01| -- fin: |2025-12-31| }')

    // Avec `> Usage de Date en tant que D`, `Date.Mois` reste le type standard (`Date_fr.Mois`)
    // tandis que `D.Mois` résout vers le module corpus `Date`.
    const aliasedCorpusDateSrc = `> Module CalculAliasDate
> Usage de Date en tant que D

\`\`\`catala-metadata
déclaration champ d'application EvalAliasDate:
  entrée corpus_m contenu D.Mois
  entrée std_m contenu Date.Mois
  résultat ok contenu booléen
\`\`\`
`
    const aliasedDateRaw = extractScopeSchema(aliasedCorpusDateSrc, 'EvalAliasDate', 'alias-date.catala_fr')
    expect(aliasedDateRaw).not.toBeNull()
    if (!aliasedDateRaw) return
    const aliasedDateSchema = mergeImportedTypes(
      aliasedDateRaw,
      new Map([['Date', extractModuleTypes(corpusDateMod)]]),
    )
    expect(
      formatCatalaLiteral('Premier', aliasedDateSchema.inputs.get('corpus_m') ?? '', aliasedDateSchema),
    ).toBe('Date.Mois.Premier')
    expect(
      formatCatalaLiteral('Janvier', aliasedDateSchema.inputs.get('std_m') ?? '', aliasedDateSchema),
    ).toBe('Date_fr.Mois.Janvier')

    // Un alias nommé `Period_fr` n'empêche pas le formatage de `Période.Période` (`Period_fr.Période`).
    const autresMod = `> Module AutresTypes

\`\`\`catala-metadata
déclaration structure Autre:
  donnée x contenu entier
\`\`\`
`
    const aliasRuntimeSrc = `> Module CalculAliasRuntime
> Usage de AutresTypes en tant que Period_fr

\`\`\`catala-metadata
déclaration champ d'application EvalAliasRuntime:
  entrée p contenu Période.Période
  entrée a contenu Period_fr.Autre
  résultat ok contenu booléen
\`\`\`
`
    const aliasRuntimeRaw = extractScopeSchema(aliasRuntimeSrc, 'EvalAliasRuntime', 'alias-rt.catala_fr')
    expect(aliasRuntimeRaw).not.toBeNull()
    if (!aliasRuntimeRaw) return
    const aliasRuntimeSchema = mergeImportedTypes(
      aliasRuntimeRaw,
      new Map([['AutresTypes', extractModuleTypes(autresMod)]]),
    )
    expect(
      formatCatalaLiteral(
        { début: '2025-01-01', fin: '2025-12-31' },
        aliasRuntimeSchema.inputs.get('p') ?? '',
        aliasRuntimeSchema,
      ),
    ).toBe('Period_fr.Période { -- début: |2025-01-01| -- fin: |2025-12-31| }')
    expect(formatCatalaLiteral({ x: 9 }, aliasRuntimeSchema.inputs.get('a') ?? '', aliasRuntimeSchema)).toBe(
      'AutresTypes.Autre { -- x: 9 }',
    )
  })

  test('reconnaît les déclarations multi-lignes, les alias accentués et la version d’interface déclarée', () => {
    const typesMod = `> Module Types

\`\`\`catala-metadata
déclaration structure Revenu:
  donnée montant contenu
    argent
  condition
    source_française
\`\`\`
`
    const multiSrc = `> Module CalculMulti
> Usage de Types en tant que Réf

Interface \`EvalMulti@v2\`.

\`\`\`catala-metadata
déclaration énumération ChoixMulti:
  -- Vide
  -- Montant contenu
    argent

déclaration champ d'application EvalMulti:
  entrée revenus contenu
    liste de Réf.Revenu
  entrée actif
    condition
  interne brouillon contenu
    argent
  résultat choix contenu
    ChoixMulti
\`\`\`
`
    const extracted = extractScopeSchema(multiSrc, 'EvalMulti', 'multi.catala_fr')
    expect(extracted).not.toBeNull()
    if (!extracted) return
    expect(extracted.interfaceId).toBe('EvalMulti@v2')
    expect(extracted.inputs.get('revenus')).toBe('liste de Types.Revenu')
    expect(extracted.conditionInputs?.has('actif')).toBe(true)
    expect(extracted.inputs.has('brouillon')).toBe(false)
    expect(extracted.outputs.get('choix')).toBe('ChoixMulti')
    const schema = mergeImportedTypes(extracted, new Map([['Types', extractModuleTypes(typesMod)]]))
    expect(
      formatCatalaLiteral(
        [{ montant: '100 €', source_française: true }],
        schema.inputs.get('revenus') ?? '',
        schema,
      ),
    ).toBe('[Types.Revenu { -- montant: 100€ -- source_française: vrai }]')
    expect(formatCatalaLiteral({ Montant: '50 €' }, schema.outputs.get('choix') ?? '', schema)).toBe(
      '(CalculMulti.ChoixMulti.Montant contenu (50€))',
    )

    // Ignore les directives d'exemple dans les blocs ```text, conserve les états de condition,
    // et ignore une mention libre de version dans la prose hors citation `Interface \`Nom@vN\``.
    const fencedAndStatesSrc = `> Module CalculEtats

Note historique : ancien prototype EvalEtats@v2 abandonné.

\`\`\`text
> Usage de Types en tant que Date
\`\`\`

\`\`\`catala-metadata
déclaration champ d'application EvalEtats:
  entrée actif condition état initial état final
  entrée mois contenu Date.Mois
  résultat ok condition
\`\`\`
`
    const statesSchema = extractScopeSchema(fencedAndStatesSrc, 'EvalEtats', 'etats.catala_fr')
    expect(statesSchema).not.toBeNull()
    if (!statesSchema) return
    expect(statesSchema.interfaceId).toBe('EvalEtats@v1')
    expect(extractDeclaredInterfaceId('```text\nInterface `EvalEtats@v2`\n```\n', 'EvalEtats')).toBe(
      'EvalEtats@v1',
    )
    expect(extractDeclaredInterfaceId('Interface `EvalEtats@v2`.\n', 'EvalEtats')).toBe('EvalEtats@v2')
    expect(statesSchema.usedModules).toEqual([])
    expect(statesSchema.conditionInputs?.has('actif')).toBe(true)
    expect(statesSchema.inputs.get('mois')).toBe('Date_fr.Mois')
    const statesCatala = generateOracleCatalaFile(statesSchema, [
      {
        ...VALID_CASE,
        source: { ...VALID_CASE.source, kind: 'openfisca_test' },
        id: 'etats-001',
        interface: 'EvalEtats@v1',
        module: 'CalculEtats',
        inputs: { actif: true, mois: 'Janvier' },
        expected: { ok: true },
      },
    ])
    expect(statesCatala).toContain('  règle c.actif rempli')
    expect(statesCatala).toContain('  définition c.mois égal à Date_fr.Mois.Janvier')
  })
})
