import { expect, test } from 'bun:test'
import { findingEvidence } from '@bugdeloi/core/finding-certificate'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import d161 from '../../fixtures/renvoi-d161.json'
import fixture from '../../fixtures/renvoi-r742.json'
import { hashOf } from '../certificate.ts'
import { buildCertificate, fingerprintOf } from '../certificate-builder.ts'
import { type ArticleRow, buildContext } from '../context.ts'
import { CODES_FIXTURE, TEXT_A, TEXT_B } from '../fixtures.ts'
import { ordinalReferencesIn } from '../ordinal-refs.ts'
import { compareProofs } from '../replay.ts'
import type { LinkRow } from '../types.ts'
import {
  detector,
  type HistoricalText,
  planReferences,
  readOrdinalSegments,
  scan,
} from './renvoi-temporel.ts'

interface Row extends ArticleRow, HistoricalText {
  citations: LinkRow[]
}
function context(rows: Row[]) {
  const contents = rows.map(({ id, contentText, contentHtml }) => ({ id, contentText, contentHtml }))
  const ctx = buildContext({
    codes: CODES_FIXTURE,
    articles: rows,
    contents,
    citations: rows.flatMap((r) => r.citations),
    endOfLife: [],
  })
  const texts = new Map<string, HistoricalText>(rows.map((r) => [r.id, r]))
  return { ctx, texts }
}
const run = ({ ctx, texts }: ReturnType<typeof context>) =>
  scan(ctx, {}, { plan: planReferences(ctx), texts })

test('lit les listes d’alinéas en préfixe et après le numéro, y compris le deuxième article', () => {
  const a = ordinalReferencesIn(
    'Selon les dispositions des articles R. 742-6 (2e, 3e, 4e, 5e et 7e alinéa), R. 742-7 (1er et 2e alinéa) et R. 742-8 (première phrase du 1er, 2e et 3e alinéa).',
  )
  expect(a.references.map((r) => [r.citation.num, r.ranks])).toEqual([
    ['r742-6', [2, 3, 4, 5, 7]],
    ['r742-7', [1, 2]],
  ])
  expect(a.incomplete).toBe(true)
  expect(ordinalReferencesIn("au dernier alinéa du I de l'article R. 1-1.")).toEqual({
    references: [],
    incomplete: true,
  })
  expect(
    ordinalReferencesIn("Les taux mentionnés aux 2e et septième alinéas de l'article R. 1-1.").references.map(
      (r) => r.ranks,
    ),
  ).toEqual([[2, 7]])
  expect(
    ordinalReferencesIn("Les taux mentionnés du 2e au 7e alinéa de l'article R. 1-1.").references,
  ).toEqual([])
  expect(
    ordinalReferencesIn(
      "D'après l'article R. 1-1 (7e alinéa) et R. 1-2 (2e alinéa) du code du travail.",
    ).references.map((r) => r.citation.designation.kind),
  ).toEqual(['code', 'code'])
  expect(ordinalReferencesIn("D'après l'article R. 1-1 (7e alinéa).", () => true).references).toEqual([])
})

test('les plages ordinales en préfixe ne deviennent pas des rangs isolés', () => {
  for (const range of [
    'entre le deuxième et le septième alinéa',
    'entre les deuxième et septième alinéas',
    'du deuxième alinéa au septième alinéa',
    'de la deuxième à la septième alinéa',
    'du 2e au 7e alinéa',
  ]) {
    expect(ordinalReferencesIn(`Les dispositions comprises ${range} de l'article R. 1-2.`)).toEqual({
      references: [],
      incomplete: true,
    })
  }
  const result = run(
    context(
      sample(
        undefined,
        undefined,
        "Les dispositions comprises entre le premier et le deuxième alinéa de l'article R. 1-2 sont applicables.",
      ),
    ),
  )
  expect(result.candidates).toHaveLength(0)
  expect(result.incomplete).toContain(SOURCE)
})

test('R742-21-4 : quatre versions réelles de R742-6, le rang 7 devient 8 en janvier 2019', () => {
  const { ctx, texts } = context(fixture.rows)
  const sourceId = 'LEGIARTI000006752540'
  const result = run({ ctx, texts })
  expect(result.candidates).toHaveLength(1)
  const p = result.candidates[0]!
  expect(p.sourceId).toBe(sourceId)
  expect(p.subtype).toBe('subdivision_deplacee')
  expect(p.proof).toMatchObject({
    rank_cited: 7,
    rank_observed: 8,
    target_initial: { id: 'LEGIARTI000006752526' },
    target: { id: 'LEGIARTI000037941993' },
    ordinal_anchor: {
      rank: 7,
    },
    current_ordinal: {
      rank: 7,
    },
    history: [
      { id: 'LEGIARTI000006752526', ordinal: { rank: 7 } },
      { id: 'LEGIARTI000023416527', ordinal: { rank: 7 } },
      { id: 'LEGIARTI000034622983', ordinal: { rank: 7 } },
      { id: 'LEGIARTI000037941993', ordinal: { rank: 8 } },
    ],
  })
  const provenance = (p.proof.target as { provenance: HistoricalText['provenance'] }).provenance
  expect(
    provenance.some((d) => d.typeLien === 'MODIFIE' && d.sens === 'cible' && d.targetTextNum === '2018-1255'),
  ).toBe(true)
  // LEGI conserve aussi le lien historique de la source vers le premier identifiant cible.
  expect(p.proof.source_citation_links).toEqual(['LEGIARTI000006752526'])
  for (const r of fixture.rows) expect(sha256Hex(r.contentText)).toBe(r.textSha256)
  expect((p.proof.ordinal_anchor as { text: string }).text).toContain(
    'justification préalable du versement des cotisations',
  )
  expect((p.proof.current_ordinal as { text: string }).text).toContain(
    'Les apprentis et bénéficiaires de contrat de professionnalisation',
  )
  const fingerprint = fingerprintOf(detector, p)
  const cert = buildCertificate(detector, p, fingerprint, ctx, null, 'fixture')
  const shown = findingEvidence(cert).excerpts.map((e) => e.marked)
  expect(shown).toContain((p.proof.ordinal_anchor as { text: string }).text)
  expect(shown).toContain((p.proof.current_ordinal as { text: string }).text)
  const opts = { only: new Set([sourceId]), fresh: true }
  const replay = scan(ctx, opts, { plan: planReferences(ctx, opts), texts })
  expect(fingerprintOf(detector, replay.candidates[0]!)).toBe(fingerprint)
  expect(compareProofs(cert.proof, cert.proof_sha256, replay.candidates[0]?.proof).same).toBe(true)
  expect(hashOf(replay.candidates[0]?.proof)).toBe(cert.proof_sha256)
  // Cette fixture volontairement restreinte n'inclut pas les deux autres articles cités.
  expect(result.incomplete).toContain(sourceId)
})

const SOURCE = 'LEGIARTI000000000101'
const PREVIOUS = 'LEGIARTI000000000102'
const CURRENT = 'LEGIARTI000000000103'
const EDITED = 'LEGIARTI000000000104'
const OTHER = 'LEGIARTI000000000105'
const citations = "Les dispositions du deuxième alinéa de l'article R. 1-2 sont applicables."
function row(
  id: string,
  num: string,
  dateDebut: string,
  dateFin: string,
  lines: string[],
  extra: Partial<Row> = {},
): Row {
  const contentHtml = lines.map((line) => '<p>' + line + '</p>').join('')
  const contentText = normalizeLegalText(contentHtml)
  return {
    id,
    textId: TEXT_A,
    num,
    etat: dateFin === '2999-01-01' ? 'VIGUEUR' : 'MODIFIE',
    dateDebut,
    dateFin,
    contentText,
    contentHtml,
    textSha256: sha256Hex(contentText),
    versionIds: [id],
    notaHtml: null,
    provenance: [],
    citations: [],
    ...extra,
  }
}
function sample(
  old = ['Le délai est de cinq jours.', 'Le montant est fixé à 20 euros.', 'La demande est écrite.'],
  next = [
    'Un nouveau cas est prévu.',
    'Le délai est de cinq jours.',
    'Le montant est fixé à 20 euros.',
    'La demande est écrite.',
  ],
  sourceText = citations,
) {
  return [
    row(SOURCE, 'R1-1', '2020-01-01', '2999-01-01', [sourceText]),
    row(PREVIOUS, 'R1-2', '2010-01-01', '2022-01-01', old, { versionIds: [PREVIOUS, CURRENT] }),
    row(CURRENT, 'R1-2', '2022-01-01', '2999-01-01', next, { versionIds: [PREVIOUS, CURRENT] }),
  ]
}
test('insertion avant/ après le passage : seul le déplacement du rang exact est signalé', () => {
  const movement = run(context(sample()))
  expect(movement.candidates).toHaveLength(1)
  expect(movement.candidates[0]?.proof.rank_observed).toBe(3)
  const stable = run(
    context(
      sample(undefined, [
        'Le délai est de cinq jours.',
        'Le montant est fixé à 20 euros.',
        'La demande est écrite.',
        'Un nouveau cas est prévu.',
      ]),
    ),
  )
  expect(stable.candidates).toHaveLength(0)
  expect(stable.stats.stables).toBe(1)
  expect(stable.incomplete).not.toContain(SOURCE)
})

test('un texte modifié à rang inchangé ou dupliqué ne prouve aucune identité', () => {
  for (const next of [
    ['Le délai est de cinq jours.', 'Le montant est fixé à 30 euros.', 'La demande est écrite.'],
    ['Le montant est fixé à 20 euros.', 'Le délai est de cinq jours.', 'Le montant est fixé à 20 euros.'],
  ]) {
    const result = run(context(sample(undefined, next)))
    expect(result.candidates).toHaveLength(0)
    expect(result.incomplete).toContain(SOURCE)
  }
})
test('un trou, un chevauchement, un texte absent ou une empreinte différente rendent le renvoi incomplet', () => {
  for (const changes of [
    { dateFin: '2021-12-01' },
    { dateFin: '2023-01-01' },
    { versionIds: [PREVIOUS, CURRENT, OTHER] },
  ]) {
    const rows = sample()
    Object.assign(rows[1]!, changes)
    const r = run(context(rows))
    expect(r.candidates).toHaveLength(0)
    expect(r.incomplete).toContain(SOURCE)
  }
  const missing = context(sample())
  missing.texts.delete(PREVIOUS)
  expect(run(missing).incomplete).toContain(SOURCE)
  expect(run(missing).candidates).toHaveLength(0)
  const altered = context(sample())
  const previous = altered.texts.get(PREVIOUS)!
  altered.texts.set(PREVIOUS, { ...previous, contentText: 'Texte modifié.' })
  expect(run(altered).incomplete).toContain(SOURCE)
  expect(run(altered).candidates).toHaveLength(0)
})
test('une version éligible supplémentaire sans bornes ne peut être ignorée (source ou cible)', () => {
  for (const inSource of [false, true]) {
    for (const missing of [{ dateDebut: null }, { dateFin: null }]) {
      const rows = sample()
      const lineage = inSource ? [SOURCE, OTHER] : [PREVIOUS, CURRENT, OTHER]
      for (const r of rows.filter((r) => lineage.includes(r.id))) r.versionIds = lineage
      rows.push(
        row(
          OTHER,
          inSource ? 'R1-1' : 'R1-2',
          '2015-01-01',
          '2016-01-01',
          ['Version connue dont la datation est incomplète.'],
          { versionIds: lineage, ...missing },
        ),
      )
      const result = run(context(rows))
      expect(result.candidates).toHaveLength(0)
      expect(result.incomplete).toContain(SOURCE)
    }
  }
})
test('seul un homonyme entièrement daté et déjà clos peut être écarté', () => {
  const rows = sample()
  const autre = row(OTHER, 'R1-2', '1900-01-01', '2020-01-01', ['Autre article.'], { etat: 'TRANSFERE' })
  expect(run(context([...rows, autre])).candidates).toHaveLength(1)
  for (const modification of [
    { dateDebut: null },
    { dateFin: null },
    { dateFin: '2020-01-02' },
    { dateFin: '2999-01-01', etat: 'VIGUEUR' },
    { versionIds: [OTHER, EDITED] },
  ]) {
    const result = run(context([...rows, { ...autre, ...modification }]))
    expect(result.candidates).toHaveLength(0)
    expect(result.incomplete).toContain(SOURCE)
  }
  // Un homonyme de l'autre code n'est pas choisi à la place de la lignée CSS.
  const crossCode = sample()
  crossCode.push(row(OTHER, 'R1-2', '2010-01-01', '2999-01-01', ['Autre code.'], { textId: TEXT_B }))
  expect(run(context(crossCode)).candidates[0]?.proof.target).toMatchObject({ id: CURRENT, text_id: TEXT_A })
  crossCode[0]!.citations.push({
    articleId: SOURCE,
    typeLien: 'CITATION',
    sens: 'source',
    targetId: OTHER,
    targetCid: TEXT_B,
    targetNum: 'R1-2',
    targetNature: 'CODE',
    label: null,
  })
  expect(run(context(crossCode)).candidates).toHaveLength(0)
  expect(run(context(crossCode)).incomplete).toContain(SOURCE)
})
test('la version citante amendée ou explicitement historique ne tranche pas la date du renvoi', () => {
  const rows = sample()
  rows[0]!.versionIds = [EDITED, SOURCE]
  rows.push(
    row(EDITED, 'R1-1', '2010-01-01', '2020-01-01', ['Autre texte.'], { versionIds: [EDITED, SOURCE] }),
  )
  expect(run(context(rows)).candidates).toHaveLength(0)
  expect(run(context(rows)).incomplete).toContain(SOURCE)
  const historical = run(
    context(
      sample(
        undefined,
        undefined,
        citations.replace('sont applicables', 'dans leur rédaction antérieure sont applicables'),
      ),
    ),
  )
  expect(historical.candidates).toHaveLength(0)
  expect(historical.incomplete).toContain(SOURCE)
  const temporal = sample()
  temporal[0]!.notaHtml = '<p>Disposition transitoire.</p>'
  expect(run(context(temporal)).incomplete).toContain(SOURCE)
  expect(run(context(temporal)).candidates).toHaveLength(0)
})
test('un saut au sein d’un paragraphe, un tableau ou une liste n’est pas un rang certifiable', () => {
  const cases = [
    '<p>Un texte.<br>Deux lignes.</p>',
    '<table><tr><td>Une cellule.</td></tr></table>',
    '<p>1° Liste.</p>',
    '<p>Suite cf.</p>',
  ]
  for (const contentHtml of cases) {
    const contentText = normalizeLegalText(contentHtml)
    const v = row(PREVIOUS, 'R1-2', '2010-01-01', '2022-01-01', [], {
      contentHtml,
      contentText,
      textSha256: sha256Hex(contentText),
    })
    const { ctx, texts } = context([v])
    expect(readOrdinalSegments(ctx.versions.get(PREVIOUS)!, texts.get(PREVIOUS))).toBeNull()
  }
})

// Projection locale DILA LEGI au 26/12/2026. Le premier <p> reste indivis de 2020 à 2026.
function historiqueD161(): Row[] {
  return d161.map((v) => ({
    ...v,
    contentText: normalizeLegalText(v.contentHtml),
    provenance: [],
    citations:
      v.id === 'LEGIARTI000032973792'
        ? [
            {
              articleId: v.id,
              typeLien: 'CITATION',
              sens: 'source',
              targetId: 'LEGIARTI000006741280',
              targetNum: 'L161-36-3',
              targetCid: TEXT_A,
              targetNature: null,
              label: null,
            },
          ]
        : [],
  }))
}

test('D161-13-5 : la publication change de rang absolu dans le I de L161-36-3', () => {
  const rows = historiqueD161()
  const result = run(context(rows))
  expect(result.candidates).toHaveLength(1)
  const p = result.candidates[0]!
  expect(p.sourceId).toBe('LEGIARTI000032973792')
  expect(p.proof).toMatchObject({
    rank_cited: 3,
    rank_observed: 4,
    reading: expect.stringContaining('dans l’article'),
    current_ordinal: { text: expect.stringContaining('pénalité') },
  })
  const history = p.proof.history as { ordinal: { rank: number; text: string } }[]
  expect(history.map((h) => h.ordinal.rank)).toEqual([3, 3, 3, 3, 4])
  expect(new Set(history.map((h) => h.ordinal.text)).size).toBe(1)
  expect(history[0]?.ordinal.text).toContain('publication périodique')
  const milieu = rows.find((v) => v.id === 'LEGIARTI000043498625')!
  expect(run(context(rows.filter((v) => v !== milieu))).candidates).toHaveLength(0)
  milieu.contentHtml = milieu.contentHtml.replace('publication périodique', 'publication annuelle')
  milieu.contentText = normalizeLegalText(milieu.contentHtml)
  milieu.textSha256 = sha256Hex(milieu.contentText)
  expect(run(context(rows)).candidates).toHaveLength(0)
})

test('liste avant ou entre les rangs, même si le passage reste unique', () => {
  for (const index of [0, 2]) {
    const next = ['Introduction.', 'Autre phrase.', 'Ajout.', 'Le montant est fixé à 20 euros.']
    next[index] = '1° Une liste.'
    expect(run(context(sample(undefined, next))).candidates).toHaveLength(0)
  }
})
