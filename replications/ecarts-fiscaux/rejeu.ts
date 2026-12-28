#!/usr/bin/env bun
/**
 * Relevé des écarts fiscaux : rejoue ce qui peut l'être sans le binaire du code M (voir README.md).
 *
 *   bun replications/ecarts-fiscaux/rejeu.ts            compare à resultats.json, sans rien écrire
 *   bun replications/ecarts-fiscaux/rejeu.ts --ecrire   régénère resultats.json
 *
 * Prérequis : image Catala épinglée (Podman ou Docker) et environnement OpenFisca de C0.9.
 * Un compte, pas une probabilité. Un écart ne dit pas lequel des deux calculs est faux.
 */
import { join } from 'node:path'
import { compare, type Measurement } from '../../packages/compare/src/compare.ts'
import { assertPythonLock, corpusHead, engines } from '../../packages/compare/src/engines.ts'
import { loadMapping } from '../../packages/compare/src/mapping.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import { comparer } from '../c0.8-openfisca/classify.ts'
import { appelerPont, versJson } from '../c0.8-openfisca/run.ts'
import { genererScenarios, type Scenario } from '../c0.8-openfisca/scenarios.ts'
import { cases, report, outputs as sortiesM } from '../ir-assiette/compare.ts'
import {
  type CatalaObservation,
  calcul,
  expectedCatala,
  type Foyer,
  foyer,
  generate,
  personnes,
} from '../ir-assiette/reference.ts'
import {
  classer,
  type Intervention,
  interventions,
  moteurModifie,
  openfiscaModifie,
  rapprocher,
} from './contrefactuel.ts'
import {
  catala,
  executer,
  fichier83,
  fichierAssiette,
  fichierNoyau,
  racine,
  sha256,
  source,
} from './moteur.ts'

/** Révision du corpus de C0.9 et du premier C0.10, avant la correction des arrondis (#283). */
export const HISTORIQUE = '2e60fb210f23c6944b92f42d64ccfa9830e62107'
export const fichierResultats = join(import.meta.dir, 'resultats.json')
const certificats = [
  'c0.9-compare/certificates/C09-3e22e5b0f8ef.json',
  'c0.9-compare/certificates/C09-b90dbb90028f.json',
  'c0.10-dgfip/certificates/C10-68d2cfda5188.json',
  'c0.10-dgfip/certificates/C10-a69680bd0afd.json',
  'c0.10-dgfip/certificates/C10-f283a2e6bd44.json',
]

type Valeurs = Record<string, number>
/** Valeurs du code M consignées dans les rapports, hors certificats. */
export const pointsM: { id: string; origine: string; valeurs: Valeurs }[] = [
  {
    id: 'ir-gmr-celibataire-29578',
    origine: 'c0.10-dgfip/AUDIT-N4.md',
    valeurs: { plafonnement_et_refaction: 1385, decote: 270, cotisation_arrondie: 1115, recouvrement: 1115 },
  },
  {
    id: 'ir-celibataire-17593',
    origine: 'c0.10-dgfip/AUDIT-N4.md',
    valeurs: { decote: 599, cotisation_arrondie: 60, recouvrement: 0 },
  },
  {
    id: 'ir-celibataire-1-enfant-84577',
    origine: 'c0.10-dgfip/REPORT.md',
    valeurs: { plafonnement_et_refaction: 16670, cotisation_arrondie: 16670 },
  },
  {
    id: 'ir-celibataire-1-enfant-84578',
    origine: 'c0.10-dgfip/REPORT.md',
    valeurs: { plafonnement_et_refaction: 16671, cotisation_arrondie: 16671 },
  },
  { id: 'ir-celibataire-1-enfant-17400', origine: 'c0.10-dgfip/REPORT.md', valeurs: { decote: 0 } },
  { id: 'ir-celibataire-1-enfant-17401', origine: 'c0.10-dgfip/REPORT.md', valeurs: { decote: 0 } },
]

const foyerSimple = (
  id: string,
  revenuEuros: number,
  situationFamiliale: Scenario['situationFamiliale'],
): Scenario => ({
  id,
  domaine: 'ir',
  revenuEuros,
  situationFamiliale,
  agesEnfants: [],
  appreciationVitSeul: false,
  domicileFiscal: 'Métropole',
})

/** Exemples publiés par la DINR pour les revenus 2025, repris de `packages/compare/src/dgfip.ts`. */
export const exemplesDINR: { foyer: Scenario; valeurs: Valeurs }[] = [
  {
    foyer: foyerSimple('ir-dinr-celibataire', 17_370, 'Célibataire'),
    valeurs: { parts: 1, cotisation_arrondie: 25, recouvrement: 0 },
  },
  {
    foyer: foyerSimple('ir-dinr-couple', 34_200, 'ImpositionCommune'),
    valeurs: { parts: 2, cotisation_arrondie: 275 },
  },
]

const compter = <T>(liste: T[], cle: (v: T) => string) => {
  const total: Record<string, number> = {}
  for (const v of liste) total[cle(v)] = (total[cle(v)] ?? 0) + 1
  return Object.fromEntries(Object.entries(total).sort(([a], [b]) => a.localeCompare(b)))
}

async function noyau(revision: string) {
  const mapping = await loadMapping('LEGIARTI000053542636.v1')
  const moteurs = { catala, openfisca: engines.openfisca }
  const avant = await compare(moteurs, mapping, HISTORIQUE)
  const foyers = avant.households.map(({ input }) => input)
  const apres = await compare(moteurs, mapping, revision, foyers)
  const categories = (r: typeof avant) =>
    compter(
      r.households.flatMap((h) => h.differences),
      (d) => d.category,
    )
  const tolerancesM: Record<string, number> = {}
  for (const o of mapping.outputs) {
    tolerancesM[o.id] = o.id === 'bareme' || o.id === 'plafonnement_et_refaction' ? 0.5 : o.tolerance
  }
  const horsTolerance = (id: string, a: number, b: number) => Math.abs(a - b) > (tolerancesM[id] as number)

  // Mesures des certificats : Catala historique et OpenFisca à l'identique, puis Catala courant contre M.
  const mesures = new Map(
    avant.households.map((h, i) => [h.input.id, { avant: h, apres: apres.households[i] }]),
  )
  let mesuresCertificats = 0
  let ecartsCertificats = 0
  const m = new Map<string, { origine: string; valeurs: Valeurs }>()
  for (const fichier of certificats) {
    const certificat = await Bun.file(join(racine, 'replications', fichier)).json()
    for (const cote of ['a', 'b']) {
      const id: string = certificat.evidence[`inputs_${cote}`].id
      const consignees: Record<string, Measurement> = certificat.evidence[`outputs_${cote}`]
      const rejouees = mesures.get(id)?.avant.outputs
      const valeurs: Valeurs = {}
      for (const [sortie, attendu] of Object.entries(consignees)) {
        for (const moteur of ['catala', 'openfisca'] as const) {
          mesuresCertificats++
          if (rejouees?.[sortie]?.[moteur] !== attendu[moteur]) ecartsCertificats++
        }
        if (attendu.dgfip_m !== undefined) valeurs[sortie] = attendu.dgfip_m
      }
      if (Object.keys(valeurs).length) m.set(id, { origine: fichier, valeurs })
    }
  }
  for (const { id, origine, valeurs } of pointsM) m.set(id, { origine, valeurs })
  const contreM = { foyers: m.size, mesures: 0, ecartsAvant: 0, ecartsCourant: 0, ecartsOpenFisca: 0 }
  for (const [id, { valeurs }] of m) {
    const vu = mesures.get(id)
    if (!vu?.apres) throw new Error(`Foyer du code M absent du rejeu : ${id}.`)
    for (const [sortie, attendu] of Object.entries(valeurs)) {
      const [a, b] = [vu.avant.outputs[sortie], vu.apres.outputs[sortie]]
      if (!a || !b) throw new Error(`Sortie absente : ${sortie}.`)
      contreM.mesures++
      if (horsTolerance(sortie, a.catala, attendu)) contreM.ecartsAvant++
      if (horsTolerance(sortie, b.catala, attendu)) contreM.ecartsCourant++
      if (horsTolerance(sortie, b.openfisca, attendu)) contreM.ecartsOpenFisca++
    }
  }

  const dinr = await catala(
    mapping,
    revision,
    exemplesDINR.map((e) => e.foyer),
  )
  const ecartsDINR = exemplesDINR.flatMap(({ foyer, valeurs }, i) =>
    Object.entries(valeurs)
      .filter(([sortie, attendu]) => dinr[i]?.values[sortie] !== attendu)
      .map(() => foyer.id),
  )

  // Effet de #283 sur Catala seul, aux tolérances de C0.10.
  const deplacees = avant.households.flatMap((h, i) =>
    Object.entries(h.outputs).flatMap(([sortie, mesure]) =>
      horsTolerance(sortie, mesure.catala, apres.households[i]?.outputs[sortie]?.catala ?? Number.NaN)
        ? [{ id: h.input.id, sortie }]
        : [],
    ),
  )
  // Repère indirect du code M : Catala courant, arrondi à l'euro sur les deux étapes que M restitue en euros entiers.
  // C0.10 n'a relevé aucun écart entre ce repère et M (1 794 puis 12 000 foyers). Ce n'est pas une exécution de M.
  const contreRepereM = (r: typeof apres) => {
    const ecarts = r.households.flatMap((h) =>
      Object.entries(h.outputs)
        .filter(([sortie, v]) =>
          horsTolerance(sortie, tolerancesM[sortie] === 0.5 ? Math.round(v.catala) : v.catala, v.openfisca),
        )
        .map(([sortie]) => sortie),
    )
    return { ecarts: ecarts.length, ...compter(ecarts, (sortie) => sortie) }
  }
  // C0.10 a produit ses propres foyers avec le corpus corrigé : même nombre, autres bascules.
  const foyersC010 = await compare(moteurs, mapping, revision)
  const residuels = apres.households.flatMap((h) =>
    h.differences
      .filter((d) => d.category === 'divergence_simulateur')
      .map((d) => ({ h, v: h.outputs[d.output] as Measurement, sortie: d.output })),
  )
  // Clés (foyer, sortie) : seul le rapprochement dit ce qui persiste, disparaît ou apparaît.
  const cles = (r: typeof apres, categorie: string) =>
    r.households.flatMap((h) =>
      h.differences.filter((d) => d.category === categorie).map((d) => `${h.input.id} ${d.output}`),
    )
  const evolution = (categorie: string) => {
    const { persistantes, disparues, nouvelles } = rapprocher(cles(avant, categorie), cles(apres, categorie))
    return { persistantes: persistantes.length, disparues: disparues.length, nouvelles: nouvelles.length }
  }

  // Contrefactuels : Catala inchangé, une convention d'arrondi d'OpenFisca remplacée à la fois.
  const lignes = await catala(mapping, revision, foyers)
  const comparerModifie = (variante: Parameters<typeof moteurModifie>[0]) =>
    compare({ catala: async () => lignes, openfisca: moteurModifie(variante) }, mapping, revision, foyers)
  const temoin = await comparerModifie('temoin')
  if (!Bun.deepEquals(temoin.households, apres.households))
    throw new Error('Le témoin du contrefactuel ne redonne pas OpenFisca.')
  const restantes = {} as Record<Intervention, Set<string>>
  const effets: Record<string, Record<string, number>> = {}
  const observees = cles(apres, 'divergence_simulateur')
  for (const intervention of interventions) {
    const r = cles(await comparerModifie(intervention), 'divergence_simulateur')
    restantes[intervention] = new Set(r)
    const { persistantes, disparues, nouvelles } = rapprocher(observees, r)
    effets[intervention] = {
      persistantes: persistantes.length,
      disparues: disparues.length,
      nouvelles: nouvelles.length,
    }
  }
  const cause = ({ h, sortie }: (typeof residuels)[number]) => {
    const cle = `${h.input.id} ${sortie}`
    return classer({
      demi_haut: !restantes.demi_haut.has(cle),
      refaction_arrondie: !restantes.refaction_arrondie.has(cle),
      cumul: !restantes.cumul.has(cle),
    })
  }
  // Les sorties suivent l'ordre du calcul : la première en écart est l'étape où il apparaît.
  const premiers = [...new Map([...residuels].reverse().map((r) => [r.h.input.id, r])).values()]
  return {
    foyers: foyers.length,
    versionsOpenFisca: { france: avant.versions.openfisca_france, core: avant.versions.openfisca_core },
    c09Historique: { ecarts: avant.households.flatMap((h) => h.differences).length, ...categories(avant) },
    c09Courant: {
      ecarts: apres.households.flatMap((h) => h.differences).length,
      ...categories(apres),
      residuelsParSortie: compter(residuels, (r) => r.sortie),
      residuelsParContrefactuel: compter(residuels, cause),
      foyersParPremierEcart: compter(premiers, (r) => `${r.sortie}:${cause(r)}`),
      residuelMaximalEuros: Math.max(
        0,
        ...residuels.map(({ v }) => Math.round(Math.abs(v.catala - v.openfisca) * 100) / 100),
      ),
    },
    evolution: {
      divergence_simulateur: evolution('divergence_simulateur'),
      difference_de_perimetre: evolution('difference_de_perimetre'),
    },
    contrefactuels: effets,
    openfiscaContreRepereM: {
      foyersHistoriques: contreRepereM(apres),
      foyersC010: { foyers: foyersC010.households.length, ...contreRepereM(foyersC010) },
    },
    certificats: { fichiers: certificats.length, mesures: mesuresCertificats, ecarts: ecartsCertificats },
    contreValeursMConsignees: contreM,
    contreExemplesDINR: {
      mesures: exemplesDINR.reduce((n, e) => n + Object.keys(e.valeurs).length, 0),
      ecarts: ecartsDINR.length,
    },
    deplacementsPar283: {
      sorties: deplacees.length,
      foyers: new Set(deplacees.map((d) => d.id)).size,
      ...compter(deplacees, (d) => d.sortie),
    },
  }
}

async function c08() {
  const sonde = await appelerPont([])
  if (sonde.status !== 'ok') throw new Error(sonde.message)
  const scenarios = genererScenarios([sonde.parametres.af.mois])
  const sortie = await appelerPont(scenarios)
  if (sortie.status !== 'ok') throw new Error(sortie.message)
  const ecarts = comparer(scenarios, sortie)
  const divergents = ecarts.filter((e) => e.categorie === 'divergence_simulateur').map((e) => e.entree)
  const persiste = {} as Record<Intervention, Set<string>>
  for (const intervention of interventions) {
    const modifiee = await openfiscaModifie(intervention, {
      scenarios: divergents,
      period: sortie.periode.utilisee,
      variables: ['nbptr', 'contribution_exceptionnelle_hauts_revenus', 'impot_revenu_restant_a_payer'],
    })
    const results = modifiee.results.map((r) => ({
      ...r,
      impot_revenu: 0 - (r.details.impot_revenu_restant_a_payer ?? Number.NaN),
    }))
    persiste[intervention] = new Set(comparer(divergents, { ...modifiee, results }).map((e) => e.scenario))
  }
  return {
    foyers: scenarios.length,
    ecarts: ecarts.length,
    ...compter(ecarts, (e) => `${e.domaine}:${e.categorie}`),
    residuels: ecarts
      .filter((e) => e.categorie === 'divergence_simulateur')
      .map((e) => ({
        foyer: e.scenario,
        bugdeloi: e.bugdeloi,
        openfisca: e.openfisca,
        contrefactuel: classer({
          demi_haut: !persiste.demi_haut.has(e.scenario),
          refaction_arrondie: !persiste.refaction_arrondie.has(e.scenario),
          cumul: !persiste.cumul.has(e.scenario),
        }),
      })),
  }
}

async function assiette(revision: string) {
  const foyers = generate()
  const harnais = buildPythonHarness('source.catala_fr', 'Assiette_ir', true, '/work', [
    { path: 'noyau.catala_fr', name: 'Noyau_ir' },
    { path: 'article83.catala_fr', name: 'Article_83' },
  ])
  const pont = await Bun.file(join(racine, 'replications/ir-assiette/catala.py')).text()
  const observes = (await executer({
    'source.catala_fr': source(revision, fichierAssiette),
    'noyau.catala_fr': source(revision, fichierNoyau).replace(/^> Module Noyau_ir[^\n]*\n/m, ''),
    'article83.catala_fr': source(revision, fichier83),
    'run.py': `${harnais}\n${pont}`,
    'input.json': JSON.stringify(foyers),
  })) as CatalaObservation[]
  if (observes.length !== foyers.length) throw new Error('Nombre de sorties d’assiette incohérent.')
  const attendus = foyers.map(expectedCatala)
  const divergences = observes.filter((o, i) => {
    const a = attendus[i] as CatalaObservation
    return (Object.keys(a) as (keyof CatalaObservation)[]).some(
      (champ) => JSON.stringify(a[champ]) !== JSON.stringify(o[champ]),
    )
  }).length

  // Lecture de l'article 193 où chaque élément est arrondi à l'euro avant composition, sans les hypothèses
  // propres à M (frais favorables, imputation). Le revenu final est arrondi des deux côtés.
  const arrondie = foyers.map((x) => calcul(x, { arrondi: true, arrondiParPersonne: true }))
  let comparables = 0
  let revenuDifferent = 0
  let ecartMaximal = 0
  observes.forEach((o, i) => {
    const revenu = o.values[5]
    if (revenu === null || revenu === undefined) return
    comparables++
    const delta = Math.abs(revenu - (arrondie[i]?.[5] as number))
    if (delta > 0) revenuDifferent++
    ecartMaximal = Math.max(ecartMaximal, delta)
  })
  const entier = (v: number | null | undefined) => v === null || v === undefined || Number.isInteger(v)

  // Le classement historique suppose que M suit les trois hypothèses. Les appliquer partout doit redonner les
  // comptes publiés : c'est un contrôle des hypothèses consignées, PAS un rejeu du code M.
  const historiques = foyers.slice(0, 10_240)
  const simulees = historiques.map((x) => vecteurM(x))
  const { stats, diagnosticStats, ecartsParSortie, records } = report(historiques, simulees)
  // Un zéro requis peut être une variable M indéfinie : le diagnostic du foyer n'est alors pas un écart déterminé.
  const indetermines = records.filter((r) => r.classeM === 'indéterminé')
  return {
    foyers: foyers.length,
    contrat: { divergences, abstentions: observes.filter((o) => o.values[5] === null).length },
    centimesNonArrondis: {
      salaires: observes.filter((o) => !entier(o.values[0])).length,
      pensions: observes.filter((o) => !entier(o.values[1])).length,
      revenuGlobal: observes.filter((o) => !entier(o.values[2])).length,
    },
    lectureArrondieParElement: { comparables, revenuDifferent, ecartMaximalEuros: ecartMaximal },
    hypothesesM: {
      foyers: historiques.length,
      diagnostics: diagnosticStats,
      determines: Object.fromEntries(Object.entries(stats).filter(([classe]) => classe !== 'indéterminé')),
      indetermines: {
        foyers: indetermines.length,
        diagnostics: compter(indetermines, (r) => r.diagnosticM),
        repartitionPensionsIncertaine: historiques.filter(pensionIncertaine).length,
      },
      ecartsParSortie,
    },
  }
}

/**
 * Sorties du code M reconstituées depuis les hypothèses du README d'ir-assiette, au format attendu par `report`.
 * Les revenus sont répartis par personne, car `report` cherche un zéro sur chaque grandeur déclarée. Le plafond des
 * pensions vaut pour le foyer : l'excédent d'abattement refusé est rendu à la plus grosse pension, par convention.
 * Un vecteur reconstitué ne sait pas si M aurait défini une variable nulle : elle reste non définie, comme dans le
 * relevé historique, où un zéro ne se distinguait pas d'une absence.
 */
export function vecteurM(x: Foyer): Record<string, number | null> {
  const hypotheses = { arrondi: true, favorable: true, impute: true }
  const [salaires, pensions, net, rattachement, age, revenu] = calcul(x, hypotheses) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ]
  // L'entrée doit rester déclarable, même si le moteur n'est pas appelé.
  cases(x)
  const ligne: Record<string, number> = Object.fromEntries(sortiesM.map((nom) => [nom, 0]))
  const declares = [
    ['V', x.adultes[0]],
    ['C', x.adultes[1]],
    ['1', x.enfant],
  ] as const
  let reste = pensions
  let principale = { nom: 'PRNV', p: -1 }
  for (const [suffixe, personne] of declares) {
    if (!personne) continue
    const [s, p] = calcul(foyer(personne), hypotheses) as [number, number]
    ligne[`TSN${suffixe}`] = s
    ligne[`PRN${suffixe}`] = p
    reste -= p
    if (personne.p > principale.p) principale = { nom: `PRN${suffixe}`, p: personne.p }
  }
  ligne[principale.nom] = (ligne[principale.nom] ?? 0) + reste
  const somme = (prefixe: string) =>
    ['V', 'C', '1'].reduce((total, suffixe) => total + (ligne[`${prefixe}${suffixe}`] ?? 0), 0)
  if (somme('TSN') !== salaires || somme('PRN') !== pensions)
    throw new Error('Répartition par personne différente du total du foyer.')
  const vecteur = { ...ligne, RNG: net, ABMAR: rattachement, ABVIE: age, RNI: revenu }
  return Object.fromEntries(Object.entries(vecteur).map(([nom, v]) => [nom, v === 0 ? null : v]))
}

/** Le plafond des pensions joue et une pension est ramenée à zéro par le minimum : la part de chacun dans M est inconnue. */
const pensionIncertaine = (x: Foyer) => {
  const pensions = personnes(x).map(({ p }) => p)
  const abattements = pensions.map((p) => Math.min(p, Math.max(454, Math.round(p / 10))))
  return abattements.reduce((a, b) => a + b, 0) > 4439 && pensions.some((p) => p > 0 && p <= 454)
}

/** Entrées hors du domaine de l'interface. Un refus ferait échouer l'exécution : obtenir un montant est l'écart relevé. */
async function sondes(revision: string) {
  const base = {
    situationFamiliale: 'Célibataire',
    appreciationVitSeul: false,
    domicileFiscal: 'Métropole',
  }
  const entrees = [
    { ...base, revenuNetImposableCentimes: 3_000_000, enfantsAChargeExclusiveOuPrincipale: -1 },
    { ...base, revenuNetImposableCentimes: -100_000, enfantsAChargeExclusiveOuPrincipale: 0 },
  ]
  const adaptateur = await Bun.file(join(racine, 'replications/c0.6/differential.py')).text()
  const rendu = (await executer({
    'source.catala_fr': source(revision, fichierNoyau),
    'run.py': `${buildPythonHarness('source.catala_fr', 'Noyau_ir', true, '/work')}\n${adaptateur}`,
    'input.json': JSON.stringify(entrees),
  })) as { results: { nombreDeParts: number; impotMisEnRecouvrement: number }[] }
  const [enfantNegatif, revenuNegatif] = rendu.results
  return {
    enfantsMoinsUn: {
      parts: enfantNegatif?.nombreDeParts,
      impotCentimes: enfantNegatif?.impotMisEnRecouvrement,
    },
    revenuNegatif: { impotCentimes: revenuNegatif?.impotMisEnRecouvrement },
  }
}

export async function rejouer(revision = corpusHead()) {
  await assertPythonLock()
  return {
    note: 'Un compte, pas une probabilité. Le code M n’a pas été exécuté pour ce relevé.',
    corpusHistorique: HISTORIQUE,
    sourcesCourantesSha256: {
      noyau: sha256(source(revision, fichierNoyau)),
      assiette: sha256(source(revision, fichierAssiette)),
      article83: sha256(source(revision, fichier83)),
    },
    noyau: await noyau(revision),
    c08: await c08(),
    assiette: await assiette(revision),
    sondes: await sondes(revision),
  }
}

if (import.meta.main) {
  const resultats = versJson(await rejouer())
  console.log(resultats)
  if (process.argv.includes('--ecrire')) await Bun.write(fichierResultats, resultats)
  else if (!Bun.deepEquals(JSON.parse(resultats), await Bun.file(fichierResultats).json())) {
    console.error('Résultats différents de resultats.json.')
    process.exitCode = 1
  }
}
