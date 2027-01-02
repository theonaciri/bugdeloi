import versions from './versions-legi.json'

/**
 * Passages officiels cités par le moteur et les enquêtes. `textes-legi.json` garde le texte complet de chaque
 * version ; les tests refusent tout extrait qui ne s'y trouve pas mot pour mot. `versions-legi.json` en reprend
 * les dates et les empreintes, sans les textes, pour ne pas les envoyer au navigateur.
 */
export type CodeJuridique = 'CGI' | 'CSS' | 'CCH' | 'CASF' | 'CT'

export interface Passage<C extends CodeJuridique = CodeJuridique> {
  code: C
  article: string
  legiarti: string
  legifranceUrl: string
  /** Début de validité de cette version dans LEGI, au format AAAA-MM-JJ. */
  version: string
  /** SHA-256 du texte complet de cette version, tel qu'ingéré depuis LEGI. */
  empreinte: string
  extrait: string
}

const VERSIONS: Record<string, { version: string; sha256: string }> = versions

export const urlLegifrance = (legiarti: string) =>
  `https://www.legifrance.gouv.fr/codes/article_lc/${legiarti}`

export function passage<C extends CodeJuridique>(
  code: C,
  article: string,
  numero: string,
  extrait: string,
): Passage<C> {
  const legiarti = `LEGIARTI${numero}`
  const source = VERSIONS[legiarti]
  if (!source) throw new Error(`Version LEGI absente : ${legiarti}`)
  return {
    code,
    article,
    legiarti,
    legifranceUrl: urlLegifrance(legiarti),
    version: source.version,
    empreinte: source.sha256,
    extrait,
  }
}

export const TEXTES = {
  cssL523_2: passage(
    'CSS',
    'Art. L523-2',
    '000006743296',
    "Peut bénéficier de l'allocation le père, la mère ou la personne physique qui assume la charge effective et permanente de l'enfant",
  ),
  cssR523_7DeuxParents: passage(
    'CSS',
    'Art. R523-7',
    '000046498993',
    "56,25 % pour l'enfant mentionné au 1° de l'article L. 523-3",
  ),
  cssR523_7UnParent: passage(
    'CSS',
    'Art. R523-7',
    '000046498993',
    "42,2 % pour l'enfant mentionné au 2° de l'article L. 523-3.",
  ),
  casfR262_10_1: passage(
    'CASF',
    'Art. R262-10-1',
    '000029006452',
    "L'allocation de soutien familial mentionnée à l'article L. 523-1 du code de la sécurité sociale est prise en compte pour la détermination du montant de revenu de solidarité active, dans la limite d'un forfait",
  ),
  cssR844_4Soutien: passage(
    'CSS',
    'Art. R844-4',
    '000038929265',
    "L'allocation de soutien familial mentionnée à l'article L. 523-1 est prise en compte pour la détermination du montant de prime d'activité, dans la limite d'un forfait",
  ),
  cgi193: passage(
    'CGI',
    'Art. 193',
    '000054373592',
    "L'impôt brut est égal au produit de la cotisation ainsi obtenue par le nombre de parts.",
  ),
  cgi194: passage(
    'CGI',
    'Art. 194',
    '000033817781',
    "Le nombre de parts à prendre en considération pour la division du revenu imposable prévue à l'article 193 est déterminé conformément aux dispositions suivantes",
  ),
  cgi194Alternance: passage(
    'CGI',
    'Art. 194, I',
    '000033817781',
    'Lorsque les enfants sont réputés être à la charge égale de chacun des parents, ils ouvrent droit à une majoration',
  ),
  cgi195: passage(
    'CGI',
    'Art. 195',
    '000046860994',
    "Le quotient familial prévu à l'article 194 est augmenté d'une demi-part",
  ),
  cgi197Bareme: passage(
    'CGI',
    'Art. 197, I, 1',
    '000053542636',
    "L'impôt est calculé en appliquant à la fraction de chaque part de revenu qui excède 11 600 € le taux de",
  ),
  cgi197Plafond: passage(
    'CGI',
    'Art. 197, I, 2',
    '000053542636',
    "La réduction d'impôt résultant de l'application du quotient familial ne peut excéder 1 807 € par demi-part",
  ),
  cgi197OutreMer: passage(
    'CGI',
    'Art. 197, I, 3',
    '000053542636',
    "Le montant de l'impôt résultant de l'application des dispositions précédentes est réduit de 30 %, dans la limite de 2 450 €, pour les contribuables domiciliés dans les départements de la Guadeloupe, de la Martinique et de la Réunion",
  ),
  cgi197Decote: passage(
    'CGI',
    'Art. 197, I, 4, a',
    '000053542636',
    'de la différence entre 897 € et 45,25 % de son montant pour les contribuables célibataires, divorcés ou veufs',
  ),
  cgi1657Arrondi: passage(
    'CGI',
    'Art. 1657, 1',
    '000051219510',
    "Les cotisations d'impôts directs de toute nature sont arrondies selon les modalités définies au premier alinéa.",
  ),
  cgi1657Seuil: passage(
    'CGI',
    'Art. 1657, 1 bis',
    '000051219510',
    "Les cotisations initiales d'impôt sur le revenu ne sont pas mises en recouvrement lorsque leur montant, avant imputation de tout crédit d'impôt, est inférieur à 61 €.",
  ),
  cssL521_1: passage(
    'CSS',
    'Art. L. 521-1',
    '000029963006',
    'Les allocations familiales sont dues à partir du deuxième enfant à charge.',
  ),
  cssD521_1: passage(
    'CSS',
    'Art. D. 521-1, I',
    '000030680318',
    '32 % pour le deuxième enfant à charge ; b) 41 % pour le troisième enfant à charge et chacun des suivants.',
  ),
  cssD521_1Complement: passage(
    'CSS',
    'Art. D. 521-1, II',
    '000030680318',
    "le montant mensuel des allocations familiales et, le cas échéant, de la majoration pour âge est majoré d'un complément dégressif",
  ),
  cssD521_3: passage(
    'CSS',
    'Art. D. 521-3',
    '000044809227',
    'Les montants des plafonds et de leur majoration respective fixés au présent article sont revalorisés au 1er janvier de chaque année',
  ),
  cssR521_1: passage(
    'CSS',
    'Art. R. 521-1',
    '000053603059',
    'à partir duquel les enfants ouvrent droit à la majoration des allocations familiales est fixé à 18 ans.',
  ),
  cssR521_3: passage(
    'CSS',
    'Art. R. 521-3',
    '000006750610',
    'Chaque enfant en résidence alternée compte pour 0,5',
  ),
  cchL821_1: passage(
    'CCH',
    'Art. L. 821-1',
    '000038814980',
    "Les aides personnelles au logement comprennent : 1° L'aide personnalisée au logement",
  ),
  cchD823_16: passage(
    'CCH',
    'Art. D. 823-16',
    '000038878905',
    "le montant mensuel de l'aide est calculé selon la formule suivante",
  ),
  cchD823_16Degressivite: passage(
    'CCH',
    'Art. D. 823-16',
    '000038878905',
    'Le montant ainsi calculé est diminué lorsque le loyer principal dépasse un plafond de dégressivité.',
  ),
  cchD823_16Arrondi: passage(
    'CCH',
    'Art. D. 823-16',
    '000038878905',
    "Le résultat ainsi obtenu est minoré d'un montant fixé forfaitairement par arrêté.",
  ),
  cchD823_17: passage(
    'CCH',
    'Art. D. 823-17',
    '000041419255',
    "représente les ressources du ménage, appréciées selon les modalités prévues à la section 2 du chapitre II du présent titre et arrondies à la centaine d'euros supérieure",
  ),
  cchR822_17: passage(
    'CCH',
    'Art. R. 822-17',
    '000041419333',
    "il n'est tenu compte ni des revenus d'activité professionnelle, ni des indemnités de chômage dont bénéficie l'intéressé",
  ),
  casfR262_1: passage(
    'CASF',
    'Art. R. 262-1',
    '000031694448',
    "applicable à un foyer composé d'une seule personne est majoré de 50 % lorsque le foyer comporte deux personnes.",
  ),
  casfR262_10: passage(
    'CASF',
    'Art. R. 262-10',
    '000038928638',
    "sont incluses dans les ressources dans la limite d'un forfait",
  ),
  casfL262_2: passage(
    'CASF',
    'Art. L. 262-2',
    '000031087764',
    'Le revenu de solidarité active est une allocation qui porte les ressources du foyer au niveau du montant forfaitaire.',
  ),
  casfR262_39: passage(
    'CASF',
    'Art. R. 262-39',
    '000020526072',
    "Le montant au-dessous duquel l'allocation n'est pas versée est fixé à 6 €.",
  ),
  cssD843_1: passage(
    'CSS',
    'Art. D. 843-1',
    '000031673885',
    "applicable à un foyer composé d'une seule personne est majoré de 50 % lorsque le foyer comporte deux personnes.",
  ),
  cssD843_3: passage(
    'CSS',
    'Art. D. 843-3',
    '000051396704',
    "La fraction des revenus professionnels mentionnée au 1° de l'article L. 842-3 est égale à 59,85 %.",
  ),
  cssD843_2: passage(
    'CSS',
    'Art. D. 843-2',
    '000053741714',
    "Au-delà, elle croît linéairement avec leur augmentation jusqu'à ce que ces revenus atteignent 138 fois le montant du salaire minimum interprofessionnel de croissance.",
  ),
  cssL842_3: passage(
    'CSS',
    'Art. L. 842-3',
    '000037994814',
    'Les ressources du foyer, qui sont réputées être au moins égales au montant forfaitaire mentionné au 1°.',
  ),
  cssD846_2: passage(
    'CSS',
    'Art. D. 846-2',
    '000031674204',
    "Le montant en dessous duquel la prime d'activité n'est pas versée est fixé à 15 euros.",
  ),
} as const
