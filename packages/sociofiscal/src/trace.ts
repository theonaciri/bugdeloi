import type { Calcul, SituationFoyer } from './calcul.ts'
import { AF, APL, ASF, MINIMA, type Parametres, REFACTION } from './parametres.ts'
import { type CodeJuridique, type Passage, TEXTES } from './textes.ts'

export type Domaine = 'ir' | 'af' | 'asf' | 'apl' | 'rsa' | 'prime'

/** Une règle appliquée, ou écartée, pour ce foyer. */
export interface TraceStep {
  /** Stable d'un foyer à l'autre : permet de comparer deux traces. */
  id: string
  domaine: Domaine
  code: Exclude<CodeJuridique, 'CT'>
  article: string
  legiarti: string
  legifranceUrl: string
  /** Début de validité de la version LEGI, au format AAAA-MM-JJ. */
  version: string
  /** SHA-256 du texte complet de cette version. */
  empreinte: string
  titre: string
  /** Mots exacts du texte officiel. */
  extrait: string
  formule: string
  /** Montant annuel que cette règle produit ou modifie pour le foyer, en euros. */
  montantEuros: number
  /** La règle change quelque chose pour ce foyer. */
  actif: boolean
  /** Le foyer est du côté protégé d'un seuil : le franchir retire tout le montant d'un coup. */
  declencheurFalaise?: boolean
  /** Dernière étape du domaine : son montant est celui du résultat. */
  resultat?: boolean
}

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
export const euros = (n: number) => `${nombre.format(n)} €`
const centimes = (n: number) => Math.round(n) / 100
const pourcent = (n: number) => `${nombre.format(n)} %`

export function construireTrace(p: Parametres, s: SituationFoyer, c: Calcul): TraceStep[] {
  const { e, ir, af } = c
  const trace: TraceStep[] = []
  const etape = (
    domaine: Domaine,
    id: string,
    texte: Passage<Exclude<CodeJuridique, 'CT'>>,
    titre: string,
    formule: string,
    montantEuros: number,
    actif: boolean,
    options: Pick<TraceStep, 'declencheurFalaise' | 'resultat'> = {},
  ) => trace.push({ id, domaine, ...texte, titre, formule, montantEuros, actif, ...options })

  // Impôt sur le revenu.
  const parts = ir.quarts / 4
  const enfants = e.exclusifs + e.alternes
  const reference = ir.reference400 / 400
  etape(
    'ir',
    'ir-parts',
    TEXTES.cgi194,
    'Compter les parts du foyer',
    `${nombre.format(ir.reference / 4)} part(s) d’adulte et ${enfants} enfant(s) à charge : ${nombre.format(parts)} part(s).`,
    0,
    true,
  )
  if (e.alternes > 0) {
    etape(
      'ir',
      'ir-parts-alternance',
      TEXTES.cgi194Alternance,
      'Partager les parts des enfants en résidence alternée',
      `${e.alternes} enfant(s) en alternance : ${nombre.format(ir.quartsAlternes / 4)} part(s).`,
      0,
      true,
    )
  }
  if (e.invalides > 0 || s.ancienCombattantPlus74) {
    etape(
      'ir',
      'ir-parts-195',
      TEXTES.cgi195,
      'Ajouter les demi-parts d’invalidité ou d’ancien combattant',
      ir.quarts195 > 0
        ? `${nombre.format(ir.quarts195 / 4)} part(s) en plus.`
        : 'Aucune part : la règle ne s’applique pas à une personne seule avec enfant à charge.',
      0,
      ir.quarts195 > 0,
    )
  }
  etape(
    'ir',
    'ir-bareme',
    TEXTES.cgi197Bareme,
    'Appliquer le barème à chaque part',
    `${euros(ir.revenu)} ÷ ${nombre.format(parts)} part(s), barème par tranches, puis × ${nombre.format(parts)} = ${euros(ir.brut)}. Dernière tranche touchée : ${pourcent(ir.tauxTrancheBareme)}.`,
    centimes(ir.brut * 100),
    ir.brut > 0,
  )
  if (ir.quarts > ir.reference) {
    const trancheApresPlafond =
      ir.tauxTrancheEffectif === ir.tauxTrancheBareme
        ? `Le prochain euro reste dans la tranche à ${pourcent(ir.tauxTrancheEffectif)}.`
        : `L’avantage n’augmente plus : le prochain euro passe de la tranche à ${pourcent(ir.tauxTrancheBareme)} à celle à ${pourcent(ir.tauxTrancheEffectif)}.`
    etape(
      'ir',
      'ir-plafond-quotient',
      TEXTES.cgi197Plafond,
      'Limiter l’avantage des parts supplémentaires',
      ir.plafonne
        ? `Avantage limité à ${euros(ir.avantage)} : ${euros(reference)} − ${euros(ir.avantage)} = ${euros(reference - ir.avantage)}. ${trancheApresPlafond}`
        : `Avantage de ${euros(reference - ir.brut)}, sous la limite de ${euros(ir.avantage)}.`,
      ir.plafonne ? centimes((reference - ir.avantage - ir.brut) * 100) : 0,
      ir.plafonne,
    )
  }
  if (s.domicileFiscal !== 'Métropole') {
    const regle = REFACTION[s.domicileFiscal]
    etape(
      'ir',
      'ir-outre-mer',
      TEXTES.cgi197OutreMer,
      'Réduire l’impôt outre-mer',
      `${regle.taux} % de ${euros(ir.apresPlafond)}, au plus ${euros(regle.limite)} : ${euros(ir.refaction)}.`,
      ir.refaction,
      ir.refaction > 0,
    )
  }
  const avantDecote = ir.apresPlafond - ir.refaction
  const forfait = e.couple ? p.decoteCouple : p.decoteSeul
  etape(
    'ir',
    'ir-decote',
    TEXTES.cgi197Decote,
    'Retirer la décote des petits impôts',
    ir.decote > 0
      ? `${euros(forfait)} − ${pourcent(p.decoteTaux / 100)} × ${euros(avantDecote)}, au plus l’impôt : ${euros(ir.decote)}.`
      : avantDecote > 0
        ? 'L’impôt est trop élevé pour la décote.'
        : 'Aucun impôt à diminuer.',
    ir.decote,
    ir.decote > 0,
  )
  etape(
    'ir',
    'ir-arrondi',
    TEXTES.cgi1657Arrondi,
    'Arrondir à l’euro',
    `${euros(ir.apresPlafond)} − ${euros(ir.refaction)} − ${euros(ir.decote)} = ${euros(ir.avantRecouvrement)}, chaque montant arrondi à l’euro.`,
    ir.avantRecouvrement,
    ir.avantRecouvrement > 0,
  )
  const nonRecouvre = ir.avantRecouvrement > 0 && ir.recouvre === 0
  etape(
    'ir',
    'ir-seuil-recouvrement',
    TEXTES.cgi1657Seuil,
    'Ne pas recouvrer un impôt trop faible',
    nonRecouvre
      ? `${euros(ir.avantRecouvrement)} est inférieur à ${euros(p.seuilRecouvrement)} : rien n’est dû.`
      : ir.recouvre > 0
        ? `${euros(ir.recouvre)} atteint ${euros(p.seuilRecouvrement)} : tout est dû.`
        : 'Aucun impôt calculé.',
    ir.recouvre,
    nonRecouvre,
    { resultat: true, declencheurFalaise: nonRecouvre },
  )

  // Soutien familial : une étape par taux, puis le total, sans condition de ressources.
  if (c.soutien.mensuel > 0) {
    const categories = [
      ['asf-un-parent', TEXTES.cssR523_7UnParent, e.soutienUnParent, ASF.unParent, 'd’un parent'],
      [
        'asf-deux-parents',
        TEXTES.cssR523_7DeuxParents,
        e.soutienDeuxParents,
        ASF.deuxParents,
        'des deux parents',
      ],
    ] as const
    for (const [id, texte, enfantsDesignes, taux, prive] of categories) {
      if (enfantsDesignes === 0) continue
      const montant = Math.round((enfantsDesignes * taux * AF.bmaf) / 10_000) * 12
      etape(
        'asf',
        id,
        texte,
        `Compter le taux pour les enfants privés ${prive}`,
        `${enfantsDesignes} enfant(s) × ${pourcent(taux / 100)} × ${euros(AF.bmaf / 100)} par mois, avant CRDS.`,
        centimes(montant),
        true,
      )
    }
    etape(
      'asf',
      'asf-montant',
      TEXTES.cssL523_2,
      'Verser l’allocation de soutien familial',
      `${euros(c.soutien.mensuel / 100)} par mois, sans condition de ressources, pour les enfants désignés.${
        e.soutienUnParent > 0 && e.soutienDeuxParents > 0
          ? ' Le total est arrondi une seule fois, au centime par mois : il peut différer de quelques centimes par an de la somme des deux lignes.'
          : ''
      }`,
      centimes(c.annuel.soutien),
      true,
      { resultat: true },
    )
  }

  // Allocations familiales.
  const horsPerimetre = af.tranche === 'hors_perimetre'
  etape(
    'af',
    'af-droit',
    TEXTES.cssL521_1,
    'Vérifier le nombre d’enfants',
    horsPerimetre
      ? 'Outre-mer, les règles des allocations familiales ne sont pas modélisées : le montant n’est pas calculé.'
      : enfants >= 2
        ? `${enfants} enfants à charge : le droit est ouvert.`
        : `${enfants} enfant à charge : il en faut deux.`,
    0,
    !horsPerimetre && enfants >= 2,
    { resultat: horsPerimetre || enfants < 2 },
  )
  if (!horsPerimetre && enfants >= 2) {
    const reduit = af.tranche !== 'taux_plein'
    etape(
      'af',
      'af-plafonds',
      TEXTES.cssD521_3,
      'Comparer les ressources aux plafonds',
      `Plafonds 2026 pour ${enfants} enfants : ${euros(af.plafonds[0])} et ${euros(af.plafonds[1])}. ${
        reduit
          ? `Le montant est divisé par ${af.tranche === 'taux_reduit_50' ? 2 : 4}.`
          : 'Le montant est entier.'
      }`,
      0,
      reduit,
    )
    if (e.majores > 0) {
      etape(
        'af',
        'af-majoration-age',
        TEXTES.cssR521_1,
        'Ajouter la majoration pour âge',
        `${af.majorations} enfant(s) y ouvrent droit : ${euros(centimes(af.majoration))} par an.`,
        centimes(af.majoration),
        af.majorations > 0,
      )
    }
    if (reduit) {
      etape(
        'af',
        'af-complement',
        TEXTES.cssD521_1Complement,
        'Adoucir le passage d’un plafond',
        `Complément de ${euros(centimes(af.complement))} par an.`,
        centimes(af.complement),
        af.complement > 0,
      )
    }
    if (e.alternes > 0) {
      etape(
        'af',
        'af-alternance',
        TEXTES.cssR521_3,
        'Partager les allocations entre les parents',
        `(${enfants} − ${e.alternes} × 0,5) ÷ ${enfants} du montant.`,
        0,
        true,
      )
    }
    etape(
      'af',
      'af-montant',
      TEXTES.cssD521_1,
      'Calculer les allocations de l’année',
      `Pourcentages de la base de 478,16 €, sur douze mois : ${euros(centimes(af.montant))}.`,
      centimes(af.montant),
      true,
      { resultat: true },
    )
  }

  // RSA, puis aide au logement et prime d'activité, dans l'ordre où elles dépendent l'une de l'autre.
  if (c.rsa) {
    const { rsa } = c
    etape(
      'rsa',
      'rsa-forfait',
      TEXTES.casfR262_1,
      'Fixer le montant forfaitaire du foyer',
      `${euros(MINIMA.rsa / 100)} pour une personne, majorés selon la composition : ${euros(centimes(rsa.forfait))} par mois.`,
      centimes(rsa.forfait * 12),
      true,
    )
    if (s.logement) {
      etape(
        'rsa',
        'rsa-aide-logement-comptee',
        TEXTES.casfR262_10,
        'Compter une partie de l’aide au logement',
        `${euros(centimes(rsa.logement))} par mois comptent comme une ressource.`,
        centimes(rsa.logement * 12),
        rsa.logement > 0,
      )
    }
    if (c.soutien.compte > 0) {
      etape(
        'rsa',
        'rsa-soutien-compte',
        TEXTES.casfR262_10_1,
        'Compter une part du soutien familial',
        `${euros(centimes(c.soutien.compteEuros * 100))} par mois comptent comme une ressource : 22,5 % ou 30 % de la base par enfant.`,
        centimes(c.soutien.compteEuros * 1200),
        true,
      )
    }
    etape(
      'rsa',
      'rsa-montant',
      TEXTES.casfL262_2,
      'Compléter les ressources jusqu’au forfait',
      rsa.calcule > 0
        ? `Forfait moins ressources : ${euros(centimes(rsa.calcule))} par mois.`
        : 'Les ressources atteignent le montant forfaitaire : pas de RSA.',
      centimes(rsa.calcule * 12),
      rsa.calcule > 0,
    )
    const sousMinimum = rsa.calcule > 0 && rsa.verse === 0
    etape(
      'rsa',
      'rsa-minimum',
      TEXTES.casfR262_39,
      'Ne pas verser un RSA trop faible',
      c.indetermine
        ? `Aucun état n’est cohérent entre le RSA et l’aide au logement. Verser le RSA augmente cette aide (CCH, art. R. 822-17), et le RSA tombe alors à ${euros(centimes(rsa.calcule))} par mois, montant non versé. Sans RSA, l’aide baisse et le RSA redevient dû. Il est mis à zéro.`
        : sousMinimum
          ? `${euros(centimes(rsa.calcule))} par mois est inférieur à 6 € : rien n’est versé.`
          : `${euros(centimes(rsa.verse))} versés par mois.`,
      centimes(c.annuel.rsa),
      sousMinimum,
      { resultat: true },
    )
  }

  if (s.logement) {
    const montant = centimes(c.annuel.aide)
    etape(
      'apl',
      'apl-droit',
      TEXTES.cchL821_1,
      'Demander l’aide au logement d’un locataire',
      `Loyer de ${euros(e.loyer / 100)} par mois, zone ${s.logement.zone}.`,
      0,
      true,
    )
    etape(
      'apl',
      'apl-neutralisation-rsa',
      TEXTES.cchR822_17,
      'Ignorer les revenus d’activité d’un bénéficiaire du RSA',
      c.beneficiaireRsa
        ? `Le foyer perçoit le RSA : ses ${euros(e.revenu / 100)} de revenus d’activité comptent pour 0 €.`
        : 'Le foyer ne perçoit pas le RSA : ses revenus comptent.',
      c.beneficiaireRsa ? montant : 0,
      c.beneficiaireRsa,
      { declencheurFalaise: c.beneficiaireRsa },
    )
    etape(
      'apl',
      'apl-participation',
      TEXTES.cchD823_17,
      'Calculer la part de loyer laissée au foyer',
      `Ressources retenues : ${euros(Math.ceil(c.ressourcesAide / 10_000) * 100)}, arrondies à la centaine supérieure.`,
      0,
      c.ressourcesAide > 0,
    )
    const [debut] = APL.degressivite[s.logement.zone]
    const personnes = enfants
    const grille = APL.plafondsLoyer[s.logement.zone]
    const plafond =
      personnes === 0
        ? e.couple
          ? grille.couple
          : grille.seul
        : grille.une + (personnes - 1) * grille.supplement
    if (e.loyer * 10 > debut * plafond) {
      etape(
        'apl',
        'apl-loyer-eleve',
        TEXTES.cchD823_16Degressivite,
        'Réduire l’aide pour un loyer élevé',
        `Le loyer dépasse ${nombre.format(debut / 10)} fois le plafond de ${euros(plafond / 100)}.`,
        0,
        true,
      )
    }
    etape(
      'apl',
      'apl-montant',
      TEXTES.cchD823_16,
      'Loyer retenu, plus charges, moins part du foyer',
      `Après 5 € de minoration, 0,5 % de CRDS et arrondi à l’euro inférieur : ${euros(c.aideMensuelle)} par mois.`,
      montant,
      c.aideMensuelle > 0,
      { resultat: true },
    )
  }

  if (c.prime) {
    const { prime } = c
    const travaille = e.revenu > 0
    etape(
      'prime',
      'prime-forfait',
      TEXTES.cssD843_1,
      'Fixer le montant forfaitaire du foyer',
      `${euros(MINIMA.prime / 100)} pour une personne, majorés selon la composition : ${euros(centimes(prime.forfait))} par mois.`,
      centimes(prime.forfait * 12),
      travaille,
    )
    etape(
      'prime',
      'prime-fraction',
      TEXTES.cssD843_3,
      'Ajouter une part des revenus professionnels',
      `59,85 % × ${euros(e.revenu / 1200)} = ${euros(centimes(prime.fraction))} par mois.`,
      centimes(prime.fraction * 12),
      travaille,
    )
    etape(
      'prime',
      'prime-bonification',
      TEXTES.cssD843_2,
      'Ajouter la bonification de chaque travailleur',
      `Entre 59 et 138 SMIC horaires par mois : ${euros(centimes(prime.bonification))}.`,
      centimes(prime.bonification * 12),
      prime.bonification > 0,
    )
    if (c.soutien.compte > 0) {
      etape(
        'prime',
        'prime-soutien-compte',
        TEXTES.cssR844_4Soutien,
        'Compter une part du soutien familial',
        `${euros(centimes(c.soutien.compteEuros * 100))} par mois comptent comme une ressource : 22,5 % ou 30 % de la base par enfant.`,
        centimes(c.soutien.compteEuros * 1200),
        true,
      )
    }
    etape(
      'prime',
      'prime-montant',
      TEXTES.cssL842_3,
      'Retirer les ressources du foyer',
      travaille
        ? `Forfait et bonus, moins ${euros(centimes(prime.ressources))} de ressources : ${euros(centimes(prime.calcule))} par mois.`
        : 'Aucun revenu professionnel : pas de prime.',
      centimes(prime.calcule * 12),
      prime.calcule > 0,
    )
    const sousMinimum = prime.calcule > 0 && prime.verse === 0
    etape(
      'prime',
      'prime-minimum',
      TEXTES.cssD846_2,
      'Ne pas verser une prime trop faible',
      sousMinimum
        ? `${euros(centimes(prime.calcule))} par mois est inférieur à 15 € : rien n’est versé.`
        : `${euros(centimes(prime.verse))} versés par mois.`,
      centimes(c.annuel.prime),
      sousMinimum,
      { resultat: true },
    )
  }
  return trace
}
