import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { buildContext } from '../context.ts'
import { CODES_FIXTURE } from '../fixtures.ts'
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
function lire(lignes: Ligne[]) {
  const ctx = buildContext({
    articles: lignes,
    codes: [CODE],
    citations: [],
    endOfLife: [],
    contents: lignes.map((l) => ({ ...l, contentText: normalizeLegalText(l.contentHtml) })),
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
    ({ id, num: 'L1', dateDebut, dateFin, etat }) as Version
  const suite = [
    v('a', '2000-01-01', '2005-01-01', 'MODIFIE'),
    v('b', '2005-01-01', '2010-01-01', 'ABROGE'),
    v('c', '2015-01-01', '2999-01-01', 'VIGUEUR'),
  ]
  expect(histoire(suite, 'l1', '2001-01-01')).toMatchObject({
    vise: { id: 'a' },
    fin: { id: 'b' },
    reprise: '2015-01-01',
  })
  expect(histoire(suite, 'l1', '2012-01-01')).toBeNull()
  expect(histoire([...suite, v('d', '2004-01-01', '2012-01-01', 'MODIFIE')], 'l1', '2001-01-01')).toBeNull()
})

test('mots communs : un texte vide ne prouve aucune différence', () => {
  expect(motsCommuns('', actuel)).toBe(1)
  expect(motsCommuns(ancien, ancien)).toBe(1)
  expect(motsCommuns(ancien, actuel)).toBeLessThan(0.3)
})
