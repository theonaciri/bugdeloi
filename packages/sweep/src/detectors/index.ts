import type { Detector } from '../types.ts'
import { detector as caduc } from './caduc.ts'
import { detector as catalaDefauts } from './catala-defauts.ts'
import { detector as chaineRevenu } from './chaine-revenu.ts'
import { detector as definitions } from './definitions.ts'
import { detector as numerotation } from './numerotation.ts'
import { detector as refMorteLiens } from './ref-morte-liens.ts'
import { detector as refMorteTexte } from './ref-morte-texte.ts'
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
]

export const DEFAULT_DETECTORS: readonly Detector[] = DETECTORS.filter((d) => !d.onDemand)

export function detectorByName(name: string): Detector | undefined {
  return DETECTORS.find((d) => d.name === name)
}
