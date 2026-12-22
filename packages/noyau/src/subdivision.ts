/** Trouve la subdivision qu'un renvoi désigne. Une subdivision abrogée, absente ou comptée de façon incertaine est refusée. */

const ORDINAUX = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
]
const rang = (mot: string) =>
  /^second/.test(mot) ? 2 : /^première/.test(mot) ? 1 : ORDINAUX.indexOf(mot) + 1

const TITRE_ROMAIN = /^([IVX]+(?: (?:bis|ter|quater))?)(?:\. ?-|\.-| -|\.) ?/
const TITRE_NUMERO = /^(\d+°)(?: |$)/
const TITRE_LETTRE = /^([a-z])\) ?/

/** Lignes du bloc qui porte `titre`, jusqu'au titre suivant du même rang ou d'un rang supérieur. */
function bloc(lignes: string[], titre: string, forme: RegExp, superieurs: RegExp[]): string[] | null {
  const debuts = lignes.flatMap((l, i) => (forme.exec(l)?.[1] === titre ? [i] : []))
  // Deux « 1° » dans le même ensemble : rien ne dit lequel est visé.
  if (debuts.length !== 1) return null
  const debut = debuts[0] as number
  const fin = lignes.findIndex((l, i) => i > debut && [forme, ...superieurs].some((f) => f.test(l)))
  return lignes.slice(debut, fin < 0 ? undefined : fin)
}

const numerotee = (l: string) => TITRE_NUMERO.test(l) || TITRE_LETTRE.test(l)
const sansTitre = (l: string) =>
  l.replace(TITRE_ROMAIN, '').replace(TITRE_NUMERO, '').replace(TITRE_LETTRE, '')

export type Cible = { ok: true; lignes: string[] } | { ok: false; raison: string }

/** `renvoi` : « prévu au 2° du I de l'article L. 1 ». On descend du plus grand ensemble au plus petit. */
export function localiser(renvoi: string, alineas: string[]): Cible {
  const chemin = renvoi.replace(/(?:de |à |par )?l'article .*$/, '')
  const etapes = [
    ...chemin.matchAll(
      /(?<![\p{L}\d])(?:(\d+°)|([IVX]+(?: (?:bis|ter|quater))?)(?![\p{L}])|([a-z])(?:\)|(?= du \d+°))|(premier|première|deuxième|seconde?|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième|dernier|dernière) (alinéa|phrase))/gu,
    ),
  ].reverse()
  let lignes = alineas
  for (const [tout, numero, romain, lettre, ordinal, nature] of etapes) {
    let suite: string[] | null = null
    if (romain) suite = bloc(lignes, romain, TITRE_ROMAIN, [])
    else if (numero) suite = bloc(lignes, numero, TITRE_NUMERO, [TITRE_ROMAIN])
    else if (lettre) suite = bloc(lignes, lettre, TITRE_LETTRE, [TITRE_ROMAIN, TITRE_NUMERO])
    else if (nature === 'phrase') suite = lignes
    else if (ordinal) {
      const n = /^derni/.test(ordinal) ? lignes.length : rang(ordinal)
      const visee = lignes[n - 1]
      // Selon les textes, un « 1° » compte ou non comme un alinéa : un rang n'est sûr que sans énumération avant lui. Le
      // dernier alinéa, lui, ne dépend pas du décompte, sauf s'il est lui-même numéroté.
      const avant = /^derni/.test(ordinal) ? [visee ?? ''] : lignes.slice(0, n)
      const sur =
        visee &&
        !avant.some(numerotee) &&
        !avant.slice(n === 1 ? 1 : 0).some((l) => TITRE_ROMAIN.test(l) && l !== lignes[0])
      if (sur) suite = [visee]
    }
    if (!suite?.length) return { ok: false, raison: `« ${tout} » introuvable ou incertain` }
    lignes = suite
  }
  const contenu = lignes.map(sansTitre).join(' ').trim()
  if (!contenu) return { ok: false, raison: 'subdivision vide' }
  if (/^[([ ]*(?:abrogé|supprimé|périmé|disjoint|annulé)e?s?(?!\p{L})/iu.test(contenu))
    return { ok: false, raison: 'subdivision abrogée' }
  return { ok: true, lignes }
}
