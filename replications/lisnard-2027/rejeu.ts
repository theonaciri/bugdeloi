export type Etat = 'satisfait' | 'non satisfait' | 'hors champ' | 'indéterminé'

export function plancher(faits: {
  fixe: boolean | null
  stable: boolean | null
  sansIrrégularitéDangereuse: boolean | null
  nonGlissant: boolean | null
  nettoyable: boolean | null
  desinfectable: boolean | null
}): [Etat, Etat] {
  const conjonction = (...values: (boolean | null)[]): Etat =>
    values.includes(false) ? 'non satisfait' : values.includes(null) ? 'indéterminé' : 'satisfait'
  return [
    conjonction(faits.fixe, faits.stable, faits.sansIrrégularitéDangereuse, faits.nonGlissant),
    conjonction(faits.nettoyable, faits.desinfectable),
  ]
}

export function commandeNeuve(faits: {
  erpNeuf: boolean
  commandeManuelle: boolean
  usagePublic: boolean
  hautCm: number | null
}): Etat {
  if (!faits.erpNeuf || !faits.commandeManuelle || !faits.usagePublic) return 'hors champ'
  if (faits.hautCm === null) return 'indéterminé'
  return faits.hautCm >= 90 && faits.hautCm <= 130 ? 'satisfait' : 'non satisfait'
}

export function renvoiImpayes(version: '2026' | '2027', lecture: 'litterale' | 'article-impaye'): string {
  if (version === '2026') return 'R824-1 · définition de l’impayé'
  if (lecture === 'article-impaye') return 'R824-2 · définition de l’impayé'
  return 'R824-1 · bailleurs assimilés ; la définition cherchée n’y figure pas'
}

export const planchers = [
  {
    id: 'compatible',
    label: 'Fixe, stable, antidérapant et nettoyable',
    input: {
      fixe: true,
      stable: true,
      sansIrrégularitéDangereuse: true,
      nonGlissant: true,
      nettoyable: true,
      desinfectable: true,
    },
  },
  {
    id: 'glissant',
    label: 'Le même sol, mais glissant',
    input: {
      fixe: true,
      stable: true,
      sansIrrégularitéDangereuse: true,
      nonGlissant: false,
      nettoyable: true,
      desinfectable: true,
    },
  },
  {
    id: 'non-renseigne',
    label: 'Adhérence non renseignée',
    input: {
      fixe: true,
      stable: true,
      sansIrrégularitéDangereuse: true,
      nonGlissant: null,
      nettoyable: true,
      desinfectable: true,
    },
  },
] as const

export const commandes = [
  {
    id: 'prise',
    label: 'Prise simple à 140 cm (sans commande)',
    input: { erpNeuf: true, commandeManuelle: false, usagePublic: true, hautCm: 140 },
  },
  {
    id: 'interrupteur-haut',
    label: 'Commande publique à 140 cm',
    input: { erpNeuf: true, commandeManuelle: true, usagePublic: true, hautCm: 140 },
  },
  {
    id: 'interrupteur-limite',
    label: 'Commande publique à 130 cm',
    input: { erpNeuf: true, commandeManuelle: true, usagePublic: true, hautCm: 130 },
  },
] as const

type ProcedureParallele = 'non renseignée' | 'en cours' | 'achevée'

// Cas synthétiques du nouveau régime : location ordinaire, bénéficiaire d’une aide,
// défaut constaté par le bailleur le 10/01/2027, pas de signalement avant 2027.
// Le solde est la dette du locataire pour cette dépense, sans sommes conservées par la caisse.
const dateTroisMois = '2027-04-10'

export function rejouerImpayes2027(
  faits: { date: string; soldeCentimes: number; organismeInforme: boolean },
  procedure: ProcedureParallele,
) {
  const parMontant = faits.soldeCentimes > 45_000
  const parDuree = faits.soldeCentimes > 0 && faits.date >= dateTroisMois
  return {
    impaye: parMontant || parDuree,
    parMontant,
    parDuree,
    saisine: faits.organismeInforme && faits.soldeCentimes > 0,
    renvoiLitteral: 'non qualifiable par ce renvoi',
    maintienR843_8:
      procedure === 'en cours' ? 'applicable' : procedure === 'achevée' ? 'sans objet' : 'indéterminé',
  }
}

export const impayes2027 = [
  { id: '450', label: '450,00 € encore dus au 10/02', date: '2027-02-10', soldeCentimes: 45_000 },
  { id: '450-01', label: '450,01 € encore dus au 10/02', date: '2027-02-10', soldeCentimes: 45_001 },
  { id: '451', label: '451,00 € encore dus au 10/02', date: '2027-02-10', soldeCentimes: 45_100 },
  { id: '100', label: '100,00 € encore dus au 11/04', date: '2027-04-11', soldeCentimes: 10_000 },
] as const
