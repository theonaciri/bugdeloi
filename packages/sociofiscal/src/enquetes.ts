import { calculerSituation, comparerTransition, type SituationFoyer } from './engine.ts'
import { DROIT_EN_VIGUEUR } from './parametres.ts'
import { type CodeJuridique, type Passage, passage, TEXTES } from './textes.ts'

/**
 * Six dossiers rédigés. Les chiffres des trois premiers sont calculés par le moteur au chargement. Ceux des
 * mesures passées (OpenFisca, code M) sont datés et renvoient au relevé qui les a produits.
 */

/** `compile` : calculé par un programme Catala testé. `confronte` : comparé à une source extérieure au moteur. */
export type StatutEnquete = 'compile' | 'confronte' | 'eprouve'
export type CategorieEnquete = 'falaise' | 'taux_marginal' | 'ecart_simulateurs' | 'texte'

export interface PassageDeLoi extends Passage<CodeJuridique> {
  /** Mots de l'extrait à mettre en évidence. */
  surligne: string
}

export interface FoyerTemoin {
  libelle: string
  situation: SituationFoyer
  /** Hausse de revenu à rejouer avec `comparerTransition`. */
  deltaEuros: number
}

export interface Enquete {
  slug: string
  categorie: CategorieEnquete
  chiffreChoc: { valeur: string; legende: string }
  titre: string
  chapeau: string
  /** Badge du calcul. Absent d'un constat textuel, qui ne repose sur aucun programme Catala (AGENTS.md §4). */
  statut?: StatutEnquete
  /** Ce que le badge, ou son absence, recouvre pour cette enquête précise. */
  statutDetail: string
  histoire: string[]
  ceQueDitLaLoi: PassageDeLoi[]
  ceQueCelaChange: string[]
  limites: string[]
  foyerTemoin?: FoyerTemoin
  commandeRejeu: string
  sources: { nom: string; url?: string; chemin?: string }[]
}

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const euros = (n: number) => `${nombre.format(n)} €`
const entiers = (n: number) => euros(Math.round(n))
const souligner = (p: Passage, surligne: string): PassageDeLoi => ({ ...p, surligne })
const legifrance = (p: Passage) => ({ nom: `${p.code}, ${p.article}`, url: p.legifranceUrl })
const rejouer = (slug: string) => `bun packages/sociofiscal/src/rejouer.ts ${slug}`

const seul = {
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
} as const

// 1. Sortie du RSA.
const temoinRsa: FoyerTemoin = {
  libelle: 'Couple avec deux enfants, un seul salaire, loyer de 750 € par mois en zone 2',
  situation: {
    situationFamiliale: 'ImpositionCommune',
    enfantsAChargeExclusiveOuPrincipale: 2,
    appreciationVitSeul: false,
    domicileFiscal: 'Métropole',
    revenuNetImposableEuros: 12_191,
    logement: { zone: 2, loyerMensuelEuros: 750 },
    activite: {},
  },
  deltaEuros: 1,
}
const rsa = comparerTransition(temoinRsa.situation, temoinRsa.deltaEuros)
const perteRsa = entiers(-rsa.ecarts.revenuDisponible)
// Premier revenu à partir duquel le foyer retrouve ce qu'il avait avant de sortir du RSA.
let revenuRetrouve = temoinRsa.situation.revenuNetImposableEuros + 1
while (
  calculerSituation({ ...temoinRsa.situation, revenuNetImposableEuros: revenuRetrouve }).revenuDisponible <
  rsa.avant.revenuDisponible
) {
  revenuRetrouve++
}

// 2. Pic de la décote : revenus entiers où la pente de l'impôt dépasse celle des deux tranches voisines.
const deuxiemeSeuil = DROIT_EN_VIGUEUR.bareme[1]?.seuil ?? 0
const temoinDecote: FoyerTemoin = {
  libelle: 'Personne seule, sans enfant',
  situation: { ...seul, revenuNetImposableEuros: deuxiemeSeuil },
  deltaEuros: 0,
}
const pente = (revenu: number) =>
  calculerSituation({ ...seul, revenuNetImposableEuros: revenu }).tauxMarginalPct
const tauxPic = pente(deuxiemeSeuil)
const tauxAvantPic = pente(deuxiemeSeuil - 1)
while (pente(deuxiemeSeuil + temoinDecote.deltaEuros + 1) === tauxPic) temoinDecote.deltaEuros++
const finPic = deuxiemeSeuil + temoinDecote.deltaEuros
const tauxApresPic = pente(finPic + 1)
const decote = comparerTransition(temoinDecote.situation, temoinDecote.deltaEuros)

// 3. Seuil de recouvrement.
const temoinSeuil: FoyerTemoin = {
  libelle: 'Personne seule, sans enfant et sans aide',
  situation: { ...seul, revenuNetImposableEuros: 17_595 },
  deltaEuros: 1,
}
const seuil = comparerTransition(temoinSeuil.situation, temoinSeuil.deltaEuros)
const impotSoudain = entiers(seuil.ecarts.impot)

// 4. Outre-mer : foyer relevé dans `resultats.json`, 0 € pour BugDeLoi et 62 € pour OpenFisca.
const temoinOutreMer: FoyerTemoin = {
  libelle: 'Personne seule domiciliée en Guadeloupe, en Martinique ou à La Réunion',
  situation: { ...seul, domicileFiscal: 'GuadeloupeMartiniqueRéunion', revenuNetImposableEuros: 20_168 },
  deltaEuros: 1,
}
const outreMer = calculerSituation(temoinOutreMer.situation)

const RELEVE = { nom: 'Relevé des écarts fiscaux', chemin: 'replications/ecarts-fiscaux/README.md' }

export const ENQUETES: Enquete[] = [
  {
    slug: 'falaise-rsa-apl',
    categorie: 'falaise',
    chiffreChoc: {
      valeur: `−${perteRsa}`,
      legende: 'de revenu disponible annuel, entre deux revenus stables',
    },
    titre: `Sortie du RSA : une baisse de ${perteRsa} sur le revenu disponible`,
    chapeau: `Dans ce modèle, les revenus d’activité comptent de nouveau pour l’aide au logement après la sortie du RSA. Entre deux revenus stables de ${entiers(temoinRsa.situation.revenuNetImposableEuros)} et ${entiers(temoinRsa.situation.revenuNetImposableEuros + 1)} par an, l’écart de revenu disponible annuel atteint ${perteRsa}. Ce n’est pas la perte des douze premiers mois suivant une hausse.`,
    statut: 'compile',
    statutDetail:
      'Les deux montants sont calculés par des programmes Catala testés et par le moteur de cette page. Ils n’ont pas été comparés à un calcul de la CAF.',
    histoire: [
      `Avec ${entiers(temoinRsa.situation.revenuNetImposableEuros)} de revenus par an, la famille touche encore un peu de RSA : ${euros(rsa.avant.rsa)} sur l’année. Ce petit reste compte beaucoup, car il ouvre une règle plus favorable pour l’aide au logement.`,
      `Tant que le RSA est versé, l’aide au logement ignore les salaires. Elle atteint ${entiers(rsa.avant.aideLogement)} par an.`,
      `À ${entiers(temoinRsa.situation.revenuNetImposableEuros + 1)}, le RSA cesse d’être versé. Les salaires comptent de nouveau, et l’aide au logement tombe à ${entiers(rsa.apres.aideLogement)}. Au total, le revenu disponible recule de ${euros(-rsa.ecarts.revenuDisponible)}.`,
    ],
    ceQueDitLaLoi: [
      souligner(TEXTES.casfL262_2, 'porte les ressources du foyer au niveau du montant forfaitaire'),
      souligner(TEXTES.cchR822_17, "il n'est tenu compte ni des revenus d'activité professionnelle"),
      souligner(TEXTES.casfR262_39, "l'allocation n'est pas versée"),
    ],
    ceQueCelaChange: [
      `Pour retrouver son revenu disponible, le foyer doit gagner au moins ${entiers(revenuRetrouve - temoinRsa.situation.revenuNetImposableEuros)} de plus par an.`,
      'La baisse vient de deux règles qui se rencontrent. Chacune, lue seule, est cohérente.',
    ],
    limites: [
      'Le modèle compare deux revenus stables, pas le calendrier d’un même foyer. Dans un rejeu mensuel OpenFisca à passé commun, après une hausse en juillet, le RSA disparaît en octobre et l’écart d’aide au logement apparaît en novembre : 82 € de moins ce mois-là que sans hausse. Ce rejeu ne simule pas les dates de déclaration ni les versements de la CAF.',
      'Le même montant sert de revenu perçu et de ressources pour chaque aide.',
      'Le calcul vaut pour ce loyer, cette zone et cette famille. Le montant change avec eux.',
      'La maquette EDIFIS de la DREES montre également une baisse à la sortie du RSA, mais sans rupture du logement dans le cas étudié. Les assiettes et mécanismes diffèrent : elle ne valide pas ce montant.',
    ],
    foyerTemoin: temoinRsa,
    commandeRejeu: rejouer('falaise-rsa-apl'),
    sources: [
      legifrance(TEXTES.casfL262_2),
      legifrance(TEXTES.cchR822_17),
      legifrance(TEXTES.casfR262_39),
      { nom: 'Programme Catala', chemin: 'packages/sociofiscal/catala/revenu_disponible.catala_fr' },
      { nom: 'Comparaison exploratoire avec EDIFIS (DREES)', chemin: 'replications/edifis-rsa/README.md' },
      {
        nom: 'OpenFisca-France 177.1.9 : deux revenus stables et suivi mensuel (rapport épinglé)',
        url: 'https://github.com/theonaciri/bugdeloi/blob/2799072dca3033189627c8a2eaf6c609beb4e8b9/replications/sociofiscal-openfisca/RAPPORT.md#la-falaise-affichée',
      },
    ],
  },
  {
    slug: 'pic-decote-43-pourcent',
    categorie: 'taux_marginal',
    chiffreChoc: {
      valeur: `${nombre.format(tauxPic)} %`,
      legende: `sur ${temoinDecote.deltaEuros} euros de revenu`,
    },
    titre: `Un taux marginal de ${nombre.format(tauxPic)} % à l’entrée de la tranche à 30 %`,
    chapeau: `Le barème affiche 11 %, 30 %, 41 % et 45 %. Pourtant, entre ${entiers(deuxiemeSeuil)} et ${entiers(finPic)}, une personne seule est taxée à un taux qui n’y figure pas.`,
    statut: 'compile',
    statutDetail:
      'L’impôt est calculé par un programme Catala testé. Le taux affiché est une pente déduite du texte : elle n’a pas été comparée à une référence extérieure. La comparaison de décembre 2026 avec le code de la DGFiP portait sur l’impôt dû, pas sur cette pente.',
    histoire: [
      'La décote réduit les petits impôts. Elle diminue à mesure que la cotisation augmente, à raison de 45,25 % de chaque hausse d’impôt.',
      `À ${entiers(deuxiemeSeuil)}, le taux du barème passe de 11 % à 30 %. Mais la décote n’est pas encore éteinte. Les deux effets se cumulent : 30 % × 1,4525, soit ${nombre.format(tauxPic)} %.`,
      `Avant, la pente était de ${nombre.format(tauxAvantPic)} %. Après ${entiers(finPic + 1)}, elle redescend à ${nombre.format(tauxApresPic)} %.`,
    ],
    ceQueDitLaLoi: [
      souligner(
        passage(
          'CGI',
          'Art. 197, I, 1',
          '000053542636',
          '30 % pour la fraction supérieure à 29 579 € et inférieure ou égale à 84 577 €',
        ),
        '30 %',
      ),
      souligner(TEXTES.cgi197Decote, '45,25 % de son montant'),
    ],
    ceQueCelaChange: [
      `L’effet en euros est faible : ${entiers(decote.ecarts.impot)} d’impôt pour ${temoinDecote.deltaEuros} € de revenu.`,
      'Le barème par tranches ne suffit donc pas à lire le taux réellement appliqué sur cette plage de revenus.',
    ],
    limites: [
      'Le taux est la pente du calcul avant arrondi. L’impôt réel avance par euros entiers, donc par petites marches.',
      'Le calcul vaut pour une personne seule, sans enfant, sans réduction ni crédit d’impôt.',
    ],
    foyerTemoin: temoinDecote,
    commandeRejeu: rejouer('pic-decote-43-pourcent'),
    sources: [
      legifrance(TEXTES.cgi197Decote),
      { nom: 'Comparaison avec le code de la DGFiP', chemin: 'replications/c0.10-dgfip/DIFFERENTIAL-10K.md' },
      { nom: 'Programme Catala', chemin: 'packages/sociofiscal/catala/impot_revenu_2026.catala_fr' },
    ],
  },
  {
    slug: 'seuil-recouvrement-61-euros',
    categorie: 'falaise',
    chiffreChoc: { valeur: impotSoudain, legende: 'd’impôt exigibles au franchissement du seuil de 61 €' },
    titre: `Seuil de recouvrement : ${impotSoudain} d’impôt dès ${entiers(temoinSeuil.situation.revenuNetImposableEuros + 1)}`,
    chapeau: `À ${entiers(temoinSeuil.situation.revenuNetImposableEuros)} de revenu imposable, une personne seule ne paie rien. À ${entiers(temoinSeuil.situation.revenuNetImposableEuros + 1)}, elle doit ${impotSoudain}.`,
    statut: 'confronte',
    statutDetail:
      'Le calcul Catala de l’impôt a été comparé au code de la DGFiP sur 12 000 foyers en décembre 2026, sans écart au-delà de l’arrondi.',
    histoire: [
      `L’impôt existe déjà avant ce point : à ${entiers(temoinSeuil.situation.revenuNetImposableEuros)}, il est de ${entiers(seuil.avant.impotBrutAvant1657)}. Mais l’État ne réclame pas un impôt inférieur à 61 €.`,
      `À ${entiers(temoinSeuil.situation.revenuNetImposableEuros + 1)}, l’impôt calculé atteint ${impotSoudain}. Le seuil légal est franchi, et la somme est due en entier.`,
      `Ce n’est pas 61 € mais ${impotSoudain}, car deux arrondis à l’euro jouent en même temps : la cotisation brute monte et la décote recule.`,
    ],
    ceQueDitLaLoi: [
      souligner(TEXTES.cgi1657Seuil, 'inférieur à 61 €'),
      souligner(TEXTES.cgi1657Arrondi, 'sont arrondies'),
    ],
    ceQueCelaChange: [
      `Entre ${entiers(temoinSeuil.situation.revenuNetImposableEuros)} et ${entiers(temoinSeuil.situation.revenuNetImposableEuros + 1)}, le revenu disponible recule de ${entiers(-seuil.ecarts.revenuDisponible)}.`,
      'La règle évite de recouvrer de très petites sommes. Son effet est une marche, à un revenu qui dépend du nombre de parts.',
    ],
    limites: [
      'Le foyer n’a ni réduction ni crédit d’impôt. Le seuil se lit avant les crédits d’impôt.',
      'Les aides éventuelles ne sont pas comptées dans cet exemple.',
    ],
    foyerTemoin: temoinSeuil,
    commandeRejeu: rejouer('seuil-recouvrement-61-euros'),
    sources: [
      legifrance(TEXTES.cgi1657Seuil),
      { nom: 'Comparaison avec le code de la DGFiP', chemin: 'replications/c0.10-dgfip/DIFFERENTIAL-10K.md' },
    ],
  },
  {
    slug: 'ecart-outre-mer-openfisca',
    categorie: 'ecart_simulateurs',
    chiffreChoc: { valeur: '62 €', legende: 'd’écart entre deux calculs publics du même impôt' },
    titre: '62 € d’écart outre-mer entre Catala et OpenFisca',
    chapeau:
      'Pour une même personne domiciliée en Guadeloupe, en Martinique ou à La Réunion, OpenFisca annonce 62 € d’impôt et notre programme Catala zéro. La différence tient à un arrondi.',
    statut: 'confronte',
    statutDetail:
      'Écart mesuré le 27 décembre 2026 entre notre programme Catala et OpenFisca-France 177.1.4, puis expliqué en changeant un seul arrondi. Le code de la DGFiP n’a pas été relancé pour ce relevé.',
    histoire: [
      'Outre-mer, l’impôt est réduit de 30 % ou de 40 %. La loi demande d’arrondir à l’euro les cotisations et les réductions.',
      `Pour un revenu de ${entiers(temoinOutreMer.situation.revenuNetImposableEuros)}, notre calcul arrondit la réduction et trouve ${entiers(outreMer.impotBrutAvant1657)} d’impôt. C’est moins que 61 €, donc rien n’est dû. OpenFisca n’arrondit pas à cette étape et obtient 62 €, qui sont dus.`,
      'Un écart d’un ou deux euros devient ainsi un écart de 62 €, parce que le seuil de 61 € est tout proche.',
      'Lors d’une comparaison antérieure, nommée C0.10, le code M de la DGFiP concordait avec Catala. Le relevé rejoué ici n’oppose que Catala et OpenFisca.',
    ],
    ceQueDitLaLoi: [
      souligner(TEXTES.cgi197OutreMer, 'réduit de 30 %, dans la limite de 2 450 €'),
      souligner(
        passage(
          'CGI',
          'Art. 1657, 1',
          '000051219510',
          'Il en est de même du montant des majorations, réductions et dégrèvements.',
        ),
        'réductions',
      ),
    ],
    ceQueCelaChange: [
      'Sur les 1 794 foyers comparés, cette différence d’arrondi change 41 montants, chez 23 foyers.',
      'En arrondissant la réduction dans OpenFisca, ces 41 écarts disparaissent.',
    ],
    limites: [
      'Un écart ne dit pas, à lui seul, lequel des deux calculs est faux. L’ordre des arrondis reste une lecture du texte.',
      'Hors du voisinage du seuil, les écarts relevés ne dépassent pas 2 €.',
      'La mesure est datée : une version plus récente d’OpenFisca peut avoir changé.',
    ],
    foyerTemoin: temoinOutreMer,
    commandeRejeu: 'ECARTS_FISCAUX_REJEU=1 bun test replications/ecarts-fiscaux',
    sources: [
      legifrance(TEXTES.cgi197OutreMer),
      legifrance(TEXTES.cgi1657Arrondi),
      { nom: 'Comparaison antérieure avec le code M (C0.10)', chemin: 'replications/c0.10-dgfip/REPORT.md' },
      RELEVE,
      { nom: 'Mesures enregistrées', chemin: 'replications/ecarts-fiscaux/resultats.json' },
    ],
  },
  {
    slug: 'frais-reels-code-m-dgfip',
    categorie: 'ecart_simulateurs',
    chiffreChoc: {
      valeur: '383',
      legende: 'foyers sur 10 240 où les deux calculs choisissent des frais différents',
    },
    titre:
      'Frais réels : l’algorithme des impôts semble choisir l’option la plus favorable, même sans demande',
    chapeau:
      'Un salarié déclare ses frais réels, mais ils sont plus faibles que la déduction automatique de 10 %. Le programme des impôts paraît alors retenir les 10 %.',
    statut: 'confronte',
    statutDetail:
      'Comparaison menée le 23 décembre 2026 sur 10 240 déclarations. L’explication reste une hypothèse : elle reproduit les résultats, mais n’a pas été lue dans le code des impôts.',
    histoire: [
      'La loi prévoit deux façons de déduire les frais professionnels : 10 % du salaire, calculés automatiquement, ou les frais réels, que le salarié doit justifier.',
      'Prenons un salaire de 10 000 € et 999 € de frais déclarés. Notre calcul déduit les 999 € et garde 9 001 €. Le programme des impôts affiche 9 000 € : il semble avoir retenu les 1 000 € de la déduction automatique.',
      'Le même comportement suffit à expliquer 383 foyers de la comparaison, et 22 autres où un second effet s’ajoute.',
    ],
    ceQueDitLaLoi: [
      souligner(
        passage(
          'CGI',
          'Art. 83, 3°',
          '000054373766',
          'La déduction à effectuer du chef des frais professionnels est calculée forfaitairement en fonction du revenu brut',
        ),
        'calculée forfaitairement',
      ),
      souligner(
        passage(
          'CGI',
          'Art. 83, 3°',
          '000054373766',
          'Les bénéficiaires de traitements et salaires sont également admis à justifier du montant de leurs frais réels',
        ),
        'également admis à justifier',
      ),
    ],
    ceQueCelaChange: [
      'Pour ces foyers, le programme donne un revenu imposable plus faible que l’application stricte des frais déclarés.',
      'Le passage cité ouvre un choix au salarié. Il ne dit pas ce qui se passe quand ce choix lui est défavorable.',
    ],
    limites: [
      'La question reste ouverte : la lecture de l’article 83 doit encore être instruite.',
      'Un résultat nul du programme des impôts peut aussi être un résultat absent. Une estimation retient 186 foyers sûrs parmi les 383.',
      'La comparaison date d’avant une correction de notre propre programme et n’a pas été relancée depuis.',
    ],
    commandeRejeu: 'bun test replications/ir-assiette',
    sources: [
      { nom: 'CGI, Art. 83', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000054373766' },
      { nom: 'Comparaison de l’assiette', chemin: 'replications/ir-assiette/README.md' },
      RELEVE,
    ],
  },
  {
    slug: 'numeros-detournes-legi',
    categorie: 'texte',
    chiffreChoc: { valeur: '3', legende: 'renvois qui mènent à un article sans rapport' },
    titre: 'Renvois obsolètes : trois articles qui mènent vers un autre sujet',
    chapeau:
      'Un article est supprimé, puis son numéro sert à un texte tout autre. Les règles qui le citaient, elles, n’ont pas bougé. Elles envoient maintenant au mauvais endroit.',
    statutDetail:
      'Ce dossier compare des textes et n’exécute aucun calcul : il ne porte pas de badge. Chaque passage est comparé mot à mot à la base officielle LEGI. L’explication est écrite par nous et n’est contrôlée par aucun programme.',
    histoire: [
      'Une agence de mannequins doit calculer sa garantie financière sur des « déclarations annuelles » prévues à l’article R. 243-14 du code de la sécurité sociale. Cet article a été abrogé en 2016. Depuis 2020, son numéro porte une règle sur les pénalités.',
      'Un autre texte fixe à six mois un délai prévu par l’article L. 162-1-7-1. Il visait le classement des actes de biologie. L’article parle désormais de la prise en charge de soins coûteux.',
      'Un troisième fixe à douze mois le délai de l’article L. 161-24. Celui-ci aidait les créateurs d’entreprise. Il demande aujourd’hui aux retraités vivant à l’étranger de justifier chaque année de leur existence.',
    ],
    ceQueDitLaLoi: [
      souligner(
        passage(
          'CT',
          'Art. R. 7123-21',
          '000018521588',
          "6 % de la masse salariale résultant des déclarations annuelles réalisées au titre de l'article R. 243-14 du code de la sécurité sociale",
        ),
        "l'article R. 243-14",
      ),
      souligner(
        passage(
          'CSS',
          'Art. R. 243-14',
          '000039222407',
          'Les pénalités mentionnées aux articles R. 243-12 et R. 243-13 sont exclusives du prononcé de toute sanction à raison des mêmes faits',
        ),
        'Les pénalités',
      ),
      souligner(
        passage(
          'CSS',
          'Art. D. 162-29',
          '000030261705',
          "Le délai prévu au deuxième alinéa de l'article L. 162-1-7-1 est fixé à six mois.",
        ),
        "l'article L. 162-1-7-1",
      ),
      souligner(
        passage(
          'CSS',
          'Art. L. 162-1-7-1',
          '000051287773',
          "peut être subordonnée, lorsqu'elle est particulièrement coûteuse pour l'assurance maladie ou en cas de risque de mésusage, à la présentation par le patient d'un document",
        ),
        'particulièrement coûteuse',
      ),
      souligner(
        passage(
          'CSS',
          'Art. D. 161-3',
          '000006735692',
          "Le délai prévu à l'article L. 161-24 est fixé à douze mois.",
        ),
        "l'article L. 161-24",
      ),
      souligner(
        passage(
          'CSS',
          'Art. L. 161-24',
          '000054477759',
          "justifie chaque année de son existence à l'organisme ou au service de l'Etat assurant le service de cette pension",
        ),
        'justifie chaque année de son existence',
      ),
    ],
    ceQueCelaChange: [
      'Une personne qui suit le renvoi arrive sur un texte qui ne parle pas de son sujet.',
      'Aucun lien n’est rompu : l’article cité existe bien. C’est ce qui rend l’erreur difficile à voir.',
    ],
    limites: [
      'Un renvoi périmé ne rend pas la règle inapplicable. Pour les mannequins, les salaires restent déclarés, autrement, et la garantie a aussi un minimum en euros.',
      'Le renvoi seul ne permet pas de savoir si les délais de six et douze mois servent encore.',
      'Ces trois cas sont choisis. Ils ne mesurent pas la fréquence du problème.',
    ],
    commandeRejeu: 'bun test packages/sociofiscal -t "mot pour mot"',
    sources: [
      {
        nom: 'Code du travail, R. 7123-21',
        url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000018521588',
      },
      {
        nom: 'Décret 2016-1567, qui a abrogé l’ancien R. 243-14',
        url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033451485',
      },
      { nom: 'Cas relevés par BugDeLoi', chemin: 'apps/web/src/lib/server/selection.ts' },
    ],
  },
]

export const trouverEnquete = (slug: string) => ENQUETES.find((e) => e.slug === slug)
