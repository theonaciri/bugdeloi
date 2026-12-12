import { describe, expect, test } from 'bun:test'
import { CODES } from '@bugdeloi/core/legi'
import { brokenSince } from '../dates.ts'
import { CODES_FIXTURE, ctxOf, link, TEXT_A, TEXT_B } from '../fixtures.ts'
import type { Candidate } from '../types.ts'
import { scan as scanCaduc } from './caduc.ts'
import { detector as decretAttendu } from './decret-attendu.ts'
import { scan as scanDefinitions } from './definitions.ts'
import { duplicateMarkers, scan as scanNum } from './numerotation.ts'
import { classifyLink, scan as scanLiens } from './ref-morte-liens.ts'
import { scan as scanTexte } from './ref-morte-texte.ts'
import { detector as renvoiSubdivision } from './renvoi-subdivision.ts'
import { checkBalance, scan as scanSyntaxe } from './syntaxe.ts'

function proofOf<T>(c: Candidate | undefined): T {
  return (c as Candidate).proof as T
}

const p = (...paragraphs: string[]) => paragraphs.map((t) => `<p>${t}</p>`).join('\n')

describe('ref-morte-liens', () => {
  const base = [
    // article citant (en vigueur)
    {
      id: 'LEGIARTI000000000001',
      num: 'L100-1',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p("Les conditions prévues à l'article L. 200-1 sont applicables."),
    },
    // cible vivante : v1 MODIFIE puis v2 VIGUEUR (même lignée)
    {
      id: 'LEGIARTI000000000010',
      num: 'L200-1',
      etat: 'MODIFIE',
      debut: '2000-01-01',
      fin: '2015-01-01',
      versionIds: ['LEGIARTI000000000010'],
    },
    {
      id: 'LEGIARTI000000000011',
      num: 'L200-1',
      etat: 'VIGUEUR',
      debut: '2015-01-01',
      versionIds: ['LEGIARTI000000000010', 'LEGIARTI000000000011'],
    },
  ]

  test("un renvoi vers une version MODIFIE dont l'article est en vigueur n'est pas mort", () => {
    const ctx = ctxOf(base, [link('LEGIARTI000000000001', 'LEGIARTI000000000010', 'L200-1')])
    expect(scanLiens(ctx).candidates).toHaveLength(0)
    expect(classifyLink(ctx, link('x', 'LEGIARTI000000000010', 'L200-1')).cls).toBe('vivante')
  })

  test('cible abrogée (aucune version en vigueur) : candidat « abrogé » confirmé par le texte', () => {
    const ctx = ctxOf(
      [
        base[0] as never,
        { id: 'LEGIARTI000000000020', num: 'L200-1', etat: 'ABROGE', debut: '2000-01-01', fin: '2018-01-01' },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000000020', 'L200-1')],
    )
    const { candidates, stats } = scanLiens(ctx)
    expect(candidates).toHaveLength(1)
    const c = candidates[0]
    expect(c?.type).toBe('REF_MORTE')
    expect(c?.subtype).toBe('abrogé')
    expect(c?.legalUnits[0]).toBe('LEGIARTI000000000001@2020-01-01')
    const proof = c?.proof as {
      text_mentions: { count: number; first: { excerpt: string; start: number; end: number } }
      order_of_dates: string
    }
    expect(proof.text_mentions.count).toBe(1)
    // l'extrait est une sous-chaîne exacte du texte normalisé, la position désigne le numéro cité
    const text = ctx.versions.get('LEGIARTI000000000001')?.contentText ?? ''
    expect(text.slice(proof.text_mentions.first.start, proof.text_mentions.first.end)).toBe('L. 200-1')
    expect(text.includes(proof.text_mentions.first.excerpt)).toBe(true)
    expect(proof.order_of_dates).toBe('avant_le_debut_de_la_version_citante')
    expect((stats.liens_par_classe as Record<string, number>).morte).toBe(1)
  })

  test('transfert : sous-type « transféré », lien de fin de vie joint au certificat', () => {
    const ctx = ctxOf(
      [
        base[0] as never,
        {
          id: 'LEGIARTI000000000030',
          num: 'L200-1',
          etat: 'TRANSFERE',
          debut: '2000-01-01',
          fin: '2019-01-01',
        },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000000030', 'L200-1')],
      [
        {
          ...link('LEGIARTI000000000030', 'LEGIARTI000000000099', 'L300-1'),
          typeLien: 'TRANSFERE',
          sens: 'cible',
        },
      ],
    )
    const [c] = scanLiens(ctx).candidates
    expect(c?.subtype).toBe('transféré')
    expect(
      proofOf<{ end_of_life_links_of_last_version: unknown[] }>(c).end_of_life_links_of_last_version,
    ).toHaveLength(1)
  })

  test('numéro de la cible absent du texte : pas un finding, une note « écart lien / texte »', () => {
    const ctx = ctxOf(
      [
        {
          id: 'LEGIARTI000000000001',
          num: 'L100-1',
          etat: 'VIGUEUR',
          debut: '2020-01-01',
          html: p('Aucune citation ici.'),
        },
        { id: 'LEGIARTI000000000020', num: 'L200-1', etat: 'ABROGE', debut: '2000-01-01', fin: '2018-01-01' },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000000020', 'L200-1')],
    )
    const r = scanLiens(ctx)
    expect(r.candidates).toHaveLength(0)
    expect(r.notes?.ecarts_lien_texte).toHaveLength(1)
    expect(r.notes?.ecarts_lien_texte?.[0]?.dead_subtype).toBe('abrogé')
    expect(r.stats.liens_morts_non_confirmes_par_le_texte).toBe(1)
  })

  test('indice « dans sa rédaction antérieure » signalé sans écarter le candidat', () => {
    const ctx = ctxOf(
      [
        {
          id: 'LEGIARTI000000000001',
          num: 'L100-1',
          etat: 'VIGUEUR',
          debut: '2020-01-01',
          html: p(
            "Les cas prévus à l'article L. 200-1, dans sa rédaction antérieure à la loi de 2018, restent régis par ce texte.",
          ),
        },
        { id: 'LEGIARTI000000000020', num: 'L200-1', etat: 'ABROGE', debut: '2000-01-01', fin: '2018-01-01' },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000000020', 'L200-1')],
    )
    const [c] = scanLiens(ctx).candidates
    expect(c).toBeDefined()
    const hints = proofOf<{ hints: { near_citation: Array<{ id: string }> } }>(c).hints.near_citation
    expect(hints.some((h) => h.id === 'redaction_anterieure')).toBe(true)
  })

  test('abrogation différée (ABROGE_DIFF) : encore en vigueur, pas candidate ; version future : « à venir »', () => {
    const ctx = ctxOf(
      [
        base[0] as never,
        {
          id: 'LEGIARTI000000000040',
          num: 'L200-1',
          etat: 'ABROGE_DIFF',
          debut: '2000-01-01',
          fin: '2027-01-01',
        },
        { id: 'LEGIARTI000000000050', num: 'L300-1', etat: 'VIGUEUR_DIFF', debut: '2027-01-01' },
      ],
      [
        link('LEGIARTI000000000001', 'LEGIARTI000000000040', 'L200-1'),
        link('LEGIARTI000000000001', 'LEGIARTI000000000050', 'L300-1'),
      ],
    )
    const { candidates, stats } = scanLiens(ctx)
    expect(candidates).toHaveLength(0)
    expect((stats.liens_par_classe as Record<string, number>).vivante).toBe(1)
    expect((stats.liens_par_classe as Record<string, number>).a_venir).toBe(1)
  })

  test('cibles hors des codes ingérés : comptées, jamais jugées ; couverture', () => {
    const ctx = ctxOf(
      [base[0] as never, base[2] as never],
      [
        link('LEGIARTI000000000001', 'LEGIARTI000000000011', 'L200-1'),
        link('LEGIARTI000000000001', 'LEGIARTI000000999999', '12', { targetCid: 'LEGITEXT000006072050' }), // code du travail
        link('LEGIARTI000000000001', 'JORFTEXT000000000001', null, { targetCid: null }),
      ],
    )
    const { candidates, stats } = scanLiens(ctx)
    expect(candidates).toHaveLength(0)
    expect(stats.liens_citation_sortants).toBe(3)
    expect(stats.liens_resolus).toBe(1)
    expect((stats.liens_par_classe as Record<string, number>).hors_codes_ingeres).toBe(1)
  })

  test('version absente de la base mais article connu par son numéro : résolu par le numéro', () => {
    const ctx = ctxOf(
      [
        base[0] as never,
        { id: 'LEGIARTI000000000020', num: 'L200-1', etat: 'ABROGE', debut: '2000-01-01', fin: '2018-01-01' },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000777777', 'L200-1', { targetCid: TEXT_A })],
    )
    const res = classifyLink(
      ctx,
      link('LEGIARTI000000000001', 'LEGIARTI000000777777', 'L200-1', { targetCid: TEXT_A }),
    )
    expect(res.cls).toBe('morte')
    expect(res.via).toBe('numero')
  })

  test('numéro réutilisé par une lignée en vigueur : pas mort', () => {
    const ctx = ctxOf(
      [
        base[0] as never,
        { id: 'LEGIARTI000000000020', num: 'L200-1', etat: 'ABROGE', debut: '2000-01-01', fin: '2018-01-01' },
        { id: 'LEGIARTI000000000021', num: 'L200-1', etat: 'VIGUEUR', debut: '2019-01-01' },
      ],
      [link('LEGIARTI000000000001', 'LEGIARTI000000777777', 'L200-1', { targetCid: TEXT_A })],
    )
    expect(scanLiens(ctx).candidates).toHaveLength(0)
  })
  test.each([
    ['F-2026-0103', 'R*111-2', 'R. 111-2', 'R111-2', 'version'],
    ['F-2026-0238', 'R*111-2', 'R. 111-2', 'R*111-2', 'version'],
    ['F-2026-0241', 'R*111-2', 'R. 111-2', 'R111-2', 'version_ids'],
    ['F-2026-0286', 'R*111-2', 'R. 111-2', 'R111-2', 'version'],
    ['F-2026-0430', 'D136-1', 'D. 136-1', 'D136-1', 'version'],
  ])('%s : lien historique et numéro réattribué', (_id, oldNum, raw, currentNum, via) => {
    const sourceId = 'LEGIARTI000000000001'
    const historyId = 'LEGIARTI000000000020'
    const missingId = 'LEGIARTI000000000022'
    const presentId = 'LEGIARTI000000000021'
    const citation = link(sourceId, via === 'version_ids' ? missingId : historyId, oldNum)
    const ctx = ctxOf(
      [
        {
          id: sourceId,
          num: 'L100-1',
          etat: 'VIGUEUR',
          debut: '2020-01-01',
          html: p(`Voir l'article ${raw}.`),
        },
        {
          id: historyId,
          num: oldNum,
          etat: 'ABROGE',
          debut: '2000-01-01',
          fin: '2018-01-01',
          versionIds: [historyId, missingId],
        },
        { id: presentId, num: currentNum, etat: 'VIGUEUR', debut: '2021-01-01' },
      ],
      [citation],
    )
    const resolution = classifyLink(ctx, citation)
    expect(resolution).toMatchObject({ cls: 'numero_reattribue', via, lineage: { id: historyId } })
    expect(resolution.alternates?.map((l) => l.id)).toEqual([presentId])
    const liens = scanLiens(ctx)
    expect(liens.candidates).toEqual([])
    expect(liens.notes?.numeros_reattribues).toHaveLength(1)
    const texte = scanTexte(ctx)
    expect(texte.candidates).toEqual([])
    expect(texte.stats.couples_vivants).toBe(1)
  })
})

describe('ref-morte-texte', () => {
  const dead = {
    id: 'LEGIARTI000000000020',
    num: 'L200-1',
    etat: 'ABROGE',
    debut: '2000-01-01',
    fin: '2018-01-01',
  }
  const live = { id: 'LEGIARTI000000000021', num: 'L200-2', etat: 'VIGUEUR', debut: '2000-01-01' }
  const src = (html: string) => ({
    id: 'LEGIARTI000000000001',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p(html),
  })

  test('« du présent code » : candidat ; article vivant : rien', () => {
    const ctx = ctxOf([src('Aux articles L. 200-1 et L. 200-2 du présent code.'), dead, live])
    const { candidates } = scanTexte(ctx)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.subtype).toBe('abrogé')
    expect(candidates[0]?.claim).toContain('L. 200-1')
  })

  test('autre norme (loi, autre code, « même code », précité) : jamais jugé', () => {
    for (const t of [
      "l'article L. 200-1 du code du travail",
      "l'article L. 200-1 de la loi du 6 juillet 1989",
      "l'article L. 200-1 du même code",
      'les articles L. 200-1 et L. 200-2 précités',
    ]) {
      const ctx = ctxOf([src(t), dead, live])
      expect(scanTexte(ctx).candidates).toHaveLength(0)
    }
  })

  test('coordination vers un règlement : rien ; le renvoi mort voisin reste détecté', () => {
    const ctx = ctxOf([
      src(
        "En application du 3 de l'article L. 200-1 ou des 3 et 4 de l'article L. 200-3 du règlement (UE) n° 952/2013.",
      ),
      dead,
      live,
    ])
    expect(scanTexte(ctx).candidates).toHaveLength(0)

    const voisin = ctxOf([
      src("Sous réserve de l'article L. 200-1 et à l'article L. 6 du code civil."),
      dead,
      live,
    ])
    expect(scanTexte(voisin).candidates).toHaveLength(1)
  })

  test('tableau de concordance : article non jugé', () => {
    const table = (a: string, b: string) =>
      `<table><tr><td><p>${a}</p></td><td><p>${b}</p></td></tr><tr><td><p>article L. 200-1</p></td><td><p>article L. 200-2</p></td></tr></table>`
    for (const [a, b] of [
      ['Numérotation modifiée', 'Nouvelle numérotation'],
      ['Ancienne numérotation', 'Nouvelle numérotation'],
    ] as const) {
      const ctx = ctxOf([{ ...src(''), html: table(a, b) }, dead, live])
      const { candidates, stats } = scanTexte(ctx)
      expect(candidates).toHaveLength(0)
      expect(stats.articles_concordance_ecartes).toBe(1)
    }
  })

  test('mots de renumérotation hors tableau de concordance : le renvoi mort reste détecté', () => {
    for (const html of [
      p("La nouvelle numérotation s'applique à l'article L. 200-1."),
      `${p("La nouvelle numérotation s'applique à l'article L. 200-1.")}<table><tr><td><p>Montant</p></td></tr></table>`,
    ]) {
      const ctx = ctxOf([{ ...src(''), html }, dead, live])
      expect(scanTexte(ctx).candidates).toHaveLength(1)
    }
  })

  test("un numéro absent de la base n'est pas jugé", () => {
    const ctx = ctxOf([src("l'article L. 999-1"), live])
    const { candidates, stats } = scanTexte(ctx)
    expect(candidates).toHaveLength(0)
    expect(stats.couples_inconnus_de_la_base).toBe(1)
  })

  test('CGI : un numéro à préfixe sans désignation ne vise pas le CGI', () => {
    const ctx = ctxOf([
      {
        id: 'LEGIARTI000000000100',
        num: '39',
        etat: 'VIGUEUR',
        debut: '2000-01-01',
        textId: TEXT_B,
        html: p("l'article L. 200-1 est applicable ; l'article 40 aussi"),
      },
      {
        id: 'LEGIARTI000000000101',
        num: '40',
        etat: 'ABROGE',
        debut: '2000-01-01',
        fin: '2010-01-01',
        textId: TEXT_B,
      },
      dead,
    ])
    const { candidates } = scanTexte(ctx)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.claim).toContain('« 40 »')
  })

  test("« article 1er » sans désignation explicite n'est pas jugé", () => {
    const ctx = ctxOf([
      {
        id: 'LEGIARTI000000000100',
        num: '39',
        etat: 'VIGUEUR',
        debut: '2000-01-01',
        textId: TEXT_B,
        html: p("les titres visés à l'article 1er de la loi"),
      },
      {
        id: 'LEGIARTI000000000101',
        num: '1',
        etat: 'ABROGE',
        debut: '2000-01-01',
        fin: '2010-01-01',
        textId: TEXT_B,
      },
    ])
    expect(scanTexte(ctx).candidates).toHaveLength(0)
  })

  test('même numéro cité deux fois : un seul candidat, deux occurrences', () => {
    const ctx = ctxOf([src("l'article L. 200-1 puis encore l'article L. 200-1 du présent code"), dead])
    const { candidates } = scanTexte(ctx)
    expect(candidates).toHaveLength(1)
    expect(proofOf<{ citation: { occurrence_count: number } }>(candidates[0]).citation.occurrence_count).toBe(
      2,
    )
  })

  test('lien LEGI présent / absent signalé', () => {
    const withLink = ctxOf(
      [src("l'article L. 200-1"), dead],
      [link('LEGIARTI000000000001', 'LEGIARTI000000000020', 'L200-1')],
    )
    const without = ctxOf([src("l'article L. 200-1"), dead])
    const flag = (c: ReturnType<typeof ctxOf>) =>
      proofOf<{ legi_link_to_target: { present: boolean } }>(scanTexte(c).candidates[0]).legi_link_to_target
        .present
    expect(flag(withLink)).toBe(true)
    expect(flag(without)).toBe(false)
  })
})

describe('numerotation', () => {
  test('deux articles distincts en vigueur avec le même numéro : candidat', () => {
    const ctx = ctxOf([
      { id: 'LEGIARTI000000000001', num: 'L100-1', etat: 'VIGUEUR', debut: '2020-01-01' },
      { id: 'LEGIARTI000000000002', num: 'L. 100-1', etat: 'VIGUEUR', debut: '2021-01-01' },
    ])
    const { candidates, stats } = scanNum(ctx)
    expect(candidates.filter((c) => c.subtype === 'article_numero_duplique')).toHaveLength(1)
    expect(stats.numeros_dupliques).toBe(1)
  })

  test('deux versions simultanées du même article : pas un numéro dupliqué', () => {
    // Anomalie de dates DILA hypothétique : deux versions VIGUEUR d'une même lignée. (Le cas réel
    // CSS R611-2, version MODIFIE à fin ouverte, n'est plus « en vigueur » : voir isInForce.)
    const ctx = ctxOf([
      {
        id: 'LEGIARTI000000000001',
        num: 'R611-2',
        etat: 'VIGUEUR',
        debut: '2018-01-01',
        versionIds: ['LEGIARTI000000000001', 'LEGIARTI000000000002'],
      },
      {
        id: 'LEGIARTI000000000002',
        num: 'R611-2',
        etat: 'VIGUEUR',
        debut: '2023-01-01',
        versionIds: ['LEGIARTI000000000001', 'LEGIARTI000000000002'],
      },
    ])
    const { candidates, stats } = scanNum(ctx)
    expect(candidates).toHaveLength(0)
    expect(stats.groupes_de_numero_multiples_meme_lignee).toBe(1)
  })

  test("« 3° » répété au milieu d'une suite : candidat", () => {
    const d = duplicateMarkers([
      '1° Premier ;',
      '2° Deuxième ;',
      '3° Troisième ;',
      '3° Encore ;',
      '4° Quatrième.',
    ])
    expect(d).toHaveLength(1)
    expect(d[0]?.marker.value).toBe('3°')
  })

  test("marqueur composé « B. 1° » : le « 1° » compte, une suite 1° 2° sous B. n'est pas une répétition", () => {
    expect(duplicateMarkers(['A. Titre', '1° x', '2° y', 'B. 1° z', '2° t', '3° u'])).toHaveLength(0)
    expect(duplicateMarkers(['B. 1° z', '2° t', '3° u', '3° v'])).toHaveLength(1)
  })

  test('marqueurs romains composés « IV.- A.- » (tiret collé) : pas de répétition de « B. »', () => {
    expect(duplicateMarkers(['III. - A.-Un', 'B. - Deux', 'IV.- A.-Trois', 'B.-Quatre'])).toHaveLength(0)
  })

  test('restart légitime, sous-liste, bis, tableau : rien', () => {
    expect(duplicateMarkers(['I. - A', '1° x', '2° y', 'II. - B', '1° z', '2° t'])).toHaveLength(0)
    expect(duplicateMarkers(['1° x', 'a) un', 'b) deux', '2° y', 'a) un', 'b) deux'])).toHaveLength(0)
    expect(duplicateMarkers(['III. - Texte', 'III. bis - Autre'])).toHaveLength(0)
    expect(duplicateMarkers(['1. Désignation', '1. Désignation'])).toHaveLength(0)
    expect(duplicateMarkers(['1° x', '2° y', '2° bis Z', '3° w'])).toHaveLength(0)
  })

  test('F-2026-1118 : le premier c) est dans une citation, le second dans la liste englobante', () => {
    for (const [open, close] of [
      ['"', '"'],
      ['«', '»'],
      ['&#171;', '&#xBB;'],
    ]) {
      const paragraphs = [
        'a) Première adaptation',
        'b) Les alinéas sont ainsi rédigés :',
        `${open} Les dispositions suivantes s’appliquent :`,
        'a) Première disposition',
        'b) Deuxième disposition',
        `c) Dernière disposition ${close} ;`,
        'c) Troisième adaptation',
      ]
      expect(duplicateMarkers(paragraphs)).toEqual([])
      expect(duplicateMarkers([...paragraphs, 'c) Adaptation en double'])).toHaveLength(1)
    }
  })

  test('F-2026-1119 : III et III bis ouvrent des suites distinctes', () => {
    for (const parent of ['III bis.-1. Contrat', 'III. bis - 1. Contrat', 'III. bis.-1. Contrat']) {
      const paragraphs = ['III.-1. Plan', '2. Suite du plan', parent, '2. Suite du contrat']
      expect(duplicateMarkers(paragraphs)).toEqual([])
      expect(duplicateMarkers([...paragraphs, '2. Contrat en double'])).toHaveLength(1)
    }
  })

  test('titres romains suffixés : III et III bis ne sont pas des doublons', () => {
    expect(duplicateMarkers(['II. – Titre', 'III. – Titre', 'III. – bis (Abrogé).'])).toEqual([])
    expect(duplicateMarkers(['II.-Titre', 'III.-Titre', 'III. bis.-Autre titre'])).toEqual([])
  })

  test('annexes écartées', () => {
    const ctx = ctxOf([
      {
        id: 'LEGIARTI000000000001',
        num: 'Annexe I',
        etat: 'VIGUEUR',
        debut: '2020-01-01',
        html: p('1° a', '2° b', '3° c', '3° d'),
      },
    ])
    expect(scanNum(ctx).candidates).toHaveLength(0)
  })
})

describe('syntaxe', () => {
  test('énumérations « a) », « 1) », « i) », « 1°) » : pas de faux positif', () => {
    const { imbalances, exclusions } = checkBalance([
      'a) premier ;',
      'b) second ;',
      '1) un',
      'i) petit',
      '1°) ancien style',
      'a sexies-0) numéroté',
      'II.-a) après un tiret',
    ])
    expect(imbalances).toEqual([])
    expect(exclusions.enumeration_closers).toBe(7)
  })

  test('énumération avec un l à la place du chiffre 1 dans un alinéa', () => {
    const r = checkBalance(['11°) Premier,', 'l2°) Suivant,', '13°) Dernier.'])
    expect(r.imbalances).toEqual([])
    expect(r.exclusions.enumeration_closers).toBe(3)
  })

  test('parenthèse non fermée, non ouverte', () => {
    expect(checkBalance(['Le montant (hors taxes est fixé.']).imbalances.map((i) => i.subtype)).toEqual([
      'parenthese_non_fermee',
    ])
    expect(checkBalance(['Le montant hors taxes) est fixé.']).imbalances.map((i) => i.subtype)).toEqual([
      'parenthese_non_ouverte',
    ])
    expect(checkBalance(['Un crochet [ ouvert']).imbalances.map((i) => i.subtype)).toEqual([
      'crochet_non_ferme',
    ])
  })

  test('citation sur plusieurs alinéas : « à chaque début, » à la fin seulement', () => {
    const r = checkBalance([
      'Il est ajouté : « Art. 1er. - Premier alinéa',
      '« Deuxième alinéa',
      '« Dernier alinéa. »',
    ])
    expect(r.imbalances).toEqual([])
    expect(r.exclusions.continued_quotes).toBe(2)
  })

  test('citation à guillemets droits sur plusieurs alinéas (chaque alinéa rouvre ") : pas de défaut', () => {
    const r = checkBalance(['Il est ajouté :', '" a) Premier', '" b) Suite', '" c) Fin. "'])
    expect(r.imbalances).toEqual([])
    expect(r.exclusions.continued_quotes).toBe(2)
  })

  test('citation à guillemets droits jamais refermée : signalée à l’alinéa qui l’ouvre', () => {
    const r = checkBalance(['Intro.', '" Premier alinéa', '" Deuxième alinéa'])
    expect(r.imbalances.map((i) => i.subtype)).toEqual(['guillemet_droit_non_apparie'])
    expect(r.imbalances[0]?.locations[0]?.paragraph).toBe(2)
  })

  test('guillemets français non fermés ; guillemet droit non apparié', () => {
    expect(checkBalance(['Les mots « abc sont remplacés']).imbalances.map((i) => i.subtype)).toEqual([
      'guillemet_non_ferme',
    ])
    expect(checkBalance(['Les mots " abc sont remplacés']).imbalances.map((i) => i.subtype)).toEqual([
      'guillemet_droit_non_apparie',
    ])
    expect(checkBalance(['Les mots " abc " sont remplacés']).imbalances).toEqual([])
  })

  test('détecteur : un candidat par article et sous-type, alinéa localisé', () => {
    const ctx = ctxOf([
      {
        id: 'LEGIARTI000000000001',
        num: 'L100-1',
        etat: 'VIGUEUR',
        debut: '2020-01-01',
        html: p('Premier alinéa.', 'Le montant (hors taxes est fixé.'),
      },
    ])
    const { candidates } = scanSyntaxe(ctx)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.type).toBe('SYNTAXE')
    expect(
      proofOf<{ defect: { locations: Array<{ paragraph: number }> } }>(candidates[0]).defect.locations[0]
        ?.paragraph,
    ).toBe(2)
  })
})

describe('caduc', () => {
  const article = {
    id: 'LEGIARTI000000000001',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
  }

  test('regroupe les bornes, conserve les alinéas et retient la date la plus récente', () => {
    const { candidates } = scanCaduc(
      ctxOf([
        {
          ...article,
          html: p(
            'İntroduction.',
            'Pour les exercices clos JUSQU’AU 31 DECEMBRE 2015.',
            'Droits ouverts au titre des années 2018 à 2020.',
            'Applicable jusqu’en 2012 et jusqu’à l’imposition des revenus de 2017.',
            'La disposition est applicable jusqu’au 1er janvier 2020.',
          ),
        },
      ]),
    )
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      type: 'CADUC',
      subtype: 'periode_echue',
      signal: 'fort',
      fingerprintParts: ['caduc', article.id, 'periode_echue'],
      proof: { latest_expiry: '2020-12-31', later_years: [] },
    })
    expect(
      proofOf<{ matches: Array<{ paragraph: number; expression: string }> }>(candidates[0]).matches,
    ).toEqual([
      expect.objectContaining({ paragraph: 2, expression: "JUSQU'AU 31 DECEMBRE 2015" }),
      expect.objectContaining({ paragraph: 3, expression: 'au titre des années 2018 à 2020' }),
      expect.objectContaining({ paragraph: 4, expression: "jusqu'en 2012" }),
      expect.objectContaining({ paragraph: 4, expression: "jusqu'à l'imposition des revenus de 2017" }),
      expect.objectContaining({ paragraph: 5, expression: "jusqu'au 1er janvier 2020" }),
    ])
  })

  test.each([
    ['faible', 'Les contrats signés avant le 1er février 2020 sont concernés.'],
    ['moyen', 'Applicable jusqu’au 1er février 2020. À partir du 1er fevrier 2020, le régime change.'],
    ['moyen', 'Le rachat est autorisé jusqu’au 31 décembre 2020. La réforme de 2027 prévoit un rachat.'],
    ['moyen', 'Elle s’applique aux emprunts contractés jusqu’au 31 décembre 2011.'],
    ['moyen', 'Elle vise les primes versées jusqu’au 31 décembre 2020.'],
    [
      'fort',
      'Depuis le 1er janvier 2019, le rachat est autorisé jusqu’au 1er février 2020. Avant le 1er mars 2021, les contrats sont concernés.',
    ],
    [undefined, 'Applicable jusqu’au 25 novembre 2026.'],
    [undefined, 'Applicable jusqu’au 26 novembre 2026.'],
    [undefined, 'Applicable jusqu’en 2026.'],
    [undefined, 'Applicable jusqu’au 29 février 2023.'],
  ] satisfies Array<[Candidate['signal'], string]>)('classe %s pour « %s »', (signal, phrase) => {
    const { candidates } = scanCaduc(ctxOf([{ ...article, html: p(phrase) }]))
    expect(candidates.map((candidate) => candidate.signal)).toEqual(signal ? [signal] : [])
  })

  test('compare à la projection du code, après les filtres de code et de version', () => {
    const second = { ...article, id: 'LEGIARTI000000000002', textId: TEXT_B }
    const html = p('Applicable jusqu’au 24 novembre 2026.')
    const ctx = ctxOf([
      { ...article, html },
      { ...second, html },
    ])
    ctx.codes = ctx.codes.map((code) => (code.textId === TEXT_A ? { ...code, asOf: '2026-11-24' } : code))

    const result = scanCaduc(ctx)
    expect(result.candidates.map((candidate) => candidate.sourceId)).toEqual([second.id])
    expect(result.candidates[0]?.signal).toBe('moyen')
    expect(scanCaduc(ctx, { codes: new Set(['CSS']) }).stats.articles_controles).toBe(1)
    expect(scanCaduc(ctx, { only: new Set([article.id]) }).candidates).toEqual([])
  })

  test('écarte les emplois adjectivaux et les renvois, et relève les mentions monétaires', () => {
    const other = { ...article, id: 'LEGIARTI000000000002' }
    const { candidates, stats } = scanCaduc(
      ctxOf([
        {
          ...article,
          html: p(
            'Les articles 223 B et 223 F concernent le franc de port, le franc-bord et la zone franche.',
            'Un texte francophone mentionne les francs-maçons, trois jours francs et l’entrepôt franc.',
            'Se reporter à l’annexe IV art. 188 B à 188 F.',
            'Article 223 F du code général des impôts.',
            'Le prix par article 100 000 F.',
            'Le montant est de 100 000 F et s’exprime en francs.',
            'La conversion en euros reste possible.',
            'Article 223 B et 223 F du code.',
            'ARTICLE 223 B et 223 F du code.',
          ),
        },
        { ...other, html: p('Le montant est de 30.000 F.') },
      ]),
    )
    expect(candidates.map(({ subtype, signal }) => [subtype, signal])).toEqual([
      ['montant_en_francs', 'faible'],
      ['montant_en_francs', 'moyen'],
    ])
    const matches = proofOf<{ matches: Array<{ paragraph: number; expression: string }> }>(
      candidates[0],
    ).matches
    expect(matches.map(({ paragraph, expression }) => [paragraph, expression])).toEqual([
      [5, '100 000 F'],
      [6, '100 000 F'],
      [6, 'francs'],
    ])
    expect(candidates[1]?.claim).toContain('30.000 F')
    expect(stats.articles_par_signal).toEqual({ fort: 0, moyen: 1, faible: 1 })
  })
})

describe('renvoi-subdivision', () => {
  const source = { id: 'LEGIARTI000000000001', num: 'L100-1', etat: 'VIGUEUR', debut: '2020-01-01' }
  const target = {
    ...source,
    id: 'LEGIARTI000000000002',
    num: 'L100-2',
    html: p(
      'I.-Règles initiales.',
      'II. – 1) Première liste.',
      'a. Condition.',
      '2) Seconde liste.',
      'III. – 3° Autre règle.',
    ),
  }

  test('lit le marqueur après un tableau sans déplacer les alinéas ordinaux', () => {
    const result = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le II de l'article L. 100-2.",
            "Voir le III de l'article L. 100-2.",
            "Voir le troisième alinéa de l'article L. 100-2.",
          ),
        },
        {
          ...target,
          html: p('I.-Début.') + '<table><tr><td>Résultat</td></tr></table></div><div>' + p('II.-Suite.'),
        },
      ]),
    )
    expect(result.candidates.map((c) => c.proof.subdivision_cited)).toEqual([['III'], ['troisième alinéa']])
  })
  test('un texte inline après un tableau ne crée pas de subdivision', () => {
    const result = renvoiSubdivision.scan(
      ctxOf([
        { ...source, html: p("Voir le II de l'article L. 100-2.") },
        { ...target, html: p('I.-Début.') + '<table><tr><td>Résultat</td></tr></table>II.-Suite.' },
      ]),
    )
    expect(result.candidates).toHaveLength(1)
  })
  test('une liste masquée par un guillemet droit non fermé rend le contrôle incomplet', () => {
    const check = (intro: string) =>
      renvoiSubdivision.scan(
        ctxOf([
          {
            ...source,
            html: p("Voir le 9° du II de l'article L. 100-2.", "Voir le 10° du II de l'article L. 100-2."),
          },
          { ...target, html: p('II.-Liste.', intro, '9° Suite.') },
        ]),
      )
    const result = check('2° Le label " exemple " ou " autre.')
    expect(result.incomplete).toEqual([source.id])
    expect(result.candidates.map((c) => c.proof.subdivision_cited)).toEqual([['II', '10°']])
    expect(check('2° Le label " exemple ".').incomplete).toEqual([])
  })
  test('une citation fermée reste exclue de la structure', () => {
    const result = renvoiSubdivision.scan(
      ctxOf([
        { ...source, html: p("Voir le 9° du II de l'article L. 100-2.") },
        { ...target, html: p('II.-Liste.', '2° Exemple : " texte', '9° Suite. Fin ".') },
      ]),
    )
    expect(result.incomplete).toEqual([])
    expect(result.candidates).toHaveLength(1)
  })

  test('compare les chemins imbriqués dans la version projetée et dédoublonne les renvois', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le a du 1 du II de l'article L. 100-2.",
            "Voir le 3 du II de l'article L. 100-2.",
            "Les règles figurent au 3 du II de l'article L. 100-2.",
            "Voir le 3° du II de l'article L. 100-2.",
          ),
        },
        target,
      ]),
    )
    expect(candidates.map((c) => [c.signal, c.proof.subdivision_cited])).toEqual([
      ['fort', ['II', '3']],
      ['faible', ['II', '3°']],
    ])
    expect(candidates[0]?.proof.target).toMatchObject({
      id: target.id,
      date_debut: target.debut,
      date_fin: '2999-01-01',
    })
    expect(candidates[0]?.proof.subdivisions_found).toContainEqual({ path: ['II', '1', 'a'], paragraph: 3 })
  })

  test('conserve à indice faible les alinéas, renvois internes implicites et rédactions antérieures', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            'I. Dispositions générales.',
            '1. Les règles sont définies au b du 1 du I.',
            "Voir le dixième alinéa de l'article L. 100-2.",
            "A titre transitoire, voir le 3 du II de l'article L. 100-2 dans sa rédaction antérieure.",
          ),
        },
        target,
      ]),
    )
    expect(candidates.map((c) => c.signal)).toEqual(['faible', 'faible', 'faible'])
    expect(candidates[0]?.legalUnits).toEqual([`${source.id}@${source.debut}`])
    expect(candidates[2]?.proof.reading).toContain('transitoire')
  })

  test('signale une cible absente et ignore les textes hors périmètre et les citations enchâssées', () => {
    const { candidates, incomplete } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le II de l'article L. 100-2 du code rural.",
            "Insérer « Voir le III de l'article L. 100-2. »",
            "Voir le III de l'article L. 100-3.",
          ),
        },
        target,
      ]),
    )
    expect(candidates).toHaveLength(0)
    expect(incomplete).toEqual([source.id])
  })

  test('reprend la désignation de la citation immédiatement coordonnée', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le IV de l'article L. 100-2 et l'article L. 100-3. L'article L. 100-4 du code rural reste applicable.",
            "Voir le V de l'article L. 100-2 et l'article L. 100-3 du code rural.",
          ),
        },
        target,
      ]),
    )
    expect(candidates.map((c) => c.proof.subdivision_cited)).toEqual([['IV']])
  })

  test('résout le code nommé avant ou après une incise historique', () => {
    const codes = CODES_FIXTURE.map((code) =>
      code.textId === TEXT_B
        ? { ...code, textId: CODES.CCH.id, code: CODES.CCH.short, title: CODES.CCH.title }
        : code,
    )
    const otherTarget = {
      ...target,
      id: 'LEGIARTI000000000003',
      textId: CODES.CCH.id,
      html: p('I. Règle.', 'II. Règle.', 'III. Règle.', 'IV. Règle.'),
    }
    const { candidates, incomplete } = renvoiSubdivision.scan(
      ctxOf(
        [
          {
            ...source,
            html: p(
              "Voir le IV de l'article L. 100-2, dans sa rédaction antérieure, du code de la construction et de l'habitation.",
              "Voir le V de l'article L. 100-2, dans sa rédaction antérieure, du code de la construction et de l'habitation.",
              "Voir le VI de l'article L. 100-2 du code de la construction et de l'habitation dans sa rédaction antérieure.",
              "Voir le VII de l'article L. 100-2, dans sa rédaction issue de l'art. 3, du code de la construction et de l'habitation.",
              // « du II » désigne une subdivision de la loi, pas un sigle de code : l'incise continue.
              "Voir le VIII de l'article L. 100-2 dans sa rédaction issue du II de la loi du 20 juin 2000, du code de la construction et de l'habitation.",
            ),
          },
          target,
          otherTarget,
        ],
        [],
        [],
        codes,
      ),
    )
    expect(incomplete).toEqual([])
    expect(candidates.map((c) => [c.proof.subdivision_cited, c.proof.target, c.signal])).toEqual([
      [['V'], expect.objectContaining({ id: otherTarget.id }), 'faible'],
      [['VI'], expect.objectContaining({ id: otherTarget.id }), 'faible'],
      [['VII'], expect.objectContaining({ id: otherTarget.id }), 'faible'],
      [['VIII'], expect.objectContaining({ id: otherTarget.id }), 'faible'],
    ])
  })

  test('résout le sigle du code après une incise historique sans virgule', () => {
    const fiscal = { ...source, textId: TEXT_B, num: '197', id: 'LEGIARTI000000000003' }
    const { candidates, incomplete } = renvoiSubdivision.scan(
      ctxOf([
        { ...source, html: p("Voir le IV de l'article 197 dans sa rédaction antérieure du CGI.") },
        {
          ...fiscal,
          html: p('I. Règle.', "Voir le IV de l'article L. 100-2 dans sa rédaction antérieure du CSS."),
        },
        target,
      ]),
    )
    expect(incomplete).toEqual([])
    expect(candidates.map((c) => [c.sourceId, c.proof.target, c.signal])).toEqual([
      [source.id, expect.objectContaining({ id: fiscal.id }), 'faible'],
      [fiscal.id, expect.objectContaining({ id: target.id }), 'faible'],
    ])
  })

  test('lit un renvoi de part et d’autre d’un br interne mais pas entre deux p', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: `<p>Voir le IV de<br clear="none"/>l'article L. 100-2.</p>${p('Voir le V de', "l'article L. 100-2.")}`,
        },
        target,
      ]),
    )
    expect(candidates.map((c) => c.proof.citation)).toEqual([
      expect.objectContaining({ cited: "le IV de l'article L. 100-2", paragraph: 1 }),
    ])
  })

  test('lit les renvois après la fermeture d’une citation, y compris sur un autre alinéa', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "« Voir le VI de l'article L. 100-2. » Voir le IV de l'article L. 100-2.",
            "« Voir le VII de l'article L. 100-2.",
            "« Voir le VIII de l'article L. 100-2. » Voir le V de l'article L. 100-2.",
          ),
        },
        target,
      ]),
    )
    expect(candidates.map((c) => [c.proof.subdivision_cited, c.proof.citation])).toEqual([
      [['IV'], expect.objectContaining({ paragraph: 1 })],
      [['V'], expect.objectContaining({ paragraph: 3 })],
    ])
  })

  test('conserve la reprise des guillemets après un br et lit le renvoi hors citation', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: '<p>« Texte cité.<br/>« Voir le V de l’article L. 100-2. » Voir le IV de<br/>l’article L. 100-2.</p>',
        },
        target,
      ]),
    )
    expect(candidates.map((c) => c.proof.citation)).toEqual([
      expect.objectContaining({ cited: "le IV de l'article L. 100-2", paragraph: 1 }),
    ])
  })

  test.each(['III. bis -', 'III bis.', 'III. bis.'])('conserve le suffixe dans « %s »', (heading) => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p("Voir le III bis de l'article L. 100-2.", "Voir le III de l'article L. 100-2."),
        },
        { ...target, html: p('I. Règle.', 'II. Règle.', `${heading} Règle.`) },
      ]),
    )
    expect(candidates.map((c) => c.proof.subdivision_cited)).toEqual([['III']])
    expect(candidates[0]?.proof.subdivisions_found).toContainEqual({ path: ['III bis'], paragraph: 3 })
  })

  test("marque la source incomplète quand l'ancien numéro ne désigne plus de version projetée", () => {
    const expired = { ...target, fin: '2025-01-01' }
    const current = {
      ...target,
      id: 'LEGIARTI000000000003',
      num: 'L100-3',
      debut: '2025-01-01',
      versionIds: [expired.id, 'LEGIARTI000000000003'],
    }
    const { candidates, incomplete } = renvoiSubdivision.scan(
      ctxOf([{ ...source, html: p("Voir le II de l'article L. 100-2.") }, expired, current]),
      { only: new Set([source.id]) },
    )
    expect(candidates).toHaveLength(0)
    expect(incomplete).toEqual([source.id])
  })

  test('reconnaît les ruptures HTML avec attributs, les marqueurs composés et les subdivisions supprimées', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le I de l'article L. 100-2.",
            "Voir le 1 du II de l'article L. 100-2.",
            "Voir le deuxième alinéa de l'article L. 100-2.",
            "Voir le 1° du 1 du III de l'article L. 100-2.",
          ),
        },
        {
          ...target,
          html: '<p>I (Supprimé)<br clear="none"/>II.-1) Règle.</p><p>III. - 1.1°) Règle distincte.</p>',
        },
      ]),
    )
    expect(candidates).toHaveLength(0)
  })

  test('reconnaît les subdivisions supprimées sans ponctuation après leur numéro ou lettre', () => {
    const { candidates } = renvoiSubdivision.scan(
      ctxOf([
        {
          ...source,
          html: p(
            "Voir le 1 du I de l'article L. 100-2.",
            "Voir le a du 2 du I de l'article L. 100-2.",
            "Voir le 4 du I de l'article L. 100-2.",
          ),
        },
        {
          ...target,
          html: p('I. Règle.', '1 (Abrogé)', '2. Règle.', 'a (Supprimé)', '3. Règle.'),
        },
      ]),
    )
    expect(candidates.map((c) => c.proof.subdivision_cited)).toEqual([['I', '4']])
    expect(candidates[0]?.proof.subdivisions_found).toContainEqual({ path: ['I', '1'], paragraph: 2 })
    expect(candidates[0]?.proof.subdivisions_found).toContainEqual({ path: ['I', '2', 'a'], paragraph: 4 })
  })

  test('reste linéaire sur une longue chaîne répétée et reconnaît les chiffres romains courts ou longs', () => {
    const deepChain = `au I${' du I'.repeat(60)}`
    const ctx = ctxOf([
      {
        ...source,
        html: p(
          `Voir ${deepChain} de la loi.`,
          `Voir ${deepChain} sans suite de l'article L. 100-2.`,
          "Voir au a du 1° du I de l'article L. 100-2.",
          "Voir au V de l'article L. 100-2.",
          "Voir au X de l'article L. 100-2.",
          "Voir au XII de l'article L. 100-2.",
          "Voir au B du IV de l'article L. 100-2.",
        ),
      },
      {
        ...target,
        html: p(
          'I. - 1° Règle.',
          'a) Détail.',
          'II. - Règle.',
          'III. - Règle.',
          'IV. - A. Règle.',
          'X. - Règle.',
        ),
      },
    ])
    const start = performance.now()
    const { candidates } = renvoiSubdivision.scan(ctx)
    const elapsedMs = performance.now() - start
    expect(elapsedMs).toBeLessThan(500)
    expect(candidates.map((c) => c.proof.subdivision_cited)).toEqual([['V'], ['XII'], ['IV', 'B']])
  })
})

describe('decret-attendu', () => {
  const base = { etat: 'VIGUEUR', debut: '2020-01-01' }
  const law = {
    ...base,
    id: 'LEGIARTI000000000001',
    num: 'L100-1',
    html: p(
      "Un décret en Conseil d'État fixe les conditions.",
      'Les modalités sont fixées par arrêté du ministre.',
    ),
  }
  const fiscal = {
    ...base,
    id: 'LEGIARTI000000000002',
    num: '197',
    textId: TEXT_B,
    html: p('Un décret fixe les modalités.'),
  }
  const regulatory = {
    ...base,
    id: 'LEGIARTI000000000003',
    num: 'R100-2',
    html: p('Modalités d’application.'),
  }

  test('retient une délégation pure et regroupe les formules par version avec un plafond moyen', () => {
    const { candidates } = decretAttendu.scan(ctxOf([law, regulatory]))
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      type: 'DECRET_ATTENDU',
      signal: 'moyen',
      fingerprintParts: [law.id],
      proof: { regulatory_references_found: 0 },
    })
    expect(candidates[0]?.proof.occurrences).toHaveLength(2)
    expect(candidates[0]?.proof.reading).toContain('hors des codes ingérés')
  })

  test('un article réglementaire d’un autre code écarte le candidat aussi en rejeu ciblé', () => {
    const r = { ...regulatory, html: p("Application de l'article 197 du code général des impôts.") }
    const options = { only: new Set([fiscal.id]), codes: new Set(['CGI']) }
    expect(decretAttendu.scan(ctxOf([fiscal, r]), options).candidates).toHaveLength(0)
    expect(decretAttendu.scan(ctxOf([fiscal, { ...r, fin: '2025-01-01' }]), options).candidates).toHaveLength(
      1,
    )
  })

  test('lit une citation écrite de part et d’autre d’un br avec attributs', () => {
    const r = {
      ...regulatory,
      html: `<p>Voir l'article<br clear="none"/>197 du code général des impôts.</p>`,
    }
    expect(decretAttendu.scan(ctxOf([fiscal, r])).candidates).toHaveLength(0)
  })

  test('lit les liens LEGI même si la version réglementaire est sans texte', () => {
    const empty = { ...regulatory, html: '' }
    const citation = link(empty.id, law.id, law.num)
    expect(decretAttendu.scan(ctxOf([law, empty], [citation])).candidates).toHaveLength(0)
    const { candidates, incomplete } = decretAttendu.scan(ctxOf([law, empty]))
    expect(candidates[0]?.proof.codes_scanned).toContainEqual({
      code: 'CSS',
      date: CODES_FIXTURE[0]?.asOf,
      articles_reglementaires: 0,
      versions_non_examinees: 1,
    })
    expect(incomplete).toEqual([law.id])
  })

  test('une annexe du CGI compte comme règlement et un lien LEGI résout la lignée', () => {
    const annex = { ...regulatory, textId: TEXT_B, num: '10', cgiAnnex: true }
    const previous = { ...fiscal, id: 'LEGIARTI000000000004', debut: '2010-01-01', fin: '2020-01-01' }
    const current = { ...fiscal, versionIds: [previous.id, fiscal.id] }
    const ctx = ctxOf([current, previous, annex], [link(annex.id, previous.id, '197', { targetCid: TEXT_B })])
    expect(decretAttendu.scan(ctx).candidates).toHaveLength(0)
  })

  test('une citation ambiguë ne suffit pas à écarter un candidat législatif', () => {
    const legislative = { ...fiscal, num: '10' }
    const annex = { ...regulatory, textId: TEXT_B, num: '10', cgiAnnex: true, html: p("Voir l'article 10.") }
    const ambiguous = link(annex.id, null, '10', { targetCid: TEXT_B })
    expect(
      decretAttendu.scan(ctxOf([legislative, annex], [ambiguous])).candidates.map((c) => c.sourceId),
    ).toEqual([legislative.id])
    const resolved = link(annex.id, legislative.id, '10', { targetCid: TEXT_B })
    expect(decretAttendu.scan(ctxOf([legislative, annex], [resolved])).candidates).toHaveLength(0)
  })

  test('lit une délégation de part et d’autre d’un br à l’intérieur d’un p', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        { ...law, html: '<p>Un décret<br clear="none"/>fixe les modalités.</p>' },
        { ...fiscal, html: p('Un décret', 'fixe les modalités.') },
      ]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[law.id, 'moyen']])
    expect(candidates[0]?.proof.delegation).toMatchObject({ cited: 'Un décret fixe', paragraph: 1 })
  })

  test('lit les délégations après un guillemet fermant, même sur un autre alinéa', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            '« Un décret fixe le taux. » Un arrêté fixe les délais.',
            '« Un décret fixe les seuils.',
            '« Un décret précise les exceptions. » Un arrêté définit les pièces.',
            '« Un décret fixe le montant.<br/>« Un arrêté fixe le délai. » Un arrêté fixe le taux.',
          ),
        },
      ]),
    )
    expect(candidates[0]?.proof.occurrences).toEqual([
      expect.objectContaining({ cited: 'Un arrêté fixe', paragraph: 1 }),
      expect.objectContaining({ cited: 'Un arrêté définit', paragraph: 3 }),
      expect.objectContaining({ cited: 'Un arrêté fixe', paragraph: 4 }),
    ])
  })

  test('écarte les délégations citées entre guillemets encodés en HTML', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            '&#171; Un décret fixe le seuil.<br/>&#xAB; Un décret fixe le délai. &#187; Un arrêté fixe les délais.',
            '&#xab; Un décret fixe le montant. &#xBB;',
          ),
        },
      ]),
    )
    expect(candidates[0]?.proof.occurrences).toEqual([
      expect.objectContaining({ cited: 'Un arrêté fixe', paragraph: 1 }),
    ])
  })

  test('ne conserve que le passif en cas de chevauchement avec un motif général', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            'Les pièces sont transmises selon les modalités prévues par décret et les copies par arrêté.',
          ),
        },
      ]),
    )
    expect(candidates[0]?.proof.occurrences).toEqual([
      expect.objectContaining({ cited: 'prévues par décret', explicit: true }),
      expect.objectContaining({ cited: 'par arrêté', explicit: false }),
    ])
  })

  test.each(["n'est pas", 'ne peut pas être', "n'est plus", 'ne peut en aucun cas être'])(
    'écarte la délégation niée (%s), y compris le motif indirect imbriqué',
    (negative) => {
      const { candidates } = decretAttendu.scan(
        ctxOf([
          { ...law, html: p(`La liste ${negative} fixée par décret.`) },
          { ...fiscal, html: p('La liste est fixée par décret.') },
        ]),
      )
      expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[fiscal.id, 'moyen']])
    },
  )

  test('écarte une négation « en aucun cas » placée en tête de phrase', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        { ...law, html: p("En aucun cas la liste n'est fixée par décret.") },
        { ...fiscal, html: p("En aucun cas, la liste n'est fixée par décret. Le taux est fixé par arrêté.") },
      ]),
    )
    expect(candidates.map((c) => c.sourceId)).toEqual([fiscal.id])
    expect(candidates[0]?.proof.occurrences).toEqual([expect.objectContaining({ cited: 'fixé par arrêté' })])
  })

  test('conserve une délégation affirmative dans le complément d’un verbe nié', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            'En aucun cas les aides ne dépassent le plafond fixé par décret.',
            'Les aides ne dépassent pas le plafond fixé par arrêté.',
          ),
        },
      ]),
    )
    expect(candidates[0]?.proof.occurrences).toEqual([
      expect.objectContaining({ cited: 'fixé par décret', explicit: true }),
      expect.objectContaining({ cited: 'fixé par arrêté', explicit: true }),
    ])
  })

  test('un article numérique du CGI sans rattachement connu ne porte pas de candidat', () => {
    const { candidates, incomplete } = decretAttendu.scan(ctxOf([{ ...fiscal, cgiAnnex: null }]))
    expect(candidates).toEqual([])
    expect(incomplete).toEqual([fiscal.id])
  })

  test('conserve à indice faible les délégations passives facultatives', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p('Les modalités peuvent être fixées par décret.', 'La liste peut être fixée par décret.'),
        },
        { ...fiscal, html: p('Les modalités sont fixées par décret.') },
      ]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([
      [law.id, 'faible'],
      [fiscal.id, 'moyen'],
    ])
    expect(candidates[0]?.proof.occurrences).toHaveLength(2)
  })

  test('compte seulement les versions réglementaires lues à la date du candidat', () => {
    const expired = {
      ...regulatory,
      id: 'LEGIARTI000000000004',
      fin: '2026-07-01',
      html: p("Voir l'article 197 du code général des impôts."),
    }
    const later = { ...regulatory, debut: '2026-07-01', versionIds: [expired.id, regulatory.id] }
    const unchanged = { ...regulatory, id: 'LEGIARTI000000000005', num: 'D100-2' }
    const codes = CODES_FIXTURE.map((code) => ({
      ...code,
      asOf: code.textId === TEXT_A ? '2026-07-01' : '2026-06-01',
    }))
    const { candidates, incomplete } = decretAttendu.scan(
      ctxOf([fiscal, expired, later, unchanged], [], [], codes),
    )
    expect(candidates[0]?.signal).toBe('faible')
    expect(candidates[0]?.proof.codes_scanned).toContainEqual({
      code: 'CSS',
      date: '2026-07-01',
      articles_reglementaires: 1,
      versions_non_examinees: 1,
    })
    expect(incomplete).toEqual([fiscal.id])
  })

  test('compte une version numérique du CGI dont le rattachement historique est inconnu', () => {
    const unplaced = { ...regulatory, textId: TEXT_B, num: '10', cgiAnnex: null, fin: '2026-07-01' }
    const codes = CODES_FIXTURE.map((code) => ({
      ...code,
      asOf: code.textId === TEXT_A ? '2026-06-01' : '2026-07-01',
    }))
    const { candidates, incomplete } = decretAttendu.scan(ctxOf([law, unplaced], [], [], codes))
    expect(candidates[0]?.signal).toBe('faible')
    expect(candidates[0]?.proof.codes_scanned).toContainEqual({
      code: 'CGI',
      date: '2026-07-01',
      articles_reglementaires: 0,
      versions_non_examinees: 1,
    })
    expect(incomplete).toEqual([law.id])
  })

  test('compte le rattachement inconnu à la date de projection sans lire ses citations', () => {
    const unplaced = {
      ...regulatory,
      textId: TEXT_B,
      num: '10',
      cgiAnnex: null,
      html: p("Voir l'article L. 100-1 du code de la sécurité sociale."),
    }
    const { candidates, incomplete } = decretAttendu.scan(
      ctxOf([law, unplaced], [link(unplaced.id, law.id, law.num)]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[law.id, 'faible']])
    expect(candidates[0]?.proof.codes_scanned).toContainEqual({
      code: 'CGI',
      date: CODES_FIXTURE[1]?.asOf,
      articles_reglementaires: 0,
      versions_non_examinees: 1,
    })
    expect(incomplete).toEqual([law.id, unplaced.id])
  })

  test('une date qui précise la loi citée ne date pas l’arrêté', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            'La liste est fixée par arrêté du ministre chargé des finances en application de la loi du 20 juin 2000.',
          ),
        },
        {
          ...fiscal,
          html: p('La liste est fixée par arrêté du ministre chargé des finances du 20 juin 2000.'),
        },
      ]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[law.id, 'moyen']])
  })

  test('distingue un arrêté daté après la qualification du ministre d’une délégation', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        { ...law, html: p('La liste est fixée par arrêté du ministre chargé des finances du 20 juin 2000.') },
        { ...fiscal, html: p('La liste est fixée par arrêté du ministre chargé des finances.') },
      ]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[fiscal.id, 'moyen']])
  })

  test('distingue la date de l’arrêté du ministre de l’intérieur de la date d’une loi citée', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p("La liste est fixée par arrêté du ministre de l'intérieur du 20 juin 2000."),
        },
        {
          ...fiscal,
          html: p(
            "Le délai est fixé par arrêté du ministre de l'intérieur.",
            "La liste est fixée par arrêté du ministre de l'intérieur en application de la loi du 20 juin 2000.",
          ),
        },
      ]),
    )
    expect(candidates.map((c) => c.sourceId)).toEqual([fiscal.id])
    expect(candidates[0]?.proof.occurrences).toHaveLength(2)
  })

  test('les actes datés, les décrets-lois et les citations sont écartés, les délégations indirectes sont faibles', () => {
    const { candidates } = decretAttendu.scan(
      ctxOf([
        {
          ...law,
          html: p(
            'Les conditions sont fixées par décret du 20 juin 2000.',
            'Les titres sont prévus par le décret-loi du 26 mars 1852.',
            "Les travaux prescrits par l'arrêté ont été terminés.",
            'Insérer « Un décret fixe les règles. »',
          ),
        },
        { ...fiscal, html: p('Le ministre peut fixer, par arrêté, les modalités.') },
      ]),
    )
    expect(candidates.map((c) => [c.sourceId, c.signal])).toEqual([[fiscal.id, 'faible']])
  })
})

describe('definitions', () => {
  const cible = (
    id: string,
    html: string,
    debut = '2020-01-01',
    fin: string | null = null,
    versionIds = [id],
  ) => ({
    id,
    num: 'L200-1',
    etat: fin ? 'VIGUEUR' : debut > '2026-11-25' ? 'VIGUEUR_DIFF' : 'VIGUEUR',
    debut,
    fin: fin ?? '2999-01-01',
    html,
    versionIds,
  })
  const source = (html: string, extra = {}) => ({
    id: 'LEGIARTI000000000101',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html,
    ...extra,
  })
  const renvoi = "<p>Les revenus d'activité au sens de l'article L. 200-1 sont déclarés.</p>"

  test('une définition dans un règlement ne se cherche pas dans le code source', () => {
    const text = "Les travailleurs au sens de l'article L. 200-1 et au 2 de l'article L. 200-3"
    const target = cible('LEGIARTI000000000201', '<p>Les cotisations sont dues.</p>')
    const scan = (suffix: string) => scanDefinitions(ctxOf([source(p(text + suffix)), target]))
    expect(scan(' du règlement (UE).').candidates).toHaveLength(0)
    expect(scan(' du présent code.').candidates).toHaveLength(1)
  })

  test('une notion présente dans l’article cité ne donne rien', () => {
    const ctx = ctxOf([
      source(renvoi),
      cible('LEGIARTI000000000201', "<p>Les revenus d'activité comprennent…</p>"),
    ])
    const r = scanDefinitions(ctx)
    expect(r.candidates).toHaveLength(0)
    expect(r.stats.notions_presentes).toBe(1)
  })

  test('une forme voisine suffit (préfixe de 6 lettres sans accents)', () => {
    const ctx = ctxOf([
      source("<p>Les contribuables domiciliés en France au sens de l'article L. 200-1 déclarent.</p>"),
      cible('LEGIARTI000000000201', '<p>Le domicile fiscal est…</p>'),
    ])
    expect(scanDefinitions(ctx).candidates).toHaveLength(0)
  })

  test('une notion absente aujourd’hui est un indice faible', () => {
    const ctx = ctxOf([
      source(renvoi),
      cible('LEGIARTI000000000201', "<p>Les cotisations sont assises sur l'assiette.</p>"),
    ])
    const [c, ...rest] = scanDefinitions(ctx).candidates
    expect(rest).toHaveLength(0)
    expect(c?.type).toBe('NUMEROTATION')
    expect(c?.subtype).toBe('renvoi_sans_definition')
    expect(c?.signal).toBe('faible')
    expect(c?.claim).toStartWith('Au 2026-11-25')
    expect(c?.claim).toContain('« revenu »')
  })

  test('une version à venir qui abandonne la notion est un indice moyen, daté de son début', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const ctx = ctxOf([
      source(renvoi),
      cible(ids[0] as string, "<p>Les revenus d'activité comprennent…</p>", '2020-01-01', '2027-01-01', ids),
      cible(ids[1] as string, '<p>Le gestionnaire est assimilé au bailleur.</p>', '2027-01-01', null, ids),
    ])
    const [c, ...rest] = scanDefinitions(ctx).candidates
    expect(rest).toHaveLength(0)
    expect(c?.signal).toBe('moyen')
    expect(c?.claim).toStartWith('À compter du 2027-01-01')
    expect(c?.legalUnits).toEqual(['LEGIARTI000000000101@2020-01-01', 'LEGIARTI000000000202@2027-01-01'])
  })

  test('une date n’est pas jugée si l’article citant n’est plus en vigueur ce jour-là', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const src = ['LEGIARTI000000000101', 'LEGIARTI000000000102']
    const ctx = ctxOf([
      source(renvoi, { fin: '2027-01-01', versionIds: src }),
      {
        id: src[1] as string,
        num: 'L100-1',
        etat: 'VIGUEUR_DIFF',
        debut: '2027-01-01',
        html: '<p>Nouveau texte.</p>',
        versionIds: src,
      },
      cible(ids[0] as string, "<p>Les revenus d'activité comprennent…</p>", '2020-01-01', '2027-01-01', ids),
      cible(ids[1] as string, '<p>Le gestionnaire est assimilé au bailleur.</p>', '2027-01-01', null, ids),
    ])
    const r = scanDefinitions(ctx)
    expect(r.candidates).toHaveLength(0)
  })

  test('une date écartée après le remplacement du texte citant ne renforce pas l’indice', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const src = ['LEGIARTI000000000101', 'LEGIARTI000000000102']
    const ctx = ctxOf([
      source(renvoi, { versionIds: src }),
      source('<p>Nouveau texte.</p>', {
        id: src[1],
        etat: 'VIGUEUR_DIFF',
        debut: '2027-01-01',
        versionIds: src,
      }),
      cible(ids[0] as string, '<p>Sans rapport.</p>', '2020-01-01', '2027-01-01', ids),
      cible(ids[1] as string, "<p>Les revenus d'activité comprennent…</p>", '2027-01-01', null, ids),
    ])
    const { candidates, stats } = scanDefinitions(ctx)
    expect(stats.dates_source_modifiee).toBe(1)
    expect(candidates.map((c) => c.signal)).toEqual(['faible'])
    expect(candidates[0]?.proof.other_version_with_notion).toBeNull()
  })

  test('une version renumérotée ne donne pas de candidat pour l’ancien numéro', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const ctx = ctxOf([
      source(renvoi),
      cible(ids[0] as string, "<p>Les revenus d'activité comprennent…</p>", '2020-01-01', '2027-01-01', ids),
      { ...cible(ids[1] as string, '<p>Sans rapport.</p>', '2027-01-01', null, ids), num: 'L200-2' },
    ])
    const { candidates, stats } = scanDefinitions(ctx)
    expect(stats.dates_jugees).toBe(1)
    expect(candidates).toHaveLength(0)
  })

  test('une version à venir qui ne peut pas entrer en vigueur n’est pas une cible', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const ctx = ctxOf([
      source(renvoi),
      cible(ids[0] as string, "<p>Les revenus d'activité comprennent…</p>", '2020-01-01', '2027-01-01', ids),
      { ...cible(ids[1] as string, '<p>Sans la notion.</p>', '2027-01-01', null, ids), etat: 'MODIFIE' },
    ])
    expect(scanDefinitions(ctx).candidates).toHaveLength(0)
  })

  test('une version mort-née de l’article citant ne suspend pas le contrôle', () => {
    const ids = ['LEGIARTI000000000201', 'LEGIARTI000000000202']
    const src = ['LEGIARTI000000000101', 'LEGIARTI000000000102']
    const ctx = ctxOf([
      source(renvoi, { versionIds: src }),
      {
        id: src[1] as string,
        num: 'L100-1',
        etat: 'MODIFIE_MORT_NE',
        debut: '2026-12-15',
        html: '<p>Autre texte.</p>',
        versionIds: src,
      },
      cible(ids[0] as string, "<p>Les revenus d'activité comprennent…</p>", '2020-01-01', '2027-01-01', ids),
      cible(ids[1] as string, '<p>Le gestionnaire est assimilé au bailleur.</p>', '2027-01-01', null, ids),
    ])
    const [c] = scanDefinitions(ctx).candidates
    expect(c?.claim).toStartWith('À compter du 2027-01-01')
    // L'empreinte désigne la version citée, pas la date de projection.
    expect(c?.fingerprintParts).toEqual([
      'definition',
      'LEGIARTI000000000101',
      'LEGIARTI000000000202',
      'revenus activite',
    ])
  })

  describe('codes projetés à des dates différentes', () => {
    // CSS (TEXT_A) projeté au 09/12, CGI (TEXT_B) au 25/11.
    const codes = CODES_FIXTURE.map((c) => ({ ...c, asOf: c.code === 'CSS' ? '2026-12-09' : '2026-11-25' }))
    const avec = "<p>Les revenus d'activité comprennent…</p>"
    const sans = '<p>Sans rapport.</p>'

    const renvoiAuCss = source(
      "<p>Les revenus d'activité au sens de l'article L. 200-1 du code de la sécurité sociale sont imposés.</p>",
      { num: '10', textId: TEXT_B },
    )

    test('une absence de la notion entre les deux projections donne un candidat', () => {
      const first = 'LEGIARTI000000000401'
      const intermediate = 'LEGIARTI000000000402'
      const last = 'LEGIARTI000000000403'
      const ids = [first, intermediate, last]
      const ctx = ctxOf(
        [
          renvoiAuCss,
          cible(first, avec, '2020-01-01', '2026-11-30', ids),
          { ...cible(intermediate, sans, '2026-11-30', '2026-12-05', ids), etat: 'MODIFIE' },
          cible(last, avec, '2026-12-05', null, ids),
        ],
        [],
        [],
        codes,
      )
      const { candidates, stats } = scanDefinitions(ctx)
      expect(stats.dates_jugees).toBe(3)
      expect(candidates).toHaveLength(1)
      expect(candidates[0]?.legalUnits[1]).toBe(`${intermediate}@2026-11-30`)
      expect(candidates[0]?.claim).toStartWith('À compter du 2026-11-30')
    })

    test('le contexte garde le texte d’une version intermédiaire hors des projections', () => {
      const id = 'LEGIARTI000000000401'
      const ctx = ctxOf([{ ...cible(id, avec, '2026-11-30', '2026-12-05'), etat: 'MODIFIE' }], [], [], codes)
      expect(ctx.versions.get(id)?.contentText).toContain("revenus d'activité")
      expect(ctx.inForce).toHaveLength(0)
    })

    test('le numéro applicable au code citant est résolu même si sa lignée a pris fin depuis', () => {
      const id = 'LEGIARTI000000000401'
      const ctx = ctxOf(
        [renvoiAuCss, { ...cible(id, sans, '2020-01-01', '2026-12-01'), etat: 'ABROGE' }],
        [],
        [],
        codes,
      )
      const { candidates } = scanDefinitions(ctx)
      expect(candidates).toHaveLength(1)
      expect(candidates[0]?.legalUnits[1]).toBe(`${id}@2020-01-01`)
      expect(candidates[0]?.claim).toStartWith('Au 2026-11-25')
    })

    test('une lignée qui portera le numéro après les deux projections est résolue', () => {
      const id = 'LEGIARTI000000000401'
      const ctx = ctxOf([renvoiAuCss, cible(id, sans, '2027-01-01')], [], [], codes)
      const { candidates } = scanDefinitions(ctx)
      expect(candidates).toHaveLength(1)
      expect(candidates[0]?.legalUnits[1]).toBe(`${id}@2027-01-01`)
      expect(candidates[0]?.claim).toStartWith('À compter du 2027-01-01')
    })

    test('source projetée après la cible : la version citée est celle du jour de la source', () => {
      const ids = ['LEGIARTI000000000301', 'LEGIARTI000000000302']
      const ctx = ctxOf(
        [
          source(
            "<p>Les revenus d'activité au sens de l'article 200 du code général des impôts sont déclarés.</p>",
          ),
          {
            id: ids[0] as string,
            num: '200',
            etat: 'MODIFIE',
            debut: '2020-01-01',
            fin: '2026-12-01',
            html: avec,
            textId: TEXT_B,
            versionIds: ids,
          },
          {
            id: ids[1] as string,
            num: '200',
            etat: 'VIGUEUR',
            debut: '2026-12-01',
            html: sans,
            textId: TEXT_B,
            versionIds: ids,
          },
        ],
        [],
        [],
        codes,
      )
      const [c, ...rest] = scanDefinitions(ctx).candidates
      expect(rest).toHaveLength(0)
      expect(c?.claim).toStartWith('Au 2026-12-09')
      expect(c?.legalUnits[1]).toBe('LEGIARTI000000000302@2026-12-01')
    })

    test('source projetée avant la cible : la version close de la cible est chargée et jugée', () => {
      const ids = ['LEGIARTI000000000401', 'LEGIARTI000000000402']
      const ctx = ctxOf(
        [
          {
            id: 'LEGIARTI000000000111',
            num: '10',
            etat: 'VIGUEUR',
            debut: '2020-01-01',
            html: "<p>Les revenus d'activité au sens de l'article L. 200-1 du code de la sécurité sociale sont imposés.</p>",
            textId: TEXT_B,
          },
          { ...cible(ids[0] as string, sans, '2020-01-01', '2026-12-01', ids), etat: 'MODIFIE' },
          cible(ids[1] as string, avec, '2026-12-01', null, ids),
        ],
        [],
        [],
        codes,
      )
      expect(ctx.versions.get(ids[0] as string)?.contentText).not.toBe('')
      const [c, ...rest] = scanDefinitions(ctx).candidates
      expect(rest).toHaveLength(0)
      expect(c?.claim).toStartWith('Au 2026-11-25')
      expect(c?.signal).toBe('moyen')
      expect(c?.legalUnits[1]).toBe('LEGIARTI000000000401@2020-01-01')
    })
  })

  test('une liste d’articles n’est pas jugée', () => {
    const ctx = ctxOf([
      source("<p>Les revenus d'activité au sens des articles L. 200-1 et L. 200-2 sont déclarés.</p>"),
      cible('LEGIARTI000000000201', '<p>Sans rapport.</p>'),
    ])
    expect(scanDefinitions(ctx).stats.renvois_au_sens).toBe(0)
  })
})

describe('datation des renvois morts et des périodes échues', () => {
  const source = (debut: string) => ({
    id: 'LEGIARTI000000000001',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut,
    html: p("Les conditions de l'article L. 200-1 du présent code sont applicables."),
  })
  const dead = (fin: string | null) => ({
    id: 'LEGIARTI000000000020',
    num: 'L200-1',
    etat: 'ABROGE',
    debut: '2000-01-01',
    fin,
  })
  const links = [link('LEGIARTI000000000001', 'LEGIARTI000000000020', 'L200-1')]

  test.each([
    // [début de la version citante, fin de la cible, date de rupture, jours au 25/11/2026]
    ['2010-01-01', '2026-11-15', '2026-11-15', 10],
    ['2026-11-20', '2018-01-01', '2026-11-20', 5],
    ['2026-11-25', '2018-01-01', '2026-11-25', 0],
  ])('version citante du %s, cible finie le %s', (debut, fin, since, days) => {
    const ctx = ctxOf([source(debut), dead(fin)], links)
    for (const { candidates } of [scanLiens(ctx), scanTexte(ctx)])
      expect(candidates[0]?.proof).toMatchObject({ broken_since: since, broken_days: days })
  })

  test.each([null, '2999-01-01', '2026-11-26'])(
    'une fin inconnue ou postérieure à la projection (%s) laisse la date de la version citante',
    (fin) => {
      expect(brokenSince([fin], '2026-11-20', '2026-11-25')).toEqual({
        broken_since: '2026-11-20',
        broken_days: 5,
      })
      expect(brokenSince([fin], null, '2026-11-25')).toEqual({ broken_since: null, broken_days: null })
    },
  )

  test('une période échue est datée, un montant en francs ne l’est pas', () => {
    const { candidates } = scanCaduc(
      ctxOf([{ ...source('2020-01-01'), html: p('Applicable jusqu’au 15 novembre 2026, pour 100 francs.') }]),
    )
    expect(candidates.map((c) => [c.subtype, c.proof.expired_since, c.proof.expired_days])).toEqual([
      ['periode_echue', '2026-11-15', 10],
      ['montant_en_francs', undefined, undefined],
    ])
  })
})
