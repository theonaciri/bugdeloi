/**
 * Constats choisis et expliqués. L'explication est écrite, et rien ne la contrôle. Ce qui est contrôlé à chaque lecture, ce sont les textes sur lesquels
 * elle s'appuie : `selection.lock.json` garde l'empreinte de chaque version de LEGI lue ou citée par un certificat, et celle de chaque preuve. Si l'une
 * d'elles change, si un texte actuel n'est plus en vigueur ou si un constat est retiré, le cas disparaît jusqu'à une nouvelle lecture.
 * `bun scripts/selection-lock.ts` réécrit ce fichier, après relecture des cas seulement.
 */
import { createHash } from 'node:crypto'
import { PUBLIC_FINDING_STATUSES } from '@bugdeloi/core/findings'
import { finding, legalArticle } from '@bugdeloi/db'
import { articleInForce } from '@bugdeloi/db/predicates'
import { and, inArray, sql } from 'drizzle-orm'
import { db } from './db.ts'
import verrou from './selection.lock.json'

interface Passage {
  num: string
  code: string
  legiarti: string
  /** Mots exacts de LEGI. */
  texte: string
}
export interface Cas {
  /** Constats du registre. Vide : cas relevé à la main, suivi dans une issue. */
  constats: string[]
  issue?: number
  titre: string
  situation: string
  /** Ce que fait la règle, sans jugement. */
  explication: string
  citant: Passage
  /** Texte auquel renvoie le passage, tel qu'il est aujourd'hui. */
  vise?: Passage
  /** Autres versions lues pour écrire l'explication : second texte citant, ancienne version, cible d'un second constat. */
  pieces: string[]
  /** Ce que le constat ne permet pas de dire. */
  reserve: string
  /** Textes hors des codes chargés sur lesquels la réserve s'appuie. Leur contenu n'est pas contrôlé. */
  sources?: { nom: string; url: string }[]
}
export interface Groupe {
  id: string
  titre: string
  chapeau: string
  cas: Cas[]
}

const p = (code: string, num: string, id: string, texte: string): Passage => ({
  code,
  num,
  legiarti: `LEGIARTI${id}`,
  texte,
})
const PENALITES = p(
  'CSS',
  'R243-14',
  '000039222407',
  'Les pénalités mentionnées aux articles R. 243-12 et R. 243-13 sont exclusives du prononcé de toute sanction à raison des mêmes faits',
)

export const SELECTION: Groupe[] = [
  {
    id: 'numeros',
    titre: 'Le numéro cité désigne un autre sujet',
    chapeau:
      'Un article a été abrogé, puis son numéro a servi à un texte différent. Les renvois plus anciens mènent désormais à ce nouveau texte.',
    cas: [
      {
        constats: ['F-2026-4850'],
        pieces: ['LEGIARTI000006748457'],
        situation: 'Une agence de mannequins calcule sa garantie financière.',
        titre: 'La garantie des agences de mannequins mène à une règle sur les pénalités',
        explication:
          'La garantie financière se calcule sur une déclaration annuelle de salaires. L’article qui la prévoyait a été abrogé en 2016. Depuis 2020, son numéro porte une règle sur le cumul des pénalités.',
        reserve:
          'Le décret qui a abrogé cet article a généralisé la déclaration sociale nominative, faite chaque mois. Les salaires restent donc déclarés, autrement. La garantie a aussi un minimum en euros.',
        sources: [
          { nom: 'Décret 2016-1567', url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033451485' },
        ],
        citant: p(
          'CT',
          'R7123-21',
          '000018521588',
          "6 % de la masse salariale résultant des déclarations annuelles réalisées au titre de l'article R. 243-14 du code de la sécurité sociale",
        ),
        vise: PENALITES,
      },
      {
        constats: ['F-2026-4853'],
        pieces: ['LEGIARTI000006748457'],
        situation: 'Un employeur veut savoir quand il peut jeter un avis de réception.',
        titre: 'Un document à conserver jusqu’à une déclaration introuvable à cette adresse',
        explication:
          'L’employeur garde un avis de réception jusqu’à une déclaration annuelle de salaires. L’article qui la prévoyait a été abrogé en 2016, et son numéro porte depuis 2020 une règle sur les pénalités.',
        reserve:
          'La déclaration sociale nominative a remplacé la déclaration annuelle. Pour les salariés agricoles, le texte cite un autre article, dans le code rural.',
        sources: [
          { nom: 'Décret 2016-1567', url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033451485' },
        ],
        citant: p(
          'CT',
          'R1221-8',
          '000024214311',
          "L'employeur conserve l'avis de réception jusqu'à l'accomplissement de la déclaration prévue par l'article R. 243-14 du code de la sécurité sociale",
        ),
        vise: PENALITES,
      },
      {
        constats: ['F-2026-4839'],
        pieces: ['LEGIARTI000006741257'],
        situation: 'Un créateur d’entreprise cherche à quoi correspond le délai annoncé.',
        reserve: 'Le renvoi seul ne permet pas de savoir si ce délai concerne encore le créateur.',
        titre: 'Un délai de douze mois sans délai à fixer',
        explication:
          'En 1994, l’article cité aidait des demandeurs d’emploi qui créaient leur entreprise. Il traite aujourd’hui de la preuve d’existence des retraités qui vivent à l’étranger, et ne renvoie à aucun délai.',
        citant: p(
          'CSS',
          'D161-3',
          '000006735692',
          "Le délai prévu à l'article L. 161-24 est fixé à douze mois.",
        ),
        vise: p(
          'CSS',
          'L161-24',
          '000054477759',
          "justifie chaque année de son existence à l'organisme ou au service de l'Etat assurant le service de cette pension",
        ),
      },
      {
        constats: ['F-2026-4855'],
        pieces: ['LEGIARTI000029962635'],
        situation: 'Un professionnel cherche le délai de négociation pour classer un acte de biologie.',
        reserve: 'Ce renvoi ne suffit pas pour appliquer ce délai à une demande de prise en charge.',
        titre: 'Le délai d’une négociation sur la biologie rattaché aux soins coûteux',
        explication:
          'Le délai de six mois concernait le classement des actes de biologie médicale. Depuis le 1er janvier 2026, le même numéro porte sur la prise en charge de soins coûteux.',
        citant: p(
          'CSS',
          'D162-29',
          '000030261705',
          "Le délai prévu au deuxième alinéa de l'article L. 162-1-7-1 est fixé à six mois.",
        ),
        vise: p(
          'CSS',
          'L162-1-7-1',
          '000051287773',
          "peut être subordonnée, lorsqu'elle est particulièrement coûteuse pour l'assurance maladie ou en cas de risque de mésusage, à la présentation par le patient d'un document",
        ),
      },
      {
        constats: ['F-2026-4846'],
        pieces: ['LEGIARTI000006743649'],
        situation:
          'Une personne qui touche le minimum vieillesse cherche le plafond de son régime de retraite.',
        reserve: 'La comparaison ne donne ni le plafond ni les ressources à retenir pour cette personne.',
        titre: 'Une liste de régimes de retraite a laissé place à une cotisation',
        explication:
          'Le minimum vieillesse ne compte pas dans les plafonds de certains régimes de retraite. L’article qui nommait ces régimes parle maintenant de cotisations supplémentaires des indépendants.',
        citant: p(
          'CSS',
          'R815-21',
          '000006753672',
          "l'application des plafonds de ressources institués pour les différents régimes mentionnés à l'article L. 621-2",
        ),
        vise: p(
          'CSS',
          'L621-2',
          '000048683523',
          "sont redevables de cotisations supplémentaires calculées sur l'assiette de cotisations prévue à l'article L. 131-6",
        ),
      },
      {
        constats: ['F-2026-4848'],
        pieces: ['LEGIARTI000006825623'],
        situation: 'Un organisme de logement social relit les conditions d’une ancienne avance.',
        titre: 'Des prêts anciens rattachés aux sociétés de vente de logements sociaux',
        explication:
          'Le texte de 1978 encadre les avances des sociétés de crédit immobilier. L’article cité définit depuis 2018 les sociétés de vente d’habitations à loyer modéré.',
        reserve:
          'Une ordonnance de 2006 a organisé la transformation des sociétés de crédit immobilier. Le texte peut encore régir des contrats conclus avant.',
        sources: [
          {
            nom: 'Ordonnance 2006-1048, article 2',
            url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006826635',
          },
        ],
        citant: p(
          'CCH',
          'R431-22',
          '000006899476',
          "Pour toute avance consentie par une société de crédit immobilier à une société d'habitations à loyer modéré, par application de l'article L. 422-4, c",
        ),
        vise: p(
          'CCH',
          'L422-4',
          '000037668941',
          "Une société de vente d'habitations à loyer modéré est une société anonyme ou une société anonyme coopérative agréée",
        ),
      },
      {
        constats: ['F-2026-4847'],
        pieces: ['LEGIARTI000006825310'],
        situation: 'Un organisme de logement social cherche quel document envoyer au ministre.',
        reserve: 'Le renvoi ne permet pas de déterminer si une autre disposition impose cet envoi.',
        titre: 'Le ministre reçoit une communication que l’article cité ne prévoit pas',
        explication:
          'Le texte de 1978 désigne le ministre qui reçoit une communication. L’article cité organise depuis 2011 la coopération entre organismes de logement social.',
        citant: p(
          'CCH',
          'R423-79',
          '000006899435',
          "L'autorité compétente pour recevoir la communication prévue à l'alinéa premier de l'article L. 423-6 est le ministre chargé de la construction et de l'habitation.",
        ),
        vise: p(
          'CCH',
          'L423-6',
          '000033282931',
          "En vue de renforcer l'efficacité de leur action dans le cadre d'une bonne organisation, des organismes d'habitations à loyer modéré peuvent créer entre eux",
        ),
      },
      {
        constats: ['F-2026-4856', 'F-2026-4857'],
        pieces: ['LEGIARTI000034696286', 'LEGIARTI000031728733'],
        situation:
          'Une équipe qui accompagne des personnes en perte d’autonomie cherche comment se coordonner.',
        titre: 'Une méthode de coordination remplacée par une conférence nationale',
        explication:
          'Deux articles citent une méthode de travail entre professionnels de l’autonomie. Depuis 2024, le numéro cité crée une conférence nationale.',
        reserve:
          'Une ordonnance de 2021 a supprimé l’ancien article et remplacé cette méthode par des dispositifs d’appui à la coordination. Le changement était organisé ; ces deux renvois n’ont pas suivi.',
        sources: [
          { nom: 'Ordonnance 2021-1470', url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000044315410' },
        ],
        citant: p(
          'CASF',
          'R232-45',
          '000034696255',
          "Les professionnels intervenant dans le cadre de la méthode prévue à l'article L. 113-3",
        ),
        vise: p(
          'CASF',
          'L113-3',
          '000049391267',
          "Une conférence nationale de l'autonomie est organisée au moins tous les trois ans",
        ),
      },
    ],
  },
  {
    id: 'sujet',
    titre: 'Le renvoi semble viser un autre article',
    chapeau: 'Le numéro cité existe depuis le début, mais son sujet ne correspond pas à la phrase.',
    cas: [
      {
        constats: [],
        pieces: ['LEGIARTI000018260985', 'LEGIARTI000051011486', 'LEGIARTI000018518628'],
        issue: 1648,
        situation: 'Une famille prépare le contrat de travail de son assistant maternel.',
        titre: 'Deux chiffres peut-être inversés pour les assistants maternels',
        explication:
          'Le contrat de travail doit reprendre les mentions d’un article sur le contrat d’engagement éducatif. L’article D423-5, lui, liste les mentions du contrat d’assistant maternel. L’article D423-17 fait le même renvoi.',
        citant: p(
          'CASF',
          'D423-14',
          '000018260994',
          "Le contrat de travail de l'assistant maternel relevant de la présente sous-section comporte les mentions prévues à l'article D. 432-5",
        ),
        vise: p('CASF', 'D432-5', '000018261108', "Le contrat d'engagement éducatif précise"),
        reserve:
          'L’inversion est une hypothèse, relevée à la main. D423-14, D423-17 et D432-5 datent du même jour de 2008. Avant, l’article D773-7 du code du travail réunissait les mentions du contrat d’assistant maternel.',
      },
    ],
  },
  {
    id: 'points',
    titre: 'Le point cité n’existe plus ou a changé de place',
    chapeau: 'L’article cité existe toujours et traite du bon sujet, mais sa numérotation a changé.',
    cas: [
      {
        constats: ['F-2026-1494'],
        pieces: ['LEGIARTI000033458830'],
        situation: 'Une personne veut contester un refus de complémentaire santé solidaire.',
        titre: 'Le recours pour la complémentaire santé solidaire vise un 3° absent',
        explication:
          'En cas de refus, la personne peut saisir le juge « en application du 3° ». Depuis 2020, l’article n’a que deux points, et l’aide sociale est au 2°.',
        citant: p(
          'CSS',
          'L861-5',
          '000046806509',
          "peut faire l'objet d'un recours contentieux en application des articles L. 142-3 et L. 142-4 et du 3° de l'article L. 142-8",
        ),
        vise: p(
          'CSS',
          'L142-8',
          '000038314480',
          "1° Au contentieux de la sécurité sociale défini à l'article L. 142-1 ; 2° Au contentieux de l'admission à l'aide sociale défini à l'article L. 142-3.",
        ),
        reserve: 'Le droit au recours reste écrit dans le texte. Seule la référence est décalée.',
      },
      {
        constats: ['F-2026-3522', 'F-2026-3523'],
        pieces: ['LEGIARTI000018520652', 'LEGIARTI000018520666', 'LEGIARTI000030422298'],
        situation: 'Un salarié veut s’opposer à une action engagée pour lui par un syndicat.',
        reserve:
          'La comparaison concerne le numéro du point. Elle ne permet pas de dater le départ du délai dans un dossier individuel.',
        titre: 'Le silence du salarié vaut accord après un délai mal situé',
        explication:
          'Un syndicat peut agir pour un salarié qui ne s’y oppose pas sous quinze jours. Le délai est passé du 4° au 1° en 2015, et le 4° a disparu.',
        citant: p(
          'CT',
          'R8242-2',
          '000018520650',
          "Passé le délai de quinze jours prévu au 4° de l'article R. 8242-1, l'acceptation du salarié est considérée comme tacitement acquise.",
        ),
        vise: p(
          'CT',
          'R8242-1',
          '000031356460',
          "1° Le salarié peut faire connaître à l'organisation syndicale son opposition à l'action envisagée dans un délai de quinze jours",
        ),
      },
      {
        constats: ['F-2026-1500'],
        pieces: ['LEGIARTI000036391030'],
        situation: 'Une personne loue un meublé de tourisme et cherche si elle bénéficie de l’abattement.',
        reserve:
          'La présence des loueurs à un autre point ne suffit pas à établir le droit à cet abattement.',
        titre: 'L’abattement des meublés de tourisme renvoie à un 8° qui n’est pas dans la liste',
        explication:
          'La liste s’arrête au 7°. Un 8° sur les loueurs de meublés a existé du 1er janvier au 14 juin 2018. Ces loueurs sont aujourd’hui au 6°. Le texte qui cite le 8° date du 28 décembre 2023.',
        citant: p(
          'CSS',
          'L613-7',
          '000048683570',
          "pour les personnes mentionnées au 8° de l'article L. 611-1 du présent code lorsqu'elles exercent une activité de location de locaux d'habitation meublés de tourisme",
        ),
        vise: p(
          'CSS',
          'L611-1',
          '000042683852',
          "6° Les personnes, autres que celles mentionnées au 5° du présent article, exerçant une activité de location de locaux d'habitation meublés",
        ),
      },
      {
        constats: ['F-2026-1507'],
        pieces: ['LEGIARTI000038189950'],
        situation: 'Une personne à qui on réclame une pénalité cherche la procédure de recouvrement.',
        reserve: 'La disparition du paragraphe ne tranche pas la validité de la pénalité.',
        titre: 'Le recouvrement de pénalités s’appuie sur un IV retiré',
        vise: p(
          'CSS',
          'R133-9-1',
          '000038790609',
          "III.-Les dispositions des articles R. 133-3, R. 133-5 à R. 133-7 sont applicables à la contrainte instituée par l'article L. 133-4.",
        ),
        explication:
          'L’article cité s’arrête au III. Le IV concernait le régime social des indépendants et a disparu le 8 juillet 2019. Le texte qui l’applique date du 31 décembre 2023.',
        citant: p(
          'CSS',
          'R147-2',
          '000048831176',
          "Les dispositions du III et du IV de l'article R. 133-9-1 du présent code",
        ),
      },
      {
        constats: ['F-2026-1464', 'F-2026-1482'],
        pieces: ['LEGIARTI000044636876', 'LEGIARTI000044991381'],
        situation: 'Une personne chargée du budget du fonds cherche les contributions à prévoir.',
        titre: 'Le budget des aides au logement compte sur un 2° retiré de la liste',
        explication:
          'Le fonds d’aide au logement prévoit les contributions du 2°. Depuis le 16 février 2025, la liste passe du 1° au 5°.',
        citant: p(
          'CCH',
          'R813-5',
          '000038879043',
          "du montant prévisionnel des contributions prévues au 2° de l'article L. 813-1",
        ),
        vise: p(
          'CCH',
          'L813-1',
          '000051220090',
          "1° De la contribution de l'Etat ; 5° Des revenus des fonds placés ; 6° De toutes les autres recettes autorisées par les lois et règlements.",
        ),
        reserve:
          'Ces contributions peuvent exister ailleurs. Le constat dit seulement qu’elles ne sont plus à cet endroit.',
      },
      {
        constats: ['F-2026-4838'],
        pieces: ['LEGIARTI000031928829'],
        situation: 'Un professionnel de santé cherche où consulter les délais de paiement de sa caisse.',
        reserve: 'Le décalage ne dit rien du délai réel de paiement de la caisse.',
        titre: 'La publication des délais de paiement cite un alinéa déplacé',
        explication:
          'Le troisième alinéa cité prévoit maintenant une pénalité de retard. La publication des délais est au quatrième.',
        citant: p(
          'CSS',
          'D161-13-5',
          '000032973792',
          "En application du troisième alinéa de l'article L. 161-36-3, les délais de paiement de chaque organisme de sécurité sociale pour chaque profession sont publiés",
        ),
        vise: p(
          'CSS',
          'L161-36-3',
          '000054337006',
          "Les délais de paiement de chaque organisme d'assurance maladie font l'objet d'une publication périodique",
        ),
      },
    ],
  },
  {
    id: 'organisme',
    titre: 'L’organisme nommé n’existe plus',
    chapeau: 'Le texte nomme encore un établissement que la loi a dissous.',
    cas: [
      {
        constats: [],
        issue: 1470,
        pieces: ['LEGIARTI000018526334', 'LEGIARTI000006903654'],
        situation: 'Un employeur d’adultes-relais cherche quel organisme lui versera l’aide.',
        titre: 'Le code désigne encore une agence dissoute pour verser l’aide aux adultes-relais',
        explication:
          'L’État aide les employeurs d’adultes-relais, des médiateurs de quartier. Le code nomme toujours, pour le versement, une agence dissoute le 1er janvier 2016. Un second article prévoit encore sa présence à la signature des conventions.',
        citant: p(
          'CT',
          'D5134-157',
          '000021431100',
          "L'aide financière de l'Etat mentionnée à l'article L. 5134-108, forfaitaire, est versée par l'Agence nationale pour la cohésion sociale et l'égalité des chances. L'agence peut confier, dans le cadre d'une convention, la gestion de cette aide à l'Agence de services et de paiement.",
        ),
        reserve:
          'L’aide n’est pas bloquée. La loi a transféré à l’État les obligations de l’agence. Selon un rapport d’inspection de décembre 2024, une direction de l’État en confie la gestion à l’Agence de services et de paiement, qui verse l’aide. Ce rapport signale déjà la référence restée dans le code. Nous n’avons pas contrôlé l’organisation de 2026.',
        sources: [
          { nom: 'Second article, D5134-149', url: '/article/LEGIARTI000018526334' },
          {
            nom: 'Loi 2014-173, article 14',
            url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000030024249/2015-01-01',
          },
          {
            nom: 'Rapport d’inspection, page 20',
            url: 'https://igas.gouv.fr/sites/igas/files/2025-04/Rapport%20igas-iga-igedd-%20Les%20adultes%20relais%20%282024-048R%29.pdf#page=20',
          },
        ],
      },
    ],
  },
  {
    id: 'supprime',
    titre: 'La loi a supprimé l’article, la base l’affiche encore',
    chapeau: 'La base officielle donne l’article en vigueur, alors qu’une loi en a fixé la suppression.',
    cas: [
      {
        constats: [],
        issue: 1649,
        pieces: ['LEGIARTI000006648072'],
        situation: 'Un employeur reprend le dossier d’un salarié âgé dont le contrat a été rompu.',
        titre: 'Une cotisation sur les ruptures de contrat des salariés âgés, supprimée en 2008',
        explication:
          'L’employeur versait une cotisation pour certaines ruptures de contrat de salariés âgés, quand elles ouvraient droit au chômage. Une loi de 2006 a supprimé cet article à partir du 1er janvier 2008, et la Cour de cassation l’a rappelé en 2016. La base officielle le donne toujours en vigueur, sans date de fin.',
        citant: p(
          'CT',
          'L321-13',
          '000018124442',
          "entraîne l'obligation pour l'employeur de verser à l'institution mentionnée à l'article L.311-7 une cotisation dont le montant est fixé par décret",
        ),
        reserve:
          'C’est la date de la rupture qui compte : une rupture d’avant 2008 peut rester concernée, même payée plus tard. En 2007, une ordonnance a gardé cet article en abrogeant l’ancien code du travail, puis une loi de février 2008 a changé l’organisme qui reçoit la cotisation. Cela peut expliquer l’affichage. L’écart est entre la loi et la base, pas entre deux règles.',
        sources: [
          {
            nom: 'Loi 2006-1770, article 50',
            url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000000458333',
          },
          {
            nom: 'Cour de cassation, 29 septembre 2016',
            url: 'https://www.courdecassation.fr/decision/5fd91f5e15b9b2bc491c5123',
          },
          {
            nom: 'Ordonnance 2007-329, article 13',
            url: 'https://www.legifrance.gouv.fr/jorf/id/JORFARTI000001886423',
          },
          {
            nom: 'Loi 2008-126',
            url: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000018117826',
          },
        ],
      },
    ],
  },
  {
    id: 'dates',
    titre: 'La date limite est passée',
    chapeau: 'Ces articles sont en vigueur, mais une date limite écrite dans leur texte est passée.',
    cas: [
      {
        constats: ['F-2026-4310'],
        pieces: [],
        situation: 'Une personne retrouve des billets en francs et cherche à les échanger.',
        reserve:
          'Le constat porte sur la reprise sans frais prévue par cet article. Il ne concerne pas la valeur de collection des billets.',
        titre: 'Les billets en francs repris jusqu’en 2012',
        explication: 'La reprise sans frais des derniers billets en francs s’est arrêtée le 17 février 2012.',
        citant: p(
          'CMF',
          'R122-1',
          '000006678536',
          "seront reprises sans frais aux guichets de la Banque de France, de l'Institut d'émission des départements d'outre-mer et du Trésor public jusqu'au 17 février 2012 inclus",
        ),
      },
      {
        constats: ['F-2026-4320'],
        pieces: [],
        situation: 'Un consommateur cherche la règle sur la mention de l’origine du lait ou de la viande.',
        titre: 'La loi garde la date de 2018 pour l’essai sur l’origine du lait et des viandes',
        explication:
          'L’article prévoit un étiquetage de l’origine, à titre expérimental, jusqu’au 31 décembre 2018. Cette date y figure toujours.',
        citant: p('CCONS', 'L412-5', '000033612911', "et jusqu'au 31 décembre 2018"),
        reserve:
          'L’essai n’a pas pris fin en 2018 : deux décrets l’ont prolongé, le dernier jusqu’au 31 décembre 2021. Le 10 mars 2021, le Conseil d’État a annulé la partie sur le lait. Cette page ne dit pas quelles règles d’étiquetage valent aujourd’hui.',
        sources: [
          {
            nom: 'Décret 2016-1137 et ses modifications',
            url: 'https://www.legifrance.gouv.fr/loda/id/JORFTEXT000033053008',
          },
          {
            nom: 'Décision du Conseil d’État',
            url: 'https://www.conseil-etat.fr/fr/arianeweb/CE/decision/2021-03-10/404651',
          },
        ],
      },
      {
        constats: ['F-2026-1191'],
        pieces: [],
        situation: 'Une professionnelle libérale souhaite racheter des périodes sans cotisation.',
        reserve:
          'La date concerne ce dispositif. Elle ne renseigne pas sur les autres possibilités de rachat.',
        titre: 'Un rachat de périodes fermé depuis 2016',
        explication:
          'Des professionnels libéraux pouvaient racheter des périodes exonérées de cotisation. L’article fixe lui-même sa fin.',
        citant: p('CSS', 'L643-2-1', '000023034259', "Le I est applicable jusqu'au 1er janvier 2016."),
      },
    ],
  },
  {
    id: 'seuil',
    titre: 'Un seuil fait sauter le montant à payer',
    chapeau:
      'En dessous d’un seuil, l’impôt calculé n’est pas mis en recouvrement. À partir du seuil, il peut l’être dès le premier euro, une fois déduits les crédits d’impôt éventuels.',
    cas: [
      {
        constats: ['F-2026-2404'],
        pieces: [],
        situation: 'Une personne célibataire sans enfant compare deux salaires annuels très proches.',
        titre: 'Un impôt de 60 € n’est pas recouvré, un impôt de 62 € peut l’être',
        explication:
          'Dans notre simulation, 1 € brut de plus sur l’année fait passer l’impôt de 60 € à 62 €. Le salaire net après impôt baisse de 61,21 €. Elle porte sur une personne célibataire, sans enfant, en métropole, pour ses revenus de 2025.',
        citant: p(
          'CGI',
          '1657',
          '000051219510',
          "ne sont pas mises en recouvrement lorsque leur montant, avant imputation de tout crédit d'impôt, est inférieur à 61 €",
        ),
        reserve:
          'Ce résultat vient de notre calcul, pas de l’administration. Le seuil s’applique avant les crédits d’impôt, qui peuvent ensuite réduire ou annuler la somme. Il évite de recouvrer de petits montants, et son effet peut être voulu.',
      },
    ],
  },
]

const normaliser = (t: string) => t.replace(/\s+/gu, ' ').replaceAll('’', "'")

export interface CasAffiche extends Cas {
  statuts: { id: string; statut: string }[]
}
export interface Article {
  texte: string
  empreinte: string
  enVigueur: boolean
}
export interface Constat {
  statut: string
  preuve: string | null
}
export interface Verrou {
  articles: Record<string, { empreinte: string; enVigueur: boolean }>
  /** `versions` : toutes celles que cite le certificat et que la base contient, relevées par le programme. */
  constats: Record<string, { preuve: string; versions: string[] }>
}

/**
 * Empreinte éditoriale d'une version : son HTML exact, sa note, ses dates et son état. `text_sha256` efface le balisage : un passage déplacé du
 * troisième au quatrième alinéa y serait invisible.
 */
export const empreinteVersion = (a: {
  num: string | null
  etat: string | null
  dateDebut: string | null
  dateFin: string | null
  contentHtml: string
  notaHtml: string | null
}): string =>
  createHash('sha256')
    .update(JSON.stringify([a.num, a.etat, a.dateDebut, a.dateFin, a.contentHtml, a.notaHtml]))
    .digest('hex')

/** Versions sur lesquelles une explication s'appuie : celles qu'elle déclare, et celles que citent les certificats de ses constats. */
export const piecesDe = (c: Cas, lu: Verrou): string[] => [
  ...new Set([
    c.citant.legiarti,
    ...(c.vise ? [c.vise.legiarti] : []),
    ...c.pieces,
    ...c.constats.flatMap((id) => lu.constats[id]?.versions ?? []),
  ]),
]

/** Garde les cas dont toutes les pièces sont celles qui ont été lues. `retires` : ceux qui ont disparu, comptés et non cachés. */
export function verifier(
  groupes: Groupe[],
  articles: Map<string, Article>,
  constats: Map<string, Constat>,
  lu: Verrou,
): { groupes: (Omit<Groupe, 'cas'> & { cas: CasAffiche[] })[]; affiches: number; retires: number } {
  const intacte = (id: string) => {
    const [a, l] = [articles.get(id), lu.articles[id]]
    return !!a && !!l && a.empreinte === l.empreinte && a.enVigueur === l.enVigueur
  }
  const cite = (x: Passage | undefined) => {
    const a = x && articles.get(x.legiarti)
    return !x || (!!a?.enVigueur && normaliser(a.texte).includes(normaliser(x.texte)))
  }
  const actif = (id: string) => {
    const preuve = constats.get(id)?.preuve
    return !!preuve && preuve === lu.constats[id]?.preuve
  }
  const sortie = groupes.map((g) => ({
    ...g,
    cas: g.cas
      .filter(
        (c) => piecesDe(c, lu).every(intacte) && cite(c.citant) && cite(c.vise) && c.constats.every(actif),
      )
      .map((c) => ({
        ...c,
        statuts: c.constats.map((id) => ({ id, statut: constats.get(id)?.statut ?? '' })),
      })),
  }))
  const affiches = sortie.reduce((n, g) => n + g.cas.length, 0)
  return {
    groupes: sortie.filter((g) => g.cas.length),
    affiches,
    retires: groupes.reduce((n, g) => n + g.cas.length, 0) - affiches,
  }
}

/** État actuel, dans la base, des versions demandées. */
export async function lireVersions(ids: string[], database = db()): Promise<Map<string, Article>> {
  if (!ids.length) return new Map()
  const l = await database
    .select({
      id: legalArticle.id,
      num: legalArticle.num,
      etat: legalArticle.etat,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      contentHtml: legalArticle.contentHtml,
      notaHtml: legalArticle.notaHtml,
      texte: legalArticle.contentText,
      enVigueur: sql<boolean>`${articleInForce()}`,
    })
    .from(legalArticle)
    .where(inArray(legalArticle.id, ids))
  return new Map(
    l.map((a) => [a.id, { texte: a.texte, empreinte: empreinteVersion(a), enVigueur: a.enVigueur }]),
  )
}

export async function lireConstats(database = db()): Promise<Map<string, Constat & { cite: string[] }>> {
  const l = await database
    .select({ id: finding.id, statut: finding.status, certificat: finding.certificate })
    .from(finding)
    .where(
      and(
        inArray(
          finding.id,
          SELECTION.flatMap((g) => g.cas.flatMap((c) => c.constats)),
        ),
        inArray(finding.status, [...PUBLIC_FINDING_STATUSES]),
      ),
    )
  return new Map(
    l.map(({ id, statut, certificat }) => {
      const c = certificat as { proof?: unknown; proof_sha256?: unknown }
      const cite = JSON.stringify(c.proof ?? null).match(/LEGIARTI\d{12}/gu) ?? []
      return [
        id,
        {
          statut,
          preuve: typeof c.proof_sha256 === 'string' ? c.proof_sha256 : null,
          cite: [...new Set(cite)],
        },
      ]
    }),
  )
}

/** Articles de décrets ou de lois que des certificats citent hors des codes chargés. Seule l'empreinte de la preuve les couvre. */
export const HORS_CODES: Record<string, string[]> = {
  'F-2026-4838': [
    'LEGIARTI000032971934',
    'LEGIARTI000036393703',
    'LEGIARTI000042667336',
    'LEGIARTI000043497372',
    'LEGIARTI000046796333',
    'LEGIARTI000054312165',
  ],
}

/** Construit le verrou depuis l'état lu en base. Toute version manquante qui n'est pas déclarée hors des codes arrête le relevé. */
export function releverVerrou(
  groupes: Groupe[],
  constats: Map<string, Constat & { cite: string[] }>,
  versions: Map<string, Article>,
  horsCodes: Record<string, string[]>,
): Verrou {
  const cas = groupes.flatMap((g) => g.cas)
  const lu: Verrou = { articles: {}, constats: {} }
  for (const id of cas.flatMap((c) => c.constats).sort()) {
    const c = constats.get(id)
    if (!c?.preuve) throw new Error(`${id} : constat inactif ou sans preuve, à retirer de la sélection.`)
    const externes = horsCodes[id] ?? []
    const inutile = externes.find((v) => versions.has(v) || !c.cite.includes(v))
    if (inutile) throw new Error(`${id} : ${inutile} est déclarée hors des codes à tort.`)
    lu.constats[id] = { preuve: c.preuve, versions: c.cite.filter((v) => !externes.includes(v)).sort() }
  }
  for (const id of [...new Set(cas.flatMap((c) => piecesDe(c, lu)))].sort()) {
    const v = versions.get(id)
    if (!v) throw new Error(`${id} : version absente de la base.`)
    lu.articles[id] = { empreinte: v.empreinte, enVigueur: v.enVigueur }
  }
  return lu
}

export async function selection(database = db()) {
  const [articles, constats] = await Promise.all([
    lireVersions(Object.keys(verrou.articles), database),
    lireConstats(database),
  ])
  return verifier(SELECTION, articles, constats, verrou)
}
