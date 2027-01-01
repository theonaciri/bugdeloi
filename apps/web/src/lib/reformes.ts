/** Résumé d'une réforme pour l'affichage : `simulerReforme` sans les traces, trop lourdes à transmettre. */
import type { Montants, SituationFoyer } from '@bugdeloi/sociofiscal'
import { type CategorieReforme, simulerReforme } from '@bugdeloi/sociofiscal/reforms'

const montants = ({
  impot,
  impotBrutAvant1657,
  allocationsFamiliales,
  aideLogement,
  primeActivite,
  rsa,
  soutienFamilial,
  revenuDisponible,
}: Montants): Montants => ({
  impot,
  impotBrutAvant1657,
  allocationsFamiliales,
  aideLogement,
  primeActivite,
  rsa,
  soutienFamilial,
  revenuDisponible,
})

export function resumerReforme(situation: SituationFoyer, id: string) {
  const r = simulerReforme(situation, id)
  return {
    avant: montants(r.avant),
    apres: montants(r.apres),
    ecart: r.ecartNetEuros,
    falaises: r.impactFalaises,
    foyersTypes: r.foyersTypes.map((f) => ({
      id: f.id,
      libelle: f.libelle,
      avant: f.avant.revenuDisponible,
      apres: f.apres.revenuDisponible,
      ecart: f.ecartNetEuros,
    })),
  }
}
export type ResumeReforme = ReturnType<typeof resumerReforme>

export const CATEGORIES_REFORME: { id: CategorieReforme; libelle: string }[] = [
  { id: 'parlement', libelle: 'Parlement' },
  { id: 'correction_falaise', libelle: 'Correction de falaise' },
  { id: 'presidentielle_2027', libelle: 'Scénarios 2027' },
]
