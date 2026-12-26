import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { buildContext } from '../context.ts'
import { CODES_FIXTURE } from '../fixtures.ts'
import { coveredSource } from '../run.ts'
import type { Version } from '../types.ts'
import { histoire, motsCommuns, planifier, scan } from './numero-reutilise.ts'

const CODE = { ...CODES_FIXTURE[0]!, asOf: '2026-12-26' }
/** #1603 : L423-6 du CCH, trois versions réelles, textes abrégés. */
const ancien =
  "L'autorisation prévue aux articles L. 423-4 et L. 423-5 est réputée accordée à l'expiration d'un délai de deux mois à dater de la communication à l'autorité compétente de la délibération du conseil d'administration."
const actuel =
  "En vue de renforcer l'efficacité de leur action, des organismes d'habitations à loyer modéré peuvent créer entre eux une structure de coopération ayant pour seul objet la mise en commun de moyens."
const cite =
  "L'autorité compétente pour recevoir la communication prévue à l'alinéa premier de l'article L. 423-6 est le ministre chargé de la construction."

const ligne = (id: string, num: string, etat: string, debut: string, fin: string | null, texte: string) => ({
  id,
  textId: CODE.textId,
  num,
  etat,
  dateDebut: debut,
  dateFin: fin,
  versionIds: [id],
  textSha256: sha256Hex(normalizeLegalText(`<p>${texte}</p>`)),
  contentHtml: `<p>${texte}</p>`,
})
type Ligne = ReturnType<typeof ligne>
const base = [
  ligne('LEGIARTI000000000001', 'L423-6', 'ABROGE', '1978-06-08', '1983-11-03', ancien),
  ligne('LEGIARTI000000000002', 'L423-6', 'VIGUEUR', '2011-05-19', '2999-01-01', actuel),
  ligne('LEGIARTI000000000003', 'R423-79', 'VIGUEUR', '1978-06-08', '2999-01-01', cite),
]
function lire(
  lignes: Ligne[],
  citations: object[] = [],
  brut: Partial<Ligne & { contentText: string }> = {},
  codes = [CODE],
) {
  const ctx = buildContext({
    articles: lignes,
    codes,
    citations,
    endOfLife: [],
    contents: lignes.map((l) => ({
      ...l,
      contentText: normalizeLegalText(l.contentHtml),
      ...(l.id === 'LEGIARTI000000000003' ? brut : {}),
    })),
  } as unknown as Parameters<typeof buildContext>[0])
  const textes = new Map(lignes.map((l) => [l.id, normalizeLegalText(l.contentHtml)]))
  return scan(ctx, {}, { ...planifier(ctx), textes })
}
const avec = (k: number, o: Partial<Ligne>) => base.map((l, i) => (i === k ? { ...l, ...o } : l))
const texte = (t: string) => ({
  contentHtml: `<p>${t}</p>`,
  textSha256: sha256Hex(normalizeLegalText(`<p>${t}</p>`)),
})

test('#1603 : le numéro abrogé en 1983 désigne depuis 2011 un autre texte', () => {
  const { candidates } = lire(base)
  expect(candidates).toHaveLength(1)
  expect(candidates[0]).toMatchObject({
    type: 'REF_MORTE',
    subtype: 'numero_reutilise',
    signal: 'fort',
    sourceId: 'LEGIARTI000000000003',
    proof: { reemploi: '2011-05-19', target: { id: 'LEGIARTI000000000001' } },
  })
  expect(candidates[0]?.claim).toContain('a été abrogé le 1983-11-03')
})

test('abstention : pas d’interruption, renvoi postérieur au réemploi, texte repris, rédaction datée', () => {
  // Les versions se suivent : l'article a été modifié, pas remplacé.
  expect(lire(avec(0, { dateFin: '2011-05-19' })).candidates).toEqual([])
  // Écrit après le réemploi, le renvoi vise le nouvel article ; écrit pendant l'interruption, il ne vise rien de connu.
  for (const dateDebut of ['2012-01-01', '1995-01-01'])
    expect(lire(avec(2, { dateDebut })).candidates).toEqual([])
  // Même texte rétabli après une coupure.
  expect(lire(avec(1, texte(ancien))).candidates).toEqual([])
  expect(
    lire(avec(2, texte(`${cite.slice(0, -1)}, dans sa rédaction antérieure à la loi du 2 novembre 1983.`)))
      .candidates,
  ).toEqual([])
  // L'ancienne version n'a pas de fin déclarée par LEGI comme une abrogation ou un transfert.
  expect(lire(avec(0, { etat: 'MODIFIE' })).candidates).toEqual([])
})

test('un texte ancien absent ou altéré ne donne aucun constat', () => {
  expect(lire(avec(0, { textSha256: 'f'.repeat(64) })).candidates).toEqual([])
})

test('histoire : suit les versions contiguës et refuse les chevauchements', () => {
  const v = (id: string, dateDebut: string, dateFin: string, etat: string) =>
    ({ id, textId: 'T', num: 'L1', dateDebut, dateFin, etat, versionIds: [id] }) as unknown as Version
  const suite = [
    v('a', '2000-01-01', '2005-01-01', 'MODIFIE'),
    v('b', '2005-01-01', '2010-01-01', 'ABROGE'),
    v('c', '2015-01-01', '2999-01-01', 'VIGUEUR'),
  ]
  expect(histoire(suite, 'l1', '2001-01-01', 'T')).toMatchObject({
    etat: 'reemploi',
    vise: { id: 'a' },
    fin: { id: 'b' },
    reprise: '2015-01-01',
  })
  expect(histoire(suite, 'l1', '2012-01-01', 'T')).toEqual({ etat: 'sans' })
  expect(
    histoire([...suite, v('d', '2004-01-01', '2012-01-01', 'MODIFIE')], 'l1', '2001-01-01', 'T'),
  ).toEqual({ etat: 'incomplet' })
  // Un numéro partagé avec un autre code ne se suit pas.
  expect(histoire(suite, 'l1', '2001-01-01', 'U')).toEqual({ etat: 'incomplet' })
})

test('mots communs : un texte vide ne prouve aucune différence', () => {
  expect(motsCommuns('', actuel)).toBe(1)
  expect(motsCommuns(ancien, ancien)).toBe(1)
  expect(motsCommuns(ancien, actuel)).toBeLessThan(0.3)
})

test('relecture de #1647 : une histoire incomplète ou incohérente ne donne aucun constat', () => {
  const troisieme = ligne('LEGIARTI000000000004', 'L423-6', 'MODIFIE', '1990-01-01', '1995-01-01', ancien)
  const cas: [string, Ligne[]][] = [
    [
      'version liée mais non chargée',
      avec(0, { versionIds: ['LEGIARTI000000000001', 'LEGIARTI000000000099'] }),
    ],
    ['fin absente sur une version abrogée', avec(0, { dateFin: null })],
    ['fin avant le début', avec(0, { dateFin: '1970-01-01' })],
    ['état inconnu', [...base, { ...troisieme, etat: null as unknown as string }]],
    ['début inconnu', [...base, { ...troisieme, dateDebut: null as unknown as string }]],
    ['deux versions qui se chevauchent', [...base, { ...troisieme, dateDebut: '1980-01-01' }]],
    ['interruption après le réemploi', [...base, { ...troisieme, dateDebut: '1990-01-01' }]],
    [
      'version abrogée au milieu de la suite',
      [
        ...avec(0, { dateFin: '1980-01-01' }),
        { ...troisieme, etat: 'ABROGE', dateDebut: '1980-01-01', dateFin: '1983-11-03' },
      ],
    ],
  ]
  for (const [nom, lignes] of cas) {
    const { candidates, incomplete } = lire(lignes)
    expect([nom, candidates.length]).toEqual([nom, 0])
    // Une histoire incomplète ne couvre pas la source : un constat antérieur ne serait pas retiré.
    const attendu = nom === 'interruption après le réemploi' ? [] : ['LEGIARTI000000000003']
    expect([nom, incomplete]).toEqual([nom, attendu])
    expect(coveredSource('LEGIARTI000000000003', new Set(incomplete), undefined)).toBe(attendu.length === 0)
  }
})

test('une version future déjà annoncée ne fait pas perdre le constat (L161-24 du code de la sécurité sociale)', () => {
  const lignes = [
    ...avec(1, { etat: 'ABROGE_DIFF', dateFin: '2028-01-01' }),
    ligne('LEGIARTI000000000005', 'L423-6', 'VIGUEUR_DIFF', '2028-01-01', '2999-01-01', actuel),
  ]
  expect(lire(lignes).candidates).toHaveLength(1)
})

test('seconde relecture de #1647 : lignée à cheval sur deux codes, abrogation après le réemploi', () => {
  const autre = { ...CODES_FIXTURE[1]!, asOf: CODE.asOf }
  const deux = ['LEGIARTI000000000001', 'LEGIARTI000000000002']
  const melange = lire(
    base.map((l, i) =>
      i === 0 ? { ...l, versionIds: deux } : i === 1 ? { ...l, versionIds: deux, textId: autre.textId } : l,
    ),
  )
  expect(melange.candidates).toEqual([])
  const intermediaire = ligne('LEGIARTI000000000004', 'L423-6', 'ABROGE', '2005-01-01', '2011-05-19', actuel)
  expect(lire([...base, intermediaire]).candidates).toEqual([])
})

test('seconde relecture de #1647 : le texte citant altéré ne donne aucun constat et n’est pas couvert', () => {
  const source = 'LEGIARTI000000000003'
  for (const [lignes, brut] of [
    [avec(2, { textSha256: 'f'.repeat(64) }), {}],
    [base, { contentText: `${cite} Ajout.` }],
    [base, { contentHtml: `<p>${cite}</p><p>Ajout absent du texte contrôlé.</p>` }],
  ] as const)
    expect(lire([...lignes], [], brut)).toMatchObject({ candidates: [], incomplete: [source] })
})

test('seconde relecture de #1647 : les liens CITATION de LEGI sont montrés, et un lien contraire abaisse le signal', () => {
  const lien = (targetId: string | null, targetNum: string | null = 'L423-6') => ({
    articleId: 'LEGIARTI000000000003',
    typeLien: 'CITATION',
    sens: 'source',
    targetId,
    targetCid: null,
    targetNum,
    targetNature: null,
    label: null,
  })
  const constat = (id: string | null) => lire(base, [lien(id)]).candidates[0]
  const vide = { ancien: [], nouveau: [], autre: [], divergents: [], non_resolus: 0 }
  for (const [id, signal, liens] of [
    ['LEGIARTI000000000001', 'fort', { ...vide, ancien: ['LEGIARTI000000000001'] }],
    ['LEGIARTI000000000002', 'faible', { ...vide, nouveau: ['LEGIARTI000000000002'] }],
    [null, 'moyen', { ...vide, non_resolus: 1 }],
    ['LEGIARTI000000000099', 'moyen', { ...vide, non_resolus: 1 }],
  ] as const)
    expect(constat(id)).toMatchObject({ signal, proof: { liens_citation_legi: liens } })
  // Relevé par OpenAI : un lien sans numéro, mais dont la cible est connue, passait inaperçu.
  const nouveau = 'LEGIARTI000000000002'
  expect(lire(base, [lien(nouveau, null)]).candidates[0]).toMatchObject({
    signal: 'faible',
    proof: { liens_citation_legi: { ...vide, nouveau: [nouveau] } },
  })
  expect(lire(base, [lien(nouveau, 'L999-9')]).candidates[0]).toMatchObject({
    signal: 'faible',
    proof: { liens_citation_legi: { ...vide, divergents: [nouveau] } },
  })
  expect(lire(base, [lien(null, null)]).candidates[0]).toMatchObject({ signal: 'fort' })
})

test('quatrième relecture de #1647 : deux codes projetés à deux dates laissent la source non couverte', () => {
  const cgi = { ...CODES_FIXTURE.find((c) => c.code === 'CGI')!, asOf: CODE.asOf }
  const css = { ...CODES_FIXTURE.find((c) => c.code === 'CSS')!, asOf: CODE.asOf }
  const lignes = [
    {
      ...ligne('LEGIARTI000000000001', '123', 'ABROGE', '2000-01-01', '2005-01-01', ancien),
      textId: cgi.textId,
    },
    {
      ...ligne('LEGIARTI000000000002', '123', 'VIGUEUR', '2015-01-01', '2999-01-01', actuel),
      textId: cgi.textId,
    },
    {
      ...ligne(
        'LEGIARTI000000000003',
        'R2',
        'VIGUEUR',
        '2001-01-01',
        '2999-01-01',
        "Les dispositions de l'article 123 du code général des impôts sont applicables.",
      ),
      textId: css.textId,
    },
  ]
  expect(lire(lignes, [], {}, [css, cgi]).candidates).toHaveLength(1)
  expect(lire(lignes, [], {}, [css, { ...cgi, asOf: '2026-12-25' }])).toMatchObject({
    candidates: [],
    incomplete: ['LEGIARTI000000000003'],
  })
})

test('troisième relecture de #1647 : une version perdue ou un texte changé laisse la source non couverte', () => {
  const source = 'LEGIARTI000000000003'
  const deux = ['LEGIARTI000000000001', 'LEGIARTI000000000002']
  expect(lire(base.map((l, i) => (i < 2 ? { ...l, versionIds: deux } : l))).candidates).toHaveLength(1)
  // La version actuelle, pourtant liée, manque du stock.
  const perdue = [{ ...(base[0] as Ligne), versionIds: deux }, base[2] as Ligne]
  expect(lire(perdue)).toMatchObject({ candidates: [], incomplete: [source] })
  // Un numéro abrogé sans réemploi connu, histoire entière : rien à signaler, source couverte.
  expect(lire([base[0] as Ligne, base[2] as Ligne])).toMatchObject({ candidates: [], incomplete: [] })
  // La citation a disparu d'un texte dont l'empreinte n'a pas changé.
  const autre = 'Les conditions applicables sont précisées par décret.'
  expect(lire(base, [], { contentText: autre, contentHtml: `<p>${autre}</p>` })).toMatchObject({
    candidates: [],
    incomplete: [source],
  })
})
