/**
 * Constats choisis à la main et relus face à la loi. Le texte de chaque explication est écrit ; ses preuves ne le sont pas : à chaque lecture, les
 * passages cités sont recherchés dans la version en vigueur de LEGI, et le constat doit être actif. Sinon le cas disparaît de la page.
 */
import { PUBLIC_FINDING_STATUSES } from '@bugdeloi/core/findings'
import { finding, legalArticle } from '@bugdeloi/db'
import { articleInForce } from '@bugdeloi/db/predicates'
import { and, inArray } from 'drizzle-orm'
import { db } from './db.ts'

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
  /** Ce que fait la règle, sans jugement. */
  explication: string
  citant: Passage
  /** Texte auquel renvoie le passage, tel qu'il est aujourd'hui. */
  vise?: Passage
  /** Ce que le constat ne permet pas de dire. */
  reserve?: string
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
        titre: 'La garantie des agences de mannequins mène à une règle sur les pénalités',
        explication:
          'La garantie financière se calcule sur une déclaration annuelle de salaires. L’article qui la prévoyait a été abrogé en 2016. Depuis 2020, son numéro porte une règle sur le cumul des pénalités.',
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
        titre: 'Un document à conserver jusqu’à une déclaration introuvable à cette adresse',
        explication:
          'L’employeur garde un avis de réception jusqu’à une déclaration annuelle de salaires. L’article qui la prévoyait a été abrogé en 2016, et son numéro porte depuis 2020 une règle sur les pénalités.',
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
        titre: 'Des prêts anciens rattachés aux sociétés de vente de logements sociaux',
        explication:
          'Le texte de 1978 encadre les avances des sociétés de crédit immobilier. L’article cité définit depuis 2018 les sociétés de vente d’habitations à loyer modéré.',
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
        titre: 'Une méthode de coordination remplacée par une conférence nationale',
        explication:
          'Deux articles citent une méthode de travail entre professionnels de l’autonomie. Depuis 2024, le numéro cité crée une conférence nationale.',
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
      {
        constats: [],
        issue: 1648,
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
          'L’inversion est une hypothèse. L’ancien article D773-7 du code du travail réunissait ces textes avant leur séparation en 2008.',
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
        titre: 'Le recouvrement de pénalités s’appuie sur un IV retiré',
        explication:
          'Le IV concernait le régime social des indépendants. Il a disparu le 8 juillet 2019. Le texte qui l’applique date du 31 décembre 2023.',
        citant: p(
          'CSS',
          'R147-2',
          '000048831176',
          "Les dispositions du III et du IV de l'article R. 133-9-1 du présent code",
        ),
      },
      {
        constats: ['F-2026-1464', 'F-2026-1482'],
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
    id: 'dates',
    titre: 'La date limite est passée',
    chapeau:
      'Ces articles sont en vigueur, mais leur texte ne vaut que jusqu’à une date révolue ou pour une période ancienne.',
    cas: [
      {
        constats: ['F-2026-4310'],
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
        titre: 'L’origine du lait et des viandes, à titre expérimental jusqu’en 2018',
        explication:
          'L’obligation d’indiquer l’origine du lait et des viandes utilisés comme ingrédients était prévue pour une période d’essai.',
        citant: p('CCONS', 'L412-5', '000033612911', "et jusqu'au 31 décembre 2018"),
        reserve: 'D’autres textes peuvent imposer cette indication. Le constat ne porte que sur cet article.',
      },
      {
        constats: ['F-2026-1191'],
        titre: 'Un rachat de périodes fermé depuis 2016',
        explication:
          'Des professionnels libéraux pouvaient racheter des périodes exonérées de cotisation. L’article fixe lui-même sa fin.',
        citant: p('CSS', 'L643-2-1', '000023034259', "Le I est applicable jusqu'au 1er janvier 2016."),
      },
      {
        constats: ['F-2026-1175'],
        titre: 'Des salaires annuels de 250 francs avant 1920',
        explication:
          'Pour l’allocation aux vieux travailleurs salariés, une année de travail compte à partir d’un salaire minimal fixé en francs, période par période.',
        citant: p('CSS', 'D757-2', '000006738643', '250 F pour les années antérieures à 1920'),
        reserve: 'Une règle ancienne peut encore servir à des droits ouverts autrefois.',
      },
    ],
  },
  {
    id: 'seuil',
    titre: 'Un euro de plus change le résultat',
    chapeau: 'Le texte fixe un seuil. Juste en dessous, rien n’est dû ; dès qu’il est atteint, tout est dû.',
    cas: [
      {
        constats: ['F-2026-2404'],
        titre: 'Un impôt de 60 € n’est pas réclamé, un impôt de 62 € l’est en entier',
        explication:
          'Dans l’exemple de la fiche, 1 € brut de plus sur l’année fait passer l’impôt au-dessus du seuil. Le salaire net après impôt baisse de 61,21 €.',
        citant: p(
          'CGI',
          '1657',
          '000051219510',
          "ne sont pas mises en recouvrement lorsque leur montant, avant imputation de tout crédit d'impôt, est inférieur à 61 €",
        ),
        reserve: 'Ce seuil évite de recouvrer de petites sommes. Son effet peut être voulu.',
      },
    ],
  },
]

const normaliser = (t: string) => t.replace(/\s+/gu, ' ').replaceAll('’', "'")

export interface CasAffiche extends Cas {
  statuts: { id: string; statut: string }[]
}

/** Garde les cas dont toutes les preuves tiennent encore. `retires` : ceux qui ont disparu, comptés et non cachés. */
export function verifier(
  groupes: Groupe[],
  textes: Map<string, string>,
  statuts: Map<string, string>,
): { groupes: (Omit<Groupe, 'cas'> & { cas: CasAffiche[] })[]; affiches: number; retires: number } {
  const tient = (x: Passage | undefined) =>
    !x || normaliser(textes.get(x.legiarti) ?? '').includes(normaliser(x.texte))
  const sortie = groupes.map((g) => ({
    ...g,
    cas: g.cas
      .filter((c) => tient(c.citant) && tient(c.vise) && c.constats.every((id) => statuts.has(id)))
      .map((c) => ({ ...c, statuts: c.constats.map((id) => ({ id, statut: statuts.get(id) ?? '' })) })),
  }))
  const affiches = sortie.reduce((n, g) => n + g.cas.length, 0)
  return {
    groupes: sortie.filter((g) => g.cas.length),
    affiches,
    retires: groupes.reduce((n, g) => n + g.cas.length, 0) - affiches,
  }
}

export async function selection(database = db()) {
  const cas = SELECTION.flatMap((g) => g.cas)
  const articles = [...new Set(cas.flatMap((c) => [c.citant.legiarti, ...(c.vise ? [c.vise.legiarti] : [])]))]
  const [textes, statuts] = await Promise.all([
    database
      .select({ id: legalArticle.id, texte: legalArticle.contentText })
      .from(legalArticle)
      .where(and(inArray(legalArticle.id, articles), articleInForce())),
    database
      .select({ id: finding.id, statut: finding.status })
      .from(finding)
      .where(
        and(
          inArray(
            finding.id,
            cas.flatMap((c) => c.constats),
          ),
          inArray(finding.status, [...PUBLIC_FINDING_STATUSES]),
        ),
      ),
  ])
  return verifier(
    SELECTION,
    new Map(textes.map((t) => [t.id, t.texte])),
    new Map(statuts.map((s) => [s.id, s.statut])),
  )
}
