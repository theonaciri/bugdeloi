import { comparerChaine, simulerPaie } from '../catala/chaine-comparaisons.ts'
import {
  brutsDecembre,
  chercherPaires,
  classement,
  legalUnits,
  moisDuPas,
  profil,
  rejouerChaine,
  sourceId,
} from '../catala/chaine-revenu.ts'
import { hashOf, legalUnit, versionRef } from '../certificate.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext } from '../types.ts'

async function prepare(_ctx: SweepContext, options: ScanOptions = {}) {
  if ((options.codes && !options.codes.has('CGI')) || (options.only && !options.only.has(sourceId))) return
  const bruts = brutsDecembre.map((brut) => [...Array<number>(11).fill(200_000), brut * 100])
  const simulation = await simulerPaie(bruts)
  const trajectoires = simulation.lignes.map((ligne) => ligne.trajectoire)
  const { provenancePaie } = simulation
  const rejeu = await rejouerChaine(trajectoires)
  const selection = chercherPaires(rejeu.sorties)
  const indices = [...new Set(selection.paires.flatMap(({ a, b }) => [a, b]))]
  const comparaisons =
    options.fresh || indices.length === 0
      ? undefined
      : await comparerChaine(simulation, rejeu.sorties, indices)
  return { ...rejeu, trajectoires, provenancePaie, selection, comparaisons }
}

function scan(ctx: SweepContext, _options: ScanOptions = {}, prepared?: unknown): ScanResult {
  const rejeu = prepared as Awaited<ReturnType<typeof prepare>>
  if (!rejeu) return { candidates: [], stats: { paires: 0 }, covered: [] }
  const { trajectoires, provenancePaie, selection } = rejeu
  if (selection.echecs.length > 0) {
    return {
      candidates: [],
      incomplete: [sourceId],
      stats: { paires: 0, baisses: 0, echecs: selection.echecs.length },
      notes: {
        recherche: [selection.recherche],
        echecs: selection.echecs.map((motif) => ({ motif })),
      },
    }
  }
  const versions = legalUnits.map((unit) => {
    const version = ctx.versions.get(unit.split('@')[0] ?? '')
    if (!version || legalUnit(version) !== unit)
      throw new Error(`Unité légale absente de la projection : ${unit}`)
    return { ...versionRef(version), text_sha256: version.textSha256 }
  })
  const source = versions.find((version) => version.id === sourceId)
  if (!source) throw new Error(`Article source absent de la chaîne : ${sourceId}`)
  const candidates: Candidate[] = []
  const traces = selection.paires.map(({ id, a, b }) => {
    const entreeA = trajectoires[a]
    const entreeB = trajectoires[b]
    const sortieA = rejeu.sorties[a]
    const sortieB = rejeu.sorties[b]
    if (!entreeA || !entreeB || !sortieA || !sortieB) throw new Error(`Paire incomplète : ${id}.`)
    const mois = moisDuPas(entreeA, entreeB)
    const delta = sortieB.salaireNetApresIrCentimes - sortieA.salaireNetApresIrCentimes
    const basculeRecouvrement =
      sortieA.impotCentimes.impot_mis_en_recouvrement === 0 &&
      sortieB.impotCentimes.impot_mis_en_recouvrement > 0
    const preuve = {
      profil,
      provenancePaie,
      mois,
      trajectoireA: { entrees: entreeA, sorties: sortieA },
      trajectoireB: { entrees: entreeB, sorties: sortieB },
      deltaCentimes: delta,
      basculeRecouvrement,
      source,
      versions,
      ...rejeu.pins,
    }
    const classe = classement(delta)
    if (classe)
      candidates.push({
        type: 'FALAISE',
        subtype: 'chaine_revenu',
        sourceId,
        legalUnits,
        fingerprintParts: [sourceId, mois, hashOf([profil, entreeA, entreeB, sortieA, sortieB])],
        claim: `Dans le calcul Catala de cette paire de paies, 1 € brut supplémentaire réduit le salaire annuel net après impôt de ${(-delta / 100).toFixed(2).replace('.', ',')} €.`,
        proof: preuve,
        // Champ commun : le certificat et le rejeu lisent le même indice.
        signal: classe.signal,
        certificateDetails: {
          pinned: { ...rejeu.pins, corpus_commit: rejeu.corpusCommit },
          comparaisons: rejeu.comparaisons,
        },
      })
    return { id, ...preuve, ...classe }
  })
  return {
    candidates,
    covered: [sourceId],
    stats: { paires: traces.length, baisses: candidates.length },
    notes: {
      recherche: [selection.recherche],
      trajectoires: traces,
      ...(rejeu.comparaisons ? { comparaisons: [rejeu.comparaisons] } : {}),
    },
  }
}

export const detector: Detector = {
  name: 'chaine-revenu',
  version: '1.1.0',
  family: 'chaine-revenu',
  types: ['FALAISE'],
  describe: 'Salaire annuel net après impôt après une hausse de 1 € sur une paie (sandbox, à la demande).',
  onDemand: true,
  prepare,
  scan,
}
