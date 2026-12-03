/**
 * Photographies publiques vérifiées (Wikimedia Commons, licences libres) hébergées localement
 * dans `apps/web/static/images/photos/` pour respecter la CSP stricte (`img-src 'self' data:`)
 * et garantir zéro traceur tiers. Chaque photo conserve son crédit, son auteur et sa licence.
 */

export type CodeTone = 'CGI' | 'CSS' | 'CCH' | 'INK'

export interface PublicPhoto {
  id: string
  src: string
  alt: string
  title: string
  caption: string
  credit: string
  license: string
  sourceUrl: string
  code: CodeTone
}

export const PUBLIC_PHOTOS = {
  palaisBourbon: {
    id: 'palaisBourbon',
    src: '/images/photos/palais-bourbon.jpg',
    alt: 'Façade illuminée du Palais Bourbon, siège de l’Assemblée nationale à Paris',
    title: 'Palais Bourbon · Assemblée nationale',
    caption: 'Là où la loi est débattue et votée.',
    credit: 'Diego Delso',
    license: 'CC BY-SA 4.0',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Palacio_Borb%C3%B3n,_Par%C3%ADs,_Francia,_2026-04-04,_DD_82-84_HDR.jpg',
    code: 'INK',
  },
  hemicycle: {
    id: 'hemicycle',
    src: '/images/photos/hemicycle-assemblee.jpg',
    alt: 'Bancs en velours rouge de l’hémicycle de l’Assemblée nationale à Paris',
    title: 'Hémicycle de l’Assemblée nationale',
    caption: 'Chaque article en vigueur représente une règle votée.',
    credit: 'Sunala',
    license: 'CC BY-SA 3.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Assembl%C3%A9e_Nationale_-_H%C3%A9micycle.JPG',
    code: 'INK',
  },
  bercyFinances: {
    id: 'bercyFinances',
    src: '/images/photos/bercy-finances.jpg',
    alt: 'Bâtiment du ministère de l’Économie et des Finances à Bercy, au bord de la Seine à Paris',
    title: 'Bercy · Impôts et finances publiques',
    caption: 'Code général des impôts (CGI) : barèmes, TVA, décote et crédits.',
    credit: 'Dinkum',
    license: 'CC0 · Domaine public',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Bercy_-_Minist%C3%A8re_de_l%27Economie_et_des_Finances_4.JPG',
    code: 'CGI',
  },
  palaisRoyal: {
    id: 'palaisRoyal',
    src: '/images/photos/palais-royal.jpg',
    alt: 'Cour d’honneur du Palais-Royal à Paris, siège du Conseil d’État et du Conseil constitutionnel',
    title: 'Palais-Royal · Droit social et institutions',
    caption: 'Code de la sécurité sociale (CSS) : allocations familiales, santé, retraite.',
    credit: 'Guilhem Vellut',
    license: 'CC BY 2.0',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Colonnes_de_Buren_@_Palais_Royal_@_Paris_(26499809322).jpg',
    code: 'CSS',
  },
  parisLogements: {
    id: 'parisLogements',
    src: '/images/photos/paris-logements.jpg',
    alt: 'Immeubles d’habitation parisiens, place Saint-Michel à Paris',
    title: 'Immeubles d’habitation · Paris',
    caption: 'Code de la construction et de l’habitation (CCH) : APL, logement et bail.',
    credit: 'Beyond My Ken',
    license: 'CC BY-SA 4.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:2018_5-7_Place_Saint-Michel.jpg',
    code: 'CCH',
  },
  bibliothequeLois: {
    id: 'bibliothequeLois',
    src: '/images/photos/bibliotheque-lois.jpg',
    alt: 'Rayonnages de livres anciens et lampes vertes dans la bibliothèque de l’Assemblée nationale',
    title: 'Bibliothèque de l’Assemblée nationale',
    caption: 'Des milliers d’articles à rendre lisibles, testables et ouverts à tous.',
    credit: 'ActuaLitté',
    license: 'CC BY-SA 2.0',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:La_biblioth%C3%A8que_de_Assembl%C3%A9e_nationale_002.jpg',
    code: 'INK',
  },
} as const satisfies Record<string, PublicPhoto>

export type PhotoKey = keyof typeof PUBLIC_PHOTOS

export const PHOTO_LIST: PublicPhoto[] = Object.values(PUBLIC_PHOTOS)

export function codePhoto(codeShort: string): PublicPhoto {
  const c = codeShort.toUpperCase()
  if (c === 'CGI') return PUBLIC_PHOTOS.bercyFinances
  if (c === 'CSS') return PUBLIC_PHOTOS.palaisRoyal
  if (c === 'CCH') return PUBLIC_PHOTOS.parisLogements
  return PUBLIC_PHOTOS.bibliothequeLois
}
