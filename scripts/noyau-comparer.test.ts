import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { sha256Hex } from '../packages/core/src/legi.ts'
import type { Certificat } from '../packages/noyau/src/certificat.ts'
import type { Unite } from '../packages/noyau/src/ir.ts'
import {
  comparer,
  comparerConstantes,
  constantes,
  constantesDuCertificat,
  type Fiche,
  produire,
  sansTests,
  section,
} from './noyau-comparer.ts'

// Textes fictifs : aucun n'est du droit.
const ID = 'LEGIARTI000000000001'
const TEXTE = 'Le montant fictif est fixé à 120 euros.'
const certificat = (valeur: number, unite: Unite) =>
  ({
    article: {
      legiarti: ID,
      num: 'D0',
      date_debut: '2016-07-01',
      date_fin: null,
      code: 'LEGITEXT000006069565',
      text_sha256: sha256Hex(TEXTE),
    },
    representation: { primitives: [{ genre: 'valeur_fixée', mesure: { valeur, unite } }] },
  }) as unknown as Certificat
const traduction = (corps: string, texte = TEXTE) => [
  {
    chemin: 'corpus/x.catala_fr',
    contenu: `#### Article D0|${ID}

${texte}

Interface \`X@v1\`.

\`\`\`catala
# 999 € en commentaire
champ d'application X:
  assertion date_d_application >= |2016-07-01|
  ${corps}

#[test]
déclaration champ d'application TestX:
  cas champ d'application X

champ d'application TestX:
  assertion cas.montant = 777 €
\`\`\`

#### Article D1|LEGIARTI000000000002

\`\`\`catala
champ d'application Y:
  définition z égal à 555 €
\`\`\`
`,
  },
]
const juger = (corps: string, valeur = 12_000, unite: Unite = 'centime') =>
  comparer(certificat(valeur, unite), [], traduction(corps))

describe('constantes', () => {
  test('lit les unités de Catala, pas les dates ni les noms', () => {
    expect(
      constantes(
        'assertion date_d_application >= |2016-07-01| et x_D213_1 et 3 000 € et 120,50 € et 5 % et 15 jour et 6 mois et 60',
        ['2016-07-01'],
      ),
    ).toEqual([
      { valeur: 300_000, unite: 'centime' },
      { valeur: 12_050, unite: 'centime' },
      { valeur: 50_000, unite: 'millionième' },
      { valeur: 15, unite: 'jour' },
      { valeur: 6, unite: 'mois' },
      { valeur: 60, unite: 'entier' },
    ])
  })
  test('ignore les essais, les commentaires et les autres articles', () => {
    const s = section(traduction('définition montant égal à 120 €')[0]?.contenu ?? '', ID)
    expect(constantes(sansTests(s?.code ?? ''), ['2016-07-01'])).toEqual([
      { valeur: 12_000, unite: 'centime' },
    ])
  })
  test('un nombre nu n’établit pas une durée', () => {
    const r = comparerConstantes([{ valeur: 5, unite: 'an' }], [{ valeur: 60, unite: 'entier' }])
    expect(r.unite_non_etablie).toEqual([{ valeur: 5, unite: 'an' }])
    expect(r.en_plus).toEqual([{ valeur: 60, unite: 'entier' }])
  })
})

describe('verdicts', () => {
  test('valeurs identiques', () => {
    expect(juger('définition montant égal à 120,00 €')?.verdict).toBe('valeurs_identiques')
  })
  test('valeur absente', () => {
    const r = juger('définition montant égal à 130 €')
    expect(r?.verdict).toBe('valeur_absente_de_l_ancienne')
    expect(r?.en_plus_dans_l_ancienne).toEqual([{ valeur: 13_000, unite: 'centime' }])
  })
  test('constante en plus', () => {
    expect(juger('définition montant égal à 120 € + 3 €')?.verdict).toBe('constante_en_plus_dans_l_ancienne')
  })
  test('tout littéral de plus compte, 0 et 1 compris', () => {
    for (const ajout of ['0,01 €', '1 jour', '0 €', '0', '1'])
      expect(juger(`définition montant égal à 120 € + ${ajout}`)?.verdict).toBe(
        'constante_en_plus_dans_l_ancienne',
      )
  })
  test('une branche à zéro n’est pas un accord', () => {
    const r = juger('définition montant égal à si admissible alors 120 € sinon 0 €')
    expect(r?.verdict).toBe('constante_en_plus_dans_l_ancienne')
    expect(r?.en_plus_dans_l_ancienne).toEqual([{ valeur: 0, unite: 'centime' }])
  })
  test('un sous-titre ne termine pas la section, quel que soit son rang', () => {
    for (const titre of ['## Exception', '### Exception', '##### Exception']) {
      const t = traduction('définition montant égal à 120 €')
      const contenu = (t[0]?.contenu ?? '').replace(
        '#### Article D1|',
        `${titre}\n\n\`\`\`catala\nchamp d'application X:\n  définition plafond égal à 35 €\n\`\`\`\n\n#### Article D1|`,
      )
      const r = comparer(certificat(12_000, 'centime'), [], [{ chemin: 'x', contenu }])
      expect(r?.en_plus_dans_l_ancienne).toEqual([{ valeur: 3500, unite: 'centime' }])
    }
  })
  test('seule la borne de version écarte une date ; un fichier inclus n’est pas un accord', () => {
    const r = juger('définition montant égal à si d < |2020-01-01| alors 120 € sinon 120 €')
    expect(r?.en_plus_dans_l_ancienne).toEqual([{ valeur: 20200101, unite: 'date' }])
    const t = traduction('définition montant égal à 120 €')[0]?.contenu ?? ''
    const inclus = [{ chemin: 'x', contenu: `> Inclusion: autre.catala_fr\n\n${t}` }]
    expect(comparer(certificat(12_000, 'centime'), [], inclus)?.verdict).toBe('non_comparable')
  })
  test('aucune conversion n’arrondit', () => {
    for (const [code, valeur] of [
      ['0,0500001', 50_000],
      ['12,00001 %', 120_000],
    ] as const) {
      const r = juger(`définition taux égal à ${code}`, valeur, 'millionième')
      expect(r?.verdict).toBe('non_comparable')
      expect(r?.raison).toContain(code)
    }
    expect(juger('définition taux égal à 5,00000000 %', 50_000, 'millionième')?.verdict).toBe(
      'valeurs_identiques',
    )
  })
  test('un montant négatif n’est pas le montant, une soustraction reste lue', () => {
    expect(juger('définition montant égal à -120 €')?.verdict).toBe('non_comparable')
    expect(juger('définition montant égal à -(120 €)')?.verdict).toBe('non_comparable')
    expect(juger('définition montant égal à x - 120 €')?.verdict).toBe('valeurs_identiques')
  })
  test('un nombre nu n’établit pas un décompte', () => {
    expect(juger('définition nombre égal à 2', 2, 'unité')?.verdict).toBe('non_comparable')
  })
  test('unité non établie : non comparable', () => {
    expect(juger('définition âge égal à 55', 55, 'an')?.verdict).toBe('non_comparable')
  })
  test('autre texte : non comparable', () => {
    const r = comparer(certificat(12_000, 'centime'), [], traduction('x', 'Un autre texte.'))
    expect(r?.verdict).toBe('non_comparable')
  })
  test('fiche seule, dans sa dernière version', () => {
    const fiche = (version: number, empreinte: string): Fiche => ({
      chemin: `v${version}`,
      legiarti: ID,
      version,
      contenu: `Empreinte normalisée SHA-256 \`${empreinte}\``,
    })
    const r = comparer(
      certificat(1, 'an'),
      [fiche(1, '0'.repeat(64)), fiche(2, sha256Hex(TEXTE))],
      traduction('x').slice(1),
    )
    expect(r?.verdict).toBe('fiche_seule')
    expect(r?.fiche).toMatchObject({ chemin: 'v2', empreinte: 'identique' })
  })
  test('rien d’ancien : pas de ligne', () => {
    expect(comparer(certificat(1, 'an'), [], [])).toBeNull()
  })
})

// Le fichier publié n'est pas exigé à jour ici : le suivi automatique change les certificats sans le régénérer.
test('sortie déterministe, sur un dépôt minimal', () => {
  const racine = mkdtempSync(join(tmpdir(), 'comparer-'))
  try {
    const ecrire = (chemin: string, contenu: string) => {
      mkdirSync(dirname(join(racine, chemin)), { recursive: true })
      writeFileSync(join(racine, chemin), contenu)
    }
    ecrire(`certificats/${ID}/certificat.json`, JSON.stringify(certificat(12_000, 'centime')))
    ecrire('corpus/code/x.catala_fr', traduction('définition montant égal à 120 €')[0]?.contenu ?? '')
    const sortie = produire(racine)
    expect(produire(racine)).toBe(sortie)
    const lu = JSON.parse(sortie)
    expect(lu.verdicts).toEqual({ valeurs_identiques: 1 })
    expect(lu.articles[0].certificat_sha256).toBe(sha256Hex(JSON.stringify(certificat(12_000, 'centime'))))
  } finally {
    rmSync(racine, { recursive: true, force: true })
  }
})

describe('constantes de toutes les primitives', () => {
  const m = (valeur: number, unite: Unite) => ({ valeur, unite, passage: { debut: 0, fin: 0 } })
  const avec = (p: object, corps: string) => {
    const c = certificat(0, 'centime')
    c.representation.primitives = [p] as never
    return comparer(c, [], traduction(corps))
  }
  const peine = {
    genre: 'peine',
    emprisonnement: m(6, 'mois'),
    amende: m(375_000, 'centime'),
    classe: null,
  }

  test('peine : emprisonnement et amende', () => {
    expect(avec(peine, 'définition p égal à 6 mois et 3 750 €')?.verdict).toBe('valeurs_identiques')
    expect(avec(peine, 'définition p égal à 3 750 €')?.absentes_de_l_ancienne).toEqual([
      { valeur: 6, unite: 'mois' },
    ])
    expect(avec(peine, 'définition p égal à 6 et 3 750 €')?.verdict).toBe('non_comparable')
  })
  test('classe en nombre nu : unité non établie', () => {
    const p = { genre: 'peine', emprisonnement: null, amende: null, classe: m(5, 'classe') }
    const r = avec(p, 'définition classe égal à 5')
    expect(r?.verdict).toBe('non_comparable')
    expect(r?.unite_non_etablie).toEqual([{ valeur: 5, unite: 'classe' }])
  })
  test('classe écrite dans un nom : ni absente ni identique', () => {
    const p = { genre: 'peine', emprisonnement: null, amende: null, classe: m(5, 'classe') }
    const r = avec(p, 'définition q égal à CinquièmeClasse')
    expect(r?.verdict).toBe('non_comparable')
    expect(r?.raison).toContain('dans un nom')
    expect(r?.absentes_de_l_ancienne).toEqual([])
  })
  test('délai et son exception', () => {
    const p = { genre: 'délai', mesure: m(8, 'jour'), exception: { mesure: m(3, 'jour') } }
    expect(avec(p, 'définition d égal à 8 jour')?.absentes_de_l_ancienne).toEqual([
      { valeur: 3, unite: 'jour' },
    ])
    expect(avec(p, 'définition d égal à si u alors 3 jour sinon 8 jour')?.verdict).toBe('valeurs_identiques')
  })
  test('nombre de tours d’une élection', () => {
    const r = avec({ genre: 'élection', tours_absolus: 2 }, 'définition tour égal à 2')
    expect(r?.verdict).toBe('non_comparable')
    expect(r?.unite_non_etablie).toEqual([{ valeur: 2, unite: 'unité' }])
  })
  test('primitive ou champ inconnu : non comparable, avec sa raison', () => {
    const nouvelle = avec({ genre: 'taux_progressif' }, 'définition p égal à 6 mois')
    expect(nouvelle?.verdict).toBe('non_comparable')
    expect(nouvelle?.raison).toBe('primitive inconnue « taux_progressif »')
    const champ = avec({ ...peine, jours_amende: m(90, 'jour') }, 'définition p égal à 6 mois et 3 750 €')
    expect(champ?.verdict).toBe('non_comparable')
    expect(champ?.raison).toContain('jours_amende')
    for (const profond of [
      { ...peine, amende: { ...peine.amende, majoration: { valeur: 300, unite: 'centime' } } },
      { ...peine, faits: { texte: '', renvois: [], seuil: 3 } },
      { ...peine, amende: m(375_000, 'franc' as Unite) },
    ])
      expect(avec(profond, 'définition p égal à 6 mois et 3 750 €')?.verdict).toBe('non_comparable')
  })
})

test('un champ ajouté à n’importe quel niveau d’un certificat réel est signalé', () => {
  const dossier = join(import.meta.dir, '../certificats')
  let essais = 0
  // R224-5 et R200-3 portent des délais, une exception, une exclusion et une autorisation ; R221-3 une élection.
  for (const id of readdirSync(dossier).filter((x) => x.startsWith('LEGIARTI'))) {
    const { representation } = JSON.parse(readFileSync(join(dossier, id, 'certificat.json'), 'utf8'))
    const { primitives } = representation as Certificat['representation']
    expect(constantesDuCertificat(primitives).inconnus).toEqual([])
    const visiter = (x: unknown) => {
      if (!x || typeof x !== 'object') return
      if (!Array.isArray(x)) {
        const objet = x as Record<string, unknown>
        objet.seuil = { valeur: 5, unite: 'jour' }
        expect(constantesDuCertificat(primitives).inconnus.length).toBeGreaterThan(0)
        delete objet.seuil
        essais++
      }
      Object.values(x).forEach(visiter)
    }
    visiter(primitives)
  }
  expect(essais).toBeGreaterThan(500)
})

test('aucun chiffre n’échappe à la lecture', () => {
  const lire = (code: string) => constantes(code, ['2016-07-01']).map((c) => c.valeur)
  // La borne de version est une assertion sur `date_d_application`, pas un nom qui lui ressemble.
  expect(lire('assertion date_d_application >= |2016-07-01|')).toEqual([])
  expect(lire('si première_date_d_application >= |2016-07-01| alors 120 €')).toEqual([20160701, 12000])
  expect(lire('si date_d_application >= |2016-07-01| alors 120 €')).toEqual([20160701, 12000])
  expect(lire('(120 €,35 €)')).toEqual([12000, 3500])
  expect(lire('[120 €;35 €]')).toEqual([12000, 3500])
  // Un nombre collé à des lettres n'est ni un nom ni un littéral connu : on ne conclut pas.
  expect(lire('montant égal à 120 € + 35k')).toContain(null)
  expect(lire('article_12 égal à 120 €')).toEqual([12000])
})

test('un bloc en retrait après un essai garde ses constantes', () => {
  const code = [
    '  montant perdu 7 €',
    '#[test]',
    "déclaration champ d'application TestX:",
    "  cas champ d'application X",
    '',
    "champ d'application TestX:",
    '  assertion cas.montant = 120 €',
    '',
    "  champ d'application X:",
    '    définition plafond égal à 35 €',
    '  #[test]',
    "  déclaration champ d'application TestY:",
    "    cas champ d'application X",
    "  champ d'application TestY:",
    '    assertion cas.montant = 99 €',
  ].join('\n')
  expect(constantes(sansTests(code)).map((c) => c.valeur)).toEqual([700, 3500])
})
