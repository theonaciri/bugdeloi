// Les transferts sont résumés. Chaque citation renvoie à la version indiquée.
export const REGISTRY_VERSION = '1.0.0'
const defense = {
  date: '2018-01-01',
  source: 'JORFTEXT000034567572',
  version: 'initiale',
  articles: '2 et 3',
  citation:
    "A cette même date, l'établissement public d'aménagement de La Défense Seine Arche et l'établissement public de gestion du quartier d'affaires de La Défense sont dissous.",
}
export const organismes = [
  {
    nom: "Agence nationale pour la cohésion sociale et l'égalité des chances",
    date: '2016-01-01',
    source: 'LEGIARTI000030024249',
    version: '2015-01-01',
    articles: '14 I',
    citation:
      "A cette date, l'établissement public Agence nationale pour la cohésion sociale et l'égalité des chances est dissous et ses biens, droits et obligations sont transférés à l'Etat.",
    transfert: 'Biens, droits et obligations à l’État.',
  },
  {
    nom: "Etablissement public d'aménagement de la Plaine de France",
    date: '2017-01-01',
    source: 'JORFTEXT000033724174',
    version: 'initiale',
    articles: '1 et 4',
    citation: "L'établissement public d'aménagement de la Plaine de France est dissous.",
    transfert: 'Biens, droits et obligations à l’établissement public Grand Paris Aménagement.',
  },
  {
    nom: 'Etablissement public du palais de justice de Paris',
    date: '2018-12-31',
    source: 'JORFTEXT000037879371',
    version: 'initiale',
    articles: '9',
    citation:
      "L'Etablissement public du palais de justice de Paris est dissous à compter du 31 décembre 2018.",
    transfert:
      'Biens, droits et obligations à l’Agence publique pour l’immobilier de la justice. Les droits et obligations issus des contentieux en cours et à venir passent à l’État.',
  },
  {
    ...defense,
    nom: "établissement public d'aménagement de La Défense Seine Arche",
    transfert:
      'Biens, droits, obligations et personnel à l’établissement public Paris La Défense, sauf les parcs de stationnement.',
  },
  {
    ...defense,
    nom: "établissement public de gestion du quartier d'affaires de La Défense",
    transfert: 'Biens, droits, obligations et personnel à l’établissement public Paris La Défense.',
  },
] as const
