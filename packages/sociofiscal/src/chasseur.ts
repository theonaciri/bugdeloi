import { type Calcul, calculer, type SituationFoyer } from './calcul.ts'
import { SEUIL_FALAISE_EUROS } from './engine.ts'
import { DROIT_EN_VIGUEUR, type Parametres } from './parametres.ts'
import { type Passage, TEXTES } from './textes.ts'

export interface OptionsChasse {
  /** Revenu de départ, en euros. 0 par défaut. */
  min?: number
  /** Revenu d'arrivée, en euros. 60 000 par défaut. */
  max?: number
  /** Écart entre deux revenus comparés, en euros entiers. 1 par défaut ; au-delà, une falaise peut échapper. */
  pas?: number
}

export interface Falaise {
  revenuAvant: number
  revenuApres: number
  /** Variation du revenu disponible, en euros par an. Toujours négative. */
  delta: number
  ecarts: {
    impot: number
    allocationsFamiliales: number
    aideLogement: number
    primeActivite: number
    rsa: number
    soutienFamilial: number
  }
  /** Texte de la règle qui retire le plus. */
  cause: Passage
  libelleCause: string
}

/** Zone où plus de 60 % de chaque euro gagné est repris, mesurée par fenêtres d'environ 100 €. */
export interface PicMarginal {
  debut: number
  fin: number
  tauxMaximalPct: number
  tauxMoyenPct: number
}

export interface PointCourbe {
  revenu: number
  revenuDisponible: number
}

export interface RapportFalaises {
  min: number
  max: number
  pas: number
  revenusCompares: number
  falaises: Falaise[]
  plusForteFalaise?: Falaise
  picsMarginaux: PicMarginal[]
  /** Points à relier pour tracer la courbe : grille régulière et deux côtés des plus fortes falaises. */
  courbe: PointCourbe[]
}

export const SEUIL_PIC_PCT = 60
const LARGEUR_FENETRE = 100
const POINTS_COURBE = 240
const REVENUS_MAXIMUM = 500_000

function expliquer(avant: Calcul, apres: Calcul): Pick<Falaise, 'ecarts' | 'cause' | 'libelleCause'> {
  const ecarts = {
    impot: apres.ir.recouvre - avant.ir.recouvre,
    allocationsFamiliales: (apres.af.montant - avant.af.montant) / 100,
    aideLogement: (apres.annuel.aide - avant.annuel.aide) / 100,
    primeActivite: (apres.annuel.prime - avant.annuel.prime) / 100,
    rsa: (apres.annuel.rsa - avant.annuel.rsa) / 100,
    soutienFamilial: (apres.annuel.soutien - avant.annuel.soutien) / 100,
  }
  const pertes: [number, Passage, string][] = [
    [
      ecarts.impot,
      avant.ir.recouvre === 0 ? TEXTES.cgi1657Seuil : TEXTES.cgi197Bareme,
      avant.ir.recouvre === 0 ? 'Début du recouvrement de l’impôt' : 'Hausse de l’impôt',
    ],
    [-ecarts.allocationsFamiliales, TEXTES.cssD521_1, 'Baisse des allocations familiales'],
    [
      -ecarts.aideLogement,
      avant.beneficiaireRsa && !apres.beneficiaireRsa ? TEXTES.cchR822_17 : TEXTES.cchD823_17,
      avant.beneficiaireRsa && !apres.beneficiaireRsa
        ? 'Sortie du RSA : les revenus comptent à nouveau pour l’aide au logement'
        : 'Ressources arrondies à la centaine supérieure pour l’aide au logement',
    ],
    [-ecarts.primeActivite, TEXTES.cssD846_2, 'Fin ou baisse de la prime d’activité'],
    [-ecarts.rsa, TEXTES.casfR262_39, 'Fin du RSA'],
  ]
  const [, cause, libelleCause] = pertes.reduce((a, b) => (b[0] > a[0] ? b : a))
  return { ecarts, cause, libelleCause }
}

export function chasserFalaises(
  foyerBase: SituationFoyer,
  { min = 0, max = 60_000, pas = 1 }: OptionsChasse = {},
  droit: Parametres = DROIT_EN_VIGUEUR,
): RapportFalaises {
  if (![min, max, pas].every(Number.isInteger) || min < 0 || pas < 1 || max <= min) {
    throw new RangeError('Bornes et pas : des euros entiers, avec min < max et pas ≥ 1.')
  }
  const nombre = Math.floor((max - min) / pas) + 1
  if (nombre > REVENUS_MAXIMUM)
    throw new RangeError('Balayage trop long : réduire la plage ou agrandir le pas.')
  const calcul = (revenu: number) => calculer(droit, { ...foyerBase, revenuNetImposableEuros: revenu })

  const disponible = new Float64Array(nombre)
  const falaises: Falaise[] = []
  let precedent: Calcul | undefined
  for (let i = 0; i < nombre; i++) {
    const revenu = min + i * pas
    const c = calcul(revenu)
    disponible[i] = c.disponible / 100
    const delta = precedent ? (c.disponible - precedent.disponible) / 100 : 0
    if (precedent && delta < -SEUIL_FALAISE_EUROS) {
      falaises.push({ revenuAvant: revenu - pas, revenuApres: revenu, delta, ...expliquer(precedent, c) })
    }
    precedent = c
  }
  const gravite = falaises.toSorted((a, b) => a.delta - b.delta)

  const picsMarginaux: PicMarginal[] = []
  const saut = Math.max(1, Math.round(LARGEUR_FENETRE / pas))
  const lire = (i: number) => disponible[i] ?? 0
  let zone: { debut: number; fin: number; maximum: number } | undefined
  const fermer = () => {
    if (!zone) return
    const [debut, fin] = [min + zone.debut * pas, min + zone.fin * pas]
    const garde = lire(zone.fin) - lire(zone.debut)
    picsMarginaux.push({
      debut,
      fin,
      tauxMaximalPct: Math.round(zone.maximum * 100) / 100,
      tauxMoyenPct: Math.round((1 - garde / (fin - debut)) * 10_000) / 100,
    })
    zone = undefined
  }
  for (let i = 0; i + saut < nombre; i += saut) {
    const taux = (1 - (lire(i + saut) - lire(i)) / (saut * pas)) * 100
    if (taux > SEUIL_PIC_PCT) {
      zone = { debut: zone?.debut ?? i, fin: i + saut, maximum: Math.max(zone?.maximum ?? 0, taux) }
    } else fermer()
  }
  fermer()

  const indices = new Set([nombre - 1])
  const grille = Math.max(1, Math.floor(nombre / POINTS_COURBE))
  for (let i = 0; i < nombre; i += grille) indices.add(i)
  for (const f of gravite.slice(0, 20)) {
    indices.add((f.revenuAvant - min) / pas)
    indices.add((f.revenuApres - min) / pas)
  }
  const courbe = [...indices]
    .sort((a, b) => a - b)
    .map((i) => ({ revenu: min + i * pas, revenuDisponible: lire(i) }))

  return {
    min,
    max,
    pas,
    revenusCompares: nombre,
    falaises,
    plusForteFalaise: gravite[0],
    picsMarginaux,
    courbe,
  }
}
