/** Comparaison pure : les montants du moteur face à ceux d'OpenFisca, poste par poste. Sans Python. */
import type { SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'

export const POSTES = [
  'nombreDeParts',
  'impot',
  'allocationsFamiliales',
  'aideLogement',
  'primeActivite',
  'rsa',
] as const
export type Poste = (typeof POSTES)[number]

/** Montants annuels en euros. Un poste absent n'a pas été calculé par OpenFisca pour ce foyer. */
export type Valeurs = Partial<Record<Poste, number>>

export type Cause = 'arrondis de l’impôt' | 'aucun état cohérent RSA et aide au logement' | 'non expliqué'

export interface Ecart {
  foyer: number
  poste: Poste
  moteur: number
  openfisca: number
  cause: Cause
}

/** En euros par an : les deux calculs arrondissent au centime par mois, puis comptent douze mois. */
export const TOLERANCE = 1

/** Ce que le moteur déclare calculer pour ce foyer. */
export function compare(situation: SituationFoyer, poste: Poste): boolean {
  if (poste === 'nombreDeParts' || poste === 'impot') return true
  if (situation.domicileFiscal !== 'Métropole' || situation.enfantsEnResidenceAlternee) return false
  if (poste === 'allocationsFamiliales') return true
  if (poste === 'aideLogement') return situation.logement !== undefined
  return situation.activite !== undefined
}

function cause(poste: Poste, moteur: number, openfisca: number, sansEtat: boolean): Cause {
  // Les deux calculs n'arrondissent pas au même endroit ; près de 61 €, deux euros changent le montant dû.
  // Deux euros d'arrondi, ou le même effet au seuil de recouvrement : rien d'un côté, 61 à 63 € de l'autre.
  const auSeuil = Math.min(moteur, openfisca) === 0 && Math.max(moteur, openfisca) <= 63
  if (poste === 'impot' && (Math.abs(openfisca - moteur) <= 2 || auSeuil)) return 'arrondis de l’impôt'
  if (poste === 'rsa' && sansEtat && moteur === 0) return 'aucun état cohérent RSA et aide au logement'
  return 'non expliqué'
}

export function comparer(
  foyers: SituationFoyer[],
  moteur: (Valeurs & { rsaAplIndetermine: boolean })[],
  openfisca: Valeurs[],
) {
  const comptes = Object.fromEntries(POSTES.map((p) => [p, { compares: 0, ecarts: 0 }])) as Record<
    Poste,
    { compares: number; ecarts: number }
  >
  const ecarts: Ecart[] = []
  for (const [i, situation] of foyers.entries()) {
    for (const poste of POSTES) {
      if (!compare(situation, poste)) continue
      const a = moteur[i]?.[poste]
      const b = openfisca[i]?.[poste]
      // Un montant manquant ne doit jamais passer pour un accord.
      if (a === undefined || b === undefined) throw new Error(`Foyer ${i} : ${poste} manquant.`)
      comptes[poste].compares += 1
      if (Math.abs(a - b) <= (poste === 'nombreDeParts' ? 0 : TOLERANCE)) continue
      comptes[poste].ecarts += 1
      const sansEtat = moteur[i]?.rsaAplIndetermine ?? false
      ecarts.push({ foyer: i, poste, moteur: a, openfisca: b, cause: cause(poste, a, b, sansEtat) })
    }
  }
  return { comptes, ecarts }
}
