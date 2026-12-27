import type { Detector } from '../types.ts'
import { detector as caduc } from './caduc.ts'
import { detector as catalaDefauts } from './catala-defauts.ts'
import { detector as chaineRevenu } from './chaine-revenu.ts'
import { detector as decretAttendu } from './decret-attendu.ts'
import { detector as definitions } from './definitions.ts'
import { detector as numeroReutilise } from './numero-reutilise.ts'
import { detector as numerotation } from './numerotation.ts'
import { detector as prorogationTardive } from './prorogation-tardive.ts'
import { detector as refMorteHorsCorpus } from './ref-morte-hors-corpus.ts'
import { detector as refMorteLiens } from './ref-morte-liens.ts'
import { detector as refMorteTexte } from './ref-morte-texte.ts'
import { detector as renvoiSubdivision } from './renvoi-subdivision.ts'
import { detector as renvoiTemporel } from './renvoi-temporel.ts'

import { detector as subdivisionAbrogee } from './subdivision-abrogee.ts'
import { detector as syntaxe } from './syntaxe.ts'

/** Ordre d'exécution et de numérotation des findings. Les détecteurs `onDemand` sont hors du balayage par défaut. */
export const DETECTORS: readonly Detector[] = [
  refMorteLiens,
  refMorteTexte,
  numerotation,
  definitions,
  syntaxe,
  caduc,
  catalaDefauts,
  chaineRevenu,
  renvoiSubdivision,
  decretAttendu,
  prorogationTardive,
  subdivisionAbrogee,
  renvoiTemporel,
  refMorteHorsCorpus,

  numeroReutilise,
]

export const DEFAULT_DETECTORS: readonly Detector[] = DETECTORS.filter((d) => !d.onDemand)

export function detectorByName(name: string): Detector | undefined {
  return DETECTORS.find((d) => d.name === name)
}
