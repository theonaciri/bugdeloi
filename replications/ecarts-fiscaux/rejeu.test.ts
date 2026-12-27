import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { moteurDisponible, racine, venv } from './moteur.ts'
import { fichierResultats, rejouer } from './rejeu.ts'

type Resultats = Awaited<ReturnType<typeof rejouer>>
const consignes = (await Bun.file(fichierResultats).json()) as Resultats
const lire = (chemin: string) => Bun.file(join(racine, 'replications', chemin)).text()
/** Nombre d'une ligne de tableau Markdown « | libellé | nombre | », espaces de milliers admis. */
const ligne = (texte: string, libelle: string) => {
  const trouve = texte.split('\n').find((l) => l.startsWith('|') && l.includes(libelle))
  return trouve?.match(/\| *([\d\s ]+?) *\|/)?.[1]?.replace(/\D/g, '')
}

test('les comptes historiques consignés sont ceux des rapports publiés', async () => {
  const c09 = await lire('c0.9-compare/REPORT.md')
  const { noyau, assiette } = consignes
  expect(c09).toContain(`${noyau.foyers} foyers, 6 sorties par foyer`)
  const historique = noyau.c09Historique as Record<string, number>
  for (const categorie of ['difference_de_perimetre', 'divergence_simulateur'])
    expect(ligne(c09, `\`${categorie}\``)).toBe(String(historique[categorie]))

  const c010 = await lire('c0.10-dgfip/REPORT.md')
  const { foyers, ecarts, ...parSortie } = noyau.openfiscaContreRepereM.foyersC010 as Record<string, number>
  expect(foyers).toBe(noyau.foyers)
  expect(c010).toContain(`${ecarts} écarts par sortie au-delà des mêmes tolérances`)
  for (const [sortie, n] of Object.entries(parSortie)) expect(c010).toContain(`- \`${sortie}\` · ${n}\n`)

  const audit = await lire('c0.10-dgfip/AUDIT-N4.md')
  const deplacees = noyau.deplacementsPar283 as Record<string, number>
  for (const sortie of ['decote', 'cotisation_arrondie', 'recouvrement'])
    expect(ligne(audit, `\`${sortie}\``)).toBe(String(deplacees[sortie]))

  const readme = await lire('ir-assiette/README.md')
  for (const [libelle, classe] of [
    ['Identique', 'identique'],
    ['Arrondis seuls', 'arrondi'],
    ['Frais favorables', 'frais'],
    ['Imputation', 'imputation'],
    ['Cumul', 'cumul'],
  ] as const)
    expect(ligne(readme, `| ${libelle} `)).toBe(String(assiette.hypothesesM.classes[classe]))
})

test('aucun écart face aux valeurs du code M et de la DINR déjà consignées', () => {
  const { certificats, contreValeursMConsignees, contreExemplesDINR } = consignes.noyau
  expect(certificats.ecarts).toBe(0)
  expect(contreValeursMConsignees.ecartsCourant).toBe(0)
  // Le contrôle doit savoir échouer : la version d'avant #283 s'écarte des mêmes valeurs.
  expect(contreValeursMConsignees.ecartsAvant).toBeGreaterThan(0)
  expect(contreExemplesDINR.ecarts).toBe(0)
})

const demande = process.env.ECARTS_FISCAUX_REJEU === '1'
const rejouable = demande && existsSync(venv) && (await moteurDisponible()) !== null

// Environ 2 min 30 : sur demande seulement. Les deux tests précédents restent actifs partout.
if (demande && !rejouable) throw new Error('Rejeu demandé sans image Catala ou sans environnement OpenFisca.')

test.skipIf(!rejouable)(
  'le rejeu complet redonne resultats.json',
  async () => {
    expect(await rejouer()).toEqual(consignes)
  },
  600_000,
)
