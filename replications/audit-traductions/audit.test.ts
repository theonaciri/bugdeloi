import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeLegalText, sha256Hex } from '../../packages/core/src/legi.ts'
import { comparer, INACCESSIBLE } from './comparer.ts'
import { constantesAbsentes, nombresEnLettres } from './constantes.ts'
import { type Classe, controler, type Fiches, finAnnoncee } from './controles.ts'
import { csv } from './csv.ts'
import { lire } from './lecture.ts'
import { lireArticleXml, lireSource, ordonner } from './legi.ts'
import {
  deserialiser,
  lirePopulation,
  lireTirage,
  serialiser,
  TAILLE,
  tirer,
  titres,
  trier,
} from './tirer.ts'

const ID = 'LEGIARTI000000000001'
const TEXTE =
  'Est puni d’une amende de 3 750 € le fait de vendre au-delà de six mois. La récidive double ce montant.'

const traduction = (texte = TEXTE, montant = '3 750 €') => `#### Article L10-1|${ID}

${texte}

Interface \`TestL10_1@v1\`. Version applicable à compter du 2010-01-01, sans date de fin connue.

\`\`\`catala
déclaration champ d'application RegleL10_1:
  entrée date_d_application contenu date
  entrée vente contenu booléen
  résultat amende contenu argent

champ d'application RegleL10_1:
  # Article L10-1, première phrase.
  assertion date_d_application >= |2010-01-01|
  définition amende égal à si vente alors ${montant} sinon 0 €
\`\`\`
`

const xml = (contenu = `<p>${TEXTE.replace('€', '&#8364;')}</p>`, champs: Record<string, string> = {}) => {
  const c = { ID, NUM: 'L10-1', ETAT: 'VIGUEUR', DATE_DEBUT: '2010-01-01', DATE_FIN: '2999-01-01', ...champs }
  return `<?xml version="1.0" encoding="UTF-8"?>
<ARTICLE><META><META_COMMUN><ID>${c.ID}</ID></META_COMMUN><META_SPEC><META_ARTICLE><NUM>${c.NUM}</NUM>
<ETAT>${c.ETAT}</ETAT><DATE_DEBUT>${c.DATE_DEBUT}</DATE_DEBUT><DATE_FIN>${c.DATE_FIN}</DATE_FIN></META_ARTICLE></META_SPEC></META>
<BLOC_TEXTUEL><CONTENU>${contenu.replace('&#8364;', '€')}</CONTENU></BLOC_TEXTUEL><NOTA><CONTENU>Note.</CONTENU></NOTA></ARTICLE>`
}

const documents = (source: string) => {
  const article = lireArticleXml(source, 'fixture.xml')
  return new Map([[article.id, new Map([['chemin', article]])]])
}
const unite = { legiarti: ID, fichier: 'corpus/x.catala_fr' }

describe('tirage', () => {
  const fige = lireTirage()
  const population = deserialiser(lirePopulation())

  test('se refait à l’identique depuis la population figée', () => {
    expect(sha256Hex(lirePopulation())).toBe(fige.population.sha256)
    expect(population).toHaveLength(fige.population.taille)
    expect(serialiser(trier(population))).toBe(lirePopulation())
    expect(tirer(population, fige.graine)).toEqual(
      fige.tires.map(({ legiarti, fichier }) => ({ legiarti, fichier })),
    )
    expect(new Set(fige.tires.map((u) => u.legiarti)).size).toBe(TAILLE)
    expect(fige.graine).toBe(fige.commit)
  })

  test('change avec la graine, pas avec l’ordre de la population', () => {
    expect(tirer([...population].reverse(), fige.graine)).toEqual(tirer(population, fige.graine))
    expect(tirer(population, `${fige.graine}0`)).not.toEqual(tirer(population, fige.graine))
  })

  test('compte un article par titre, et rien sans bloc Catala', () => {
    expect(titres(`${traduction()}\n#### Article L10-2|LEGIARTI000000000002\n`)).toHaveLength(2)
    expect(titres(`#### Article L10-2|LEGIARTI000000000002\n\nTexte.`)).toEqual([])
  })
})

describe('comparaison à LEGI', () => {
  test('sans source, abstention explicite et aucune empreinte LEGI', () => {
    const l = comparer(unite, traduction(), null)
    expect(l).toMatchObject({ verdict: 'abstention', motif: INACCESSIBLE, sha256_legi: '' })
    expect(l.sha256_traduction).toBe(sha256Hex(normalizeLegalText(TEXTE)))
  })

  test('texte identique après normalisation', () => {
    const l = comparer(unite, traduction(), documents(xml()))
    expect(l).toMatchObject({ verdict: 'texte conforme', motif: '', etat_legi: 'VIGUEUR' })
    expect(l.sha256_legi).toBe(l.sha256_traduction)
  })

  test('une constante modifiée dans le texte cité est un écart montré', () => {
    const l = comparer(unite, traduction(TEXTE.replace('3 750', '3 570')), documents(xml()))
    expect(l.verdict).toBe('écart')
    expect(l.ecart_traduction).toContain('amende de 3 570 €')
    expect(l.ecart_legi).toContain('amende de 3 750 €')
  })

  test('une constante modifiée dans le code seul est signalée, sans changer le verdict du texte', () => {
    const l = comparer(unite, traduction(TEXTE, '3 850 €'), documents(xml()))
    expect(l.verdict).toBe('texte conforme')
    expect(l.a_lire).toContain('3 850')
    expect(comparer(unite, traduction(), documents(xml())).a_lire).toBe('')
  })

  test('un texte tronqué dans la traduction ou dans LEGI est un écart', () => {
    const court = TEXTE.slice(0, TEXTE.indexOf(' La récidive'))
    const depot = comparer(unite, traduction(court), documents(xml()))
    expect(depot).toMatchObject({ verdict: 'écart' })
    expect(depot.ecart_traduction).toEndWith('[fin du texte]')
    const legi = comparer(unite, traduction(), documents(xml(`<p>${court}</p>`)))
    expect(legi.verdict).toBe('écart')
    expect(legi.ecart_legi).toEndWith('[fin du texte]')
  })

  test('date de début ou numéro différents', () => {
    const date = comparer(unite, traduction(), documents(xml(undefined, { DATE_DEBUT: '2011-01-01' })))
    expect(date).toMatchObject({ verdict: 'écart', motif: 'date de début différente' })
    expect(comparer(unite, traduction(), documents(xml(undefined, { NUM: 'L10-2' }))).verdict).toBe('écart')
    expect(comparer(unite, traduction(), documents(xml(undefined, { NUM: 'L. 10-1' }))).verdict).toBe(
      'texte conforme',
    )
  })

  test('article absent, texte vide ou documents contradictoires : abstention', () => {
    expect(comparer(unite, traduction(), new Map()).motif).toContain('absent')
    expect(comparer(unite, traduction(), documents(xml(''))).verdict).toBe('abstention')
    const deux = documents(xml())
    deux.get(ID)?.set('autre', lireArticleXml(xml('<p>Autre.</p>'), 'b'))
    expect(comparer(unite, traduction(), deux).motif).toContain('deux documents')
  })

  test('module de plusieurs articles : le texte LEGI entier ouvre le passage, prose à la suite', () => {
    const module = `${traduction()}\n#### Article L10-2|LEGIARTI000000000002\n\nAutre texte. Hors périmètre : rien.\n`
    const autre = { legiarti: 'LEGIARTI000000000002', fichier: 'corpus/x.catala_fr' }
    const legi = (t: string) => documents(xml(t, { ID: autre.legiarti, NUM: 'L10-2' }))
    expect(comparer(autre, module, legi('<p>Autre texte.</p>'))).toMatchObject({
      verdict: 'début non établi',
      ecart_legi: '',
    })
    expect(comparer(autre, module, legi('<p>Autre texte modifié.</p>')).verdict).toBe('écart')
  })

  test('une fin de version datée et non assertée est à lire', () => {
    const l = comparer(unite, traduction(), documents(xml(undefined, { DATE_FIN: '2027-01-01' })))
    expect(l).toMatchObject({ verdict: 'texte conforme', a_lire: 'fin de version 2027-01-01 non assertée' })
  })

  test('un XML tronqué est refusé', () => {
    expect(() => lireArticleXml(xml().slice(0, 420), 'x')).toThrow()
  })
})

describe('archives', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'bdl-audit-'))
  afterAll(() => rmSync(dossier, { recursive: true, force: true }))
  const racine =
    'legi/global/code_et_TNC_en_vigueur/code_en_vigueur/LEGI/TEXT/00/LEGITEXT000000000001/article'
  const ecrire = async (nom: string, fichiers: Record<string, string>) =>
    Bun.write(join(dossier, nom), Bun.gzipSync(await new Bun.Archive(fichiers).bytes()))

  test('ordre : dernier stock, puis incréments postérieurs', () => {
    expect(
      ordonner([
        'LEGI_20260103-000000.tar.gz',
        'Freemium_legi_global_20250101-000000.tar.gz',
        'LEGI_20260101-000000.tar.gz',
        'Freemium_legi_global_20260102-000000.tar.gz',
        'LEGI_20260104-000000.tar.gz',
      ]),
    ).toEqual([
      'Freemium_legi_global_20260102-000000.tar.gz',
      'LEGI_20260103-000000.tar.gz',
      'LEGI_20260104-000000.tar.gz',
    ])
    expect(() => ordonner(['autre.tar.gz'])).toThrow()
  })

  test('un incrément remplace le stock, un retrait efface le document', async () => {
    const retire = 'LEGIARTI000000000002'
    await ecrire('Freemium_legi_global_20260101-000000.tar.gz', {
      [`20260101-000000/${racine}/${ID}.xml`]: xml('<p>Ancien.</p>'),
      [`20260101-000000/${racine}/${retire}.xml`]: xml('<p>Retiré.</p>', { ID: retire }),
      [`20260101-000000/${racine}/LEGIARTI000000000003.xml`]: 'illisible mais non demandé',
    })
    await ecrire('LEGI_20260102-000000.tar.gz', {
      [`20260102-000000/${racine}/${ID}.xml`]: xml(),
      '20260102-000000/liste_suppression_legi.dat': `${racine}/${retire}\n`,
    })
    const source = await lireSource(dossier, [ID, retire])
    expect(source.lectures).toHaveLength(2)
    expect(comparer(unite, traduction(), source.documents)).toMatchObject({
      verdict: 'texte conforme',
      provenance_legi: 'LEGI_20260102-000000.tar.gz',
    })
    expect(source.documents.get(retire)?.size).toBe(0)
  })

  test('un dossier de XML suffit', async () => {
    const xmls = join(dossier, 'xml')
    mkdirSync(xmls)
    writeFileSync(join(xmls, `${ID}.xml`), xml())
    const source = await lireSource(xmls, [ID])
    expect(comparer(unite, traduction(), source.documents).verdict).toBe('texte conforme')
  })
})

describe('contrôles hors LEGI', () => {
  const fiche = (texte = TEXTE, version = 'version du 2010-01-01') => `# Article L10-1

Source LEGI, ${version}.

Empreinte normalisée SHA-256 \`${sha256Hex(normalizeLegalText(TEXTE))}\`.

> ${texte}

## Interface proposée

\`TestL10_1@v1\`

\`\`\`catala
déclaration champ d'application Regle:
  entrée date_d_application contenu date
  entrée vente contenu booléen
  entrée récidive contenu booléen
  résultat infraction_constituée contenu booléen
  résultat amende contenu argent
\`\`\`
`
  const source = (regles: string, essais: string, prose = '') => `#### Article L10-1|${ID}

${TEXTE}

Interface \`TestL10_1@v1\`.${prose}

\`\`\`catala
déclaration champ d'application Regle:
  entrée date_d_application contenu date
  entrée vente contenu booléen
  entrée récidive contenu booléen
  résultat infraction_constituée contenu booléen
  résultat amende contenu argent

champ d'application Regle:
${regles}

#[test]
déclaration champ d'application TestRegle:
  a champ d'application Regle
  b champ d'application Regle

champ d'application TestRegle:
${essais}
\`\`\`
`
  const REGLES = `  assertion date_d_application >= |2010-01-01|
  définition infraction_constituée égal à vente
  définition amende égal à si vente et récidive alors 3 750 € * 2,0 sinon 0 €`
  const ESSAIS = `  définition a.vente égal à vrai
  définition a.récidive égal à vrai
  définition b.vente égal à faux
  définition b.récidive égal à faux
  assertion a.amende = 7 500 €
  assertion a.infraction_constituée
  assertion non b.infraction_constituée`
  const classes = (s: string, f = fiche(), autres: number[] = []): Classe[] => {
    const fiches: Fiches = { versions: () => [1, ...autres], lire: () => f }
    return [...new Set(controler(s, lire(s), fiches).map((c) => c.classe))].sort()
  }

  test('cas de référence : seules les conventions pénales sont relevées', () => {
    expect(classes(source(REGLES, ESSAIS))).toEqual(['conclusion_penale', 'zero_hors_champ'])
  })

  const cas: [Classe, string, string?, number[]?][] = [
    ['entree_inutilisee', source(REGLES.replace('vente et récidive', 'vente'), ESSAIS)],
    [
      'entree_jamais_variee',
      source(REGLES, ESSAIS.replace('b.récidive égal à faux', 'b.récidive égal à vrai')),
    ],
    ['sortie_non_essayee', source(REGLES, ESSAIS.replace('assertion a.amende = 7 500 €', ''))],
    ['booleen_un_seul_cote', source(REGLES, ESSAIS.replace('assertion non b.infraction_constituée', ''))],
    ['constante_absente', source(REGLES.replace('3 750', '3 850'), ESSAIS)],
    ['borne_debut', source(REGLES.replace('2010', '2011'), ESSAIS)],
    [
      'borne_fin',
      source(REGLES, ESSAIS),
      fiche(TEXTE, 'version applicable du 2010-01-01 (fin le 2027-01-01 exclu)'),
    ],
    ['texte_different_fiche', source(REGLES, ESSAIS).replace('six mois', 'dix mois')],
    ['empreinte_fiche', source(REGLES, ESSAIS), fiche(TEXTE.replace('six', 'dix'))],
    [
      'interface_differente',
      source(REGLES, ESSAIS).replace('récidive contenu booléen', 'récidive contenu entier'),
    ],
    ['fiche_plus_recente', source(REGLES, ESSAIS), fiche(), [2]],
    ['residu_agent', source(REGLES, ESSAIS, '\n\nJe n’ai pas compilé ce fichier.')],
    ['essai_sans_assertion', source(REGLES, ESSAIS.replace(/ {2}assertion.*/g, ''))],
    ['autre_legiarti', source(`  # Source : LEGIARTI000000000009\n${REGLES}`, ESSAIS)],
  ]
  for (const [classe, texte, f, autres] of cas)
    test(`${classe} est relevé`, () => {
      expect(classes(texte, f, autres)).toContain(classe)
    })

  test('une date de fin assertée ou sans fin n’est pas relevée', () => {
    const f = fiche(TEXTE, 'version applicable du 2010-01-01 (fin le 2027-01-01 exclu)')
    const regles = `${REGLES}\n  assertion date_d_application < |2027-01-01|`
    expect(classes(source(regles, ESSAIS), f)).not.toContain('borne_fin')
    // Une autre date, ou une comparaison hors assertion, n'est pas la fin annoncée.
    expect(classes(source(regles.replace('< |2027', '< |2099'), ESSAIS), f)).toContain('borne_fin')
    const comparee = `${REGLES}\n  définition ancien égal à date_d_application < |2027-01-01|`
    expect(classes(source(comparee, ESSAIS), f)).toContain('borne_fin')
    expect(finAnnoncee('version applicable du 2010-01-01 au 2999-01-01')).toBeNull()
    expect(finAnnoncee('Version applicable du 31 mars 2001 inclus au 1er janvier 2027 exclu')).toBe(
      '2027-01-01',
    )
  })
})

test('nombres en lettres et conversions admises', () => {
  expect(nombresEnLettres('quatre-vingt-dix jours')).toContain(90)
  expect(nombresEnLettres('deux cent cinquante mille euros')).toContain(250_000)
  const absentes = (code: string, texte: string) =>
    constantesAbsentes([{ n: 1, brut: code, code }], texte).map((c) => c.valeur)
  expect(absentes('x <= 24 mois', 'dans les deux ans')).toEqual([])
  expect(absentes('x * 0,05', 'une amende de 5 %')).toEqual([])
  expect(absentes('x > 18,75', 'ne peut excéder 18, 75 mètres')).toEqual([])
  expect(absentes('x < 548 jour', 'depuis moins de dix-huit mois')).toEqual(['548'])
  expect(absentes('d >= |2010-03-15|', 'texte sans date')).toEqual([])
})

test('CSV : guillemets, virgules et retours à la ligne', () => {
  expect(csv(['a', 'b'], [['x,y', 'dit "z"\n']])).toBe('a,b\n"x,y","dit ""z""\n"\n')
})
