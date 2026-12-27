import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { report } from '../ir-assiette/compare.ts'
import { foyer, personne } from '../ir-assiette/reference.ts'
import { classer, rapprocher } from './contrefactuel.ts'
import { moteurDisponible, racine, venv } from './moteur.ts'
import { fichierResultats, rejouer, vecteurM } from './rejeu.ts'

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
    expect(ligne(readme, `| ${libelle} `)).toBe(String(assiette.hypothesesM.diagnostics[classe]))
})

test('aucun écart face aux valeurs du code M et de la DINR déjà consignées', () => {
  const { certificats, contreValeursMConsignees, contreExemplesDINR } = consignes.noyau
  expect(certificats.ecarts).toBe(0)
  expect(contreValeursMConsignees.ecartsCourant).toBe(0)
  // Le contrôle doit savoir échouer : la version d'avant #283 s'écarte des mêmes valeurs.
  expect(contreValeursMConsignees.ecartsAvant).toBeGreaterThan(0)
  expect(contreExemplesDINR.ecarts).toBe(0)
})

test('les évolutions rapprochent des clés, pas des totaux', () => {
  // Deux totaux égaux peuvent cacher un remplacement complet.
  expect(rapprocher(['a', 'b'], ['b', 'c'])).toEqual({
    persistantes: ['b'],
    disparues: ['a'],
    nouvelles: ['c'],
  })
  const { evolution, c09Historique, c09Courant } = consignes.noyau
  for (const categorie of ['divergence_simulateur', 'difference_de_perimetre'] as const) {
    const { persistantes, disparues, nouvelles } = evolution[categorie]
    expect(persistantes + disparues).toBe((c09Historique as Record<string, number>)[categorie] as number)
    expect(persistantes + nouvelles).toBe((c09Courant as Record<string, unknown>)[categorie] as number)
  }
})

test('une cause n’est nommée que si une seule intervention suffit', () => {
  const cas = (demi_haut: boolean, refaction_arrondie: boolean, cumul: boolean) =>
    classer({ demi_haut, refaction_arrondie, cumul })
  expect(cas(true, false, true)).toBe('demiEuroVersLePair')
  expect(cas(false, true, true)).toBe('refactionNonArrondie')
  expect(cas(true, true, true)).toBe('chacuneSuffit')
  expect(cas(false, false, true)).toBe('lesDeuxEnsemble')
  expect(cas(false, false, false)).toBe('nonInstruit')
})

test('un diagnostic sur un zéro M requis n’est pas un écart déterminé', () => {
  // Net imposable nul après abattements : le diagnostic existe, l'écart reste indéterminé.
  const x = { ...foyer(personne(10_001)), entier: 2 }
  const { stats, diagnosticStats } = report([x], [vecteurM(x)])
  expect(stats).toEqual({ indéterminé: 1 })
  expect(diagnosticStats.identique).toBeUndefined()

  // Les revenus sont répartis par personne : un couple imposable reste déterminé.
  const couple = foyer(personne(40_001), personne(30_001, 10_001))
  expect(report([couple], [vecteurM(couple)]).stats).toEqual({ arrondi: 1 })

  const { foyers, diagnostics, determines, indetermines } = consignes.assiette.hypothesesM
  const somme = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)
  expect(somme(determines) + indetermines.foyers).toBe(foyers)
  expect(somme(indetermines.diagnostics)).toBe(indetermines.foyers)
  for (const [classe, n] of Object.entries(diagnostics))
    expect((determines[classe] ?? 0) + (indetermines.diagnostics[classe] ?? 0)).toBe(n)
})

const demande = process.env.ECARTS_FISCAUX_REJEU === '1'
const rejouable = demande && existsSync(venv) && (await moteurDisponible()) !== null

// Environ 3 min 30 : sur demande seulement. Les autres tests restent actifs partout.
if (demande && !rejouable) throw new Error('Rejeu demandé sans image Catala ou sans environnement OpenFisca.')

test.skipIf(!rejouable)(
  'le rejeu complet redonne resultats.json',
  async () => {
    expect(await rejouer()).toEqual(consignes)
  },
  600_000,
)
