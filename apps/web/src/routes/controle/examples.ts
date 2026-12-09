/**
 * Exemples de la page : des articles de LEGI recopiés tels quels, avec leur identifiant et la date de
 * début de la version. Rien n'est inventé. Le résultat est calculé à chaque essai : si l'article ou
 * un article cité change, l'exemple peut ne plus rien montrer.
 */
import type { DraftCode } from '@bugdeloi/sweep/text-check'

export interface Example {
  id: string
  /** Ce que l'extrait permet d'essayer. */
  label: string
  code: DraftCode
  article: string
  legiarti: string
  versionStart: string
  text: string
}

export const EXAMPLES: readonly Example[] = [
  {
    id: 'renvoi',
    label: 'Un renvoi vers un article abrogé',
    code: 'CSS',
    article: 'D161-13 du code de la sécurité sociale',
    legiarti: 'LEGIARTI000006735400',
    versionStart: '1999-10-09',
    text: [
      "Pour l'application de l'article L. 161-30, le Comité national paritaire de l'information médicale :",
      "1° Emet à la demande du ministre chargé de la sécurité sociale des avis sur les dispositions réglementaires prises pour l'application du premier alinéa de l'article L. 161-29 ;",
      "2° Emet à la demande du ministre chargé de la sécurité sociale, des caisses nationales d'assurance maladie ou des organisations syndicales de professionnels ou d'établissements de santé tous avis relatifs à l'application de l'article L. 161-29 du code de la sécurité sociale.",
    ].join('\n'),
  },
  {
    id: 'periode',
    label: 'Une période échue et un décret',
    code: 'CSS',
    article: 'L643-2-1 du code de la sécurité sociale',
    legiarti: 'LEGIARTI000023034259',
    versionStart: '2010-11-11',
    text: [
      "I. - Les personnes dont la pension de retraite de base prend effet postérieurement au 1er janvier 2011 peuvent demander la prise en compte, en contrepartie du versement de cotisations, des périodes d'activité ayant donné lieu, avant le 1er janvier 2004, à une exonération de cotisation obligatoire au titre des deux premières années d'exercice de la profession dans le régime d'assurance vieillesse de base des professions libérales.",
      "Les conditions d'application du présent article et les modalités selon lesquelles s'effectue le versement des cotisations afférentes à ces périodes sont déterminées par décret.",
      "II. - Le I est applicable jusqu'au 1er janvier 2016.",
    ].join('\n'),
  },
  {
    id: 'subdivision',
    label: 'Un renvoi à une subdivision',
    code: 'CCH',
    article: 'R442-4 du code de la construction et de l’habitation',
    legiarti: 'LEGIARTI000038928811',
    versionStart: '2019-09-01',
    text: "Les logements-foyers mentionnés au troisième alinéa de l'article L. 442-8 sont les résidences sociales prévues au 2 de l'article R. 832-20.",
  },
]
