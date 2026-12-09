import { comparerChaine } from '../catala/chaine-comparaisons.ts'
import {
  classement,
  legalUnits,
  moisDuPas,
  paires,
  profil,
  provenancePaie,
  rejouerChaine,
  sourceId,
  trajectoires,
} from '../catala/chaine-revenu.ts'
import { hashOf, legalUnit, versionRef } from '../certificate.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext } from '../types.ts'

type Rejeu = Awaited<ReturnType<typeof rejouerChaine>>
type Comparaisons = Awaited<ReturnType<typeof comparerChaine>>

async function prepare(_ctx: SweepContext, options: ScanOptions = {}) {
  if ((options.codes && !options.codes.has('CGI')) || (options.only && !options.only.has(sourceId))) return
  const rejeu = await rejouerChaine()
  const comparaisons = options.fresh ? undefined : await comparerChaine(rejeu.sorties)
  return { ...rejeu, comparaisons }
}

function scan(ctx: SweepContext, _options: ScanOptions = {}, prepared?: unknown): ScanResult {
  const rejeu = prepared as (Rejeu & { comparaisons?: Comparaisons }) | undefined
  if (!rejeu) return { candidates: [], stats: { paires: 0 } }
  const versions = legalUnits.map((unit) => {
    const version = ctx.versions.get(unit.split('@')[0] ?? '')
    if (!version || legalUnit(version) !== unit)
      throw new Error(`Unité légale absente de la projection : ${unit}`)
    return { ...versionRef(version), text_sha256: version.textSha256 }
  })
  const source = versions.find((version) => version.id === sourceId)
  if (!source) throw new Error(`Article source absent de la chaîne : ${sourceId}`)
  const candidates: Candidate[] = []
  const traces = paires.map(({ id, a, b }) => {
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
    stats: { paires: traces.length, baisses: candidates.length },
    notes: {
      trajectoires: traces,
      ...(rejeu.comparaisons ? { comparaisons: [rejeu.comparaisons] } : {}),
    },
  }
}

export const detector: Detector = {
  name: 'chaine-revenu',
  version: '1.0.0',
  family: 'chaine-revenu',
  types: ['FALAISE'],
  describe: 'Salaire annuel net après impôt après une hausse de 1 € sur une paie (sandbox, à la demande).',
  onDemand: true,
  prepare,
  scan,
}
