/**
 * Mesure exploratoire : effet du barème de l'aide au logement en vigueur depuis le 1er octobre 2026 sur le moteur,
 * qui calcule au 1er juillet. Les valeurs d'octobre remplacent celles de `APL` le temps du calcul ; le moteur n'est
 * pas modifié. `bun replications/bareme-apl-2026-10/mesure.ts`
 */
import { calculerSituation, type SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'
import { APL } from '../../packages/sociofiscal/src/parametres.ts'

/** Arrêté du 27 septembre 2019, versions du 1er octobre 2026. Montants en centimes. */
const OCTOBRE = {
  // Art. 7, LEGIARTI000054926452.
  plafondsLoyer: {
    1: { seul: 33697, couple: 40640, une: 45932, supplement: 6665 },
    2: { seul: 29368, couple: 35947, une: 40449, supplement: 5888 },
    3: { seul: 27525, couple: 33367, une: 37413, supplement: 5362 },
  },
  // Art. 9, LEGIARTI000054926442.
  charges: 6129,
  chargesParPersonne: 1390,
  // Art. 13, LEGIARTI000054926435.
  p0Minimum: 4001,
  // Art. 14, LEGIARTI000054926430 : loyers de référence.
  reference: { seul: 29368, couple: 35947, une: 40449, supplement: 5888 },
}

/** Tirage reproductible (mulberry32). */
let etat = 20270102
const alea = () => {
  etat = (etat + 0x6d2b79f5) | 0
  let t = Math.imul(etat ^ (etat >>> 15), 1 | etat)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const entier = (max: number) => Math.floor(alea() * (max + 1))

const foyers: SituationFoyer[] = Array.from({ length: 10_000 }, () => {
  const couple = alea() < 0.4
  return {
    revenuNetImposableEuros: entier(25_000),
    situationFamiliale: couple ? 'ImpositionCommune' : 'Célibataire',
    enfantsAChargeExclusiveOuPrincipale: entier(3),
    appreciationVitSeul: !couple,
    domicileFiscal: 'Métropole',
    logement: { zone: (1 + entier(2)) as 1 | 2 | 3, loyerMensuelEuros: 150 + entier(800) },
    activite: {},
  }
})

const juillet = foyers.map((f) => calculerSituation(f).aideLogement)
Object.assign(APL, OCTOBRE)
const ecarts = foyers
  .map((f, i) => Math.round((calculerSituation(f).aideLogement - (juillet[i] as number)) * 100) / 100)
  .filter((e) => e !== 0)
  .sort((a, b) => a - b)

console.log({
  aides: juillet.filter((m) => m > 0).length,
  modifiees: ecarts.length,
  hausses: ecarts.filter((e) => e > 0).length,
  mediane: ecarts[Math.floor(ecarts.length / 2)],
  min: ecarts[0],
  max: ecarts.at(-1),
})
