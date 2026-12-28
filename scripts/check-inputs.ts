/**
 * Deux erreurs que la relecture trouve encore et encore, signalées dans les nouvelles traductions :
 * une quantité négative acceptée, et un fait daté après la date d'évaluation tenu pour accompli.
 *
 * C'est un diagnostic partiel sur le texte du programme, pas une preuve ni une admission. Il ne juge que les entrées
 * simples ou optionnelles, champ d'application par champ d'application. Il ne voit ni les structures, ni les
 * énumérations, ni les listes, ni les bornes obtenues par un calcul, et ne dit pas que la borne est juste.
 * Le contrôle complet relève des types (proposition #1715).
 */

const QUANTITE = /^(?:optionnel de )?(?:argent|durée|entier|décimal)$/
const DATE = /^(?:optionnel de )?date$/
/** Entrées qui sont elles-mêmes la date à laquelle on répond. */
const EVALUATION = /^date_(?:d_application|d_évaluation|évaluation|d_appréciation|appréciation)\b/
const DATE_DE_REPONSE = 'date_(?:d_application|d_évaluation|évaluation|d_appréciation|appréciation)'
const DEBUT_DE_REGLE = /\n(?=[ \t]*(?:assertion|définition|règle|exception|étiquette)(?![\p{L}\p{N}_]))/u
const NOM = '[\\p{L}\\p{N}_]'

const echappe = (texte: string) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Champ {
  declaration: string[]
  corps: string[]
}

/** Découpe le programme par champ d'application, sans les champs d'essai. */
function champs(code: string) {
  const parNom = new Map<string, Champ>()
  const essais = new Set<string>()
  const libres: string[] = []
  let essai = false
  let lignes: string[] = libres
  for (const ligne of code.split('\n')) {
    if (/^\s*#\[test\]/.test(ligne)) {
      essai = true
      lignes = []
      continue
    }
    const declare = /^\s*déclaration\s+(champ d'application|structure|énumération)\s+([^\s:]+)/.exec(ligne)
    const corps = /^\s*champ d'application\s+([^\s:]+)/.exec(ligne)
    if (declare?.[2]) {
      const [, genre, nom = ''] = declare
      if (genre === "champ d'application") {
        if (essai) essais.add(nom)
        const champ = parNom.get(nom) ?? { declaration: [], corps: [] }
        parNom.set(nom, champ)
        lignes = champ.declaration
      } else lignes = []
      essai = false
    } else if (corps?.[1]) {
      const champ = parNom.get(corps[1]) ?? { declaration: [], corps: [] }
      parNom.set(corps[1], champ)
      lignes = champ.corps
    } else if (/^\s*déclaration(?![\p{L}\p{N}_])/u.test(ligne)) lignes = libres
    lignes.push(ligne)
  }
  for (const nom of essais) parNom.delete(nom)
  return { parNom }
}

/** Un commentaire, en début ou en fin de ligne, ne pose aucune question. */
const sansCommentaires = (lignes: readonly string[]) => lignes.map((l) => l.replace(/#.*$/, '')).join('\n')

/**
 * Où chercher une question sur cette entrée : dans tout le bloc sous son nom, et, pour le contenu qu'un de ses `selon`
 * nomme, dans la seule branche qui le nomme. Le même nom local repris ailleurs ne compte pas.
 */
function portees(bloc: string, nom: string): { texte: string; nom: string }[] {
  const selons = bloc.matchAll(
    new RegExp(`selon\\s+${echappe(nom)}\\s+sous forme((?:(?!(?<!${NOM})selon(?!${NOM}))[\\s\\S])*)`, 'gu'),
  )
  const branches = [...selons].flatMap((s) =>
    (s[1] ?? '').split('--').flatMap((branche) => {
      const lie = /^[ \t]*[^\s:]+[ \t]+contenu[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]*:([\s\S]*)$/u.exec(branche)
      return lie?.[1] ? [{ texte: lie[2] ?? '', nom: lie[1] }] : []
    }),
  )
  return [{ texte: bloc, nom }, ...branches]
}

const exact = (nom: string) => `(?<![\\p{L}\\p{N}_.])${echappe(nom)}(?![\\p{L}\\p{N}_.])`
const DECALAGE = '(?:[ \\t]*[+-]@?[ \\t]*\\d+[ \\t]*(?:jour|mois|an))?'
const INFERIEUR = '<=?[€^@.]?'
const SUPERIEUR = '>=?[€^@.]?'

/** Vrai si une assertion met une borne basse non négative écrite sur ce nom. */
const bornee = (bloc: string, nom: string) =>
  new RegExp(`${exact(nom)}\\s*${SUPERIEUR}\\s*(?![=\\s-])`, 'u').test(bloc) ||
  new RegExp(
    `(?<!-[ \\t]*[\\d  ,.]*[ \\t]*(?:€|jour|mois|an)?[ \\t]*)${INFERIEUR}\\s*${exact(nom)}`,
    'u',
  ).test(bloc)

const compareeALaDateDeReponse = (bloc: string, nom: string) => {
  const op = `(?:${INFERIEUR}|${SUPERIEUR})`
  return (
    new RegExp(`${exact(nom)}${DECALAGE}\\s*${op}\\s*${DATE_DE_REPONSE}`, 'u').test(bloc) ||
    new RegExp(`${DATE_DE_REPONSE}${DECALAGE}\\s*${op}\\s*${exact(nom)}`, 'u').test(bloc)
  )
}

/** Vrai si les assertions enchaînent `nom <= … <= date de réponse`. */
function anterieure(assertions: readonly string[], nom: string): boolean {
  const terme = '([\\p{L}_][\\p{L}\\p{N}_.]*)'
  const avant: [string, string][] = []
  for (const bloc of assertions) {
    for (const [, a, b] of bloc.matchAll(new RegExp(`${terme}${DECALAGE}\\s*<=?@?\\s*(?=${terme})`, 'gu')))
      if (a && b) avant.push([a, b])
    for (const [, a, b] of bloc.matchAll(new RegExp(`${terme}${DECALAGE}\\s*>=?@?\\s*(?=${terme})`, 'gu')))
      if (a && b) avant.push([b, a])
  }
  const vus = new Set([nom])
  for (const courant of vus) {
    for (const [a, b] of avant) if (a === courant) vus.add(b)
  }
  return [...vus].some((v) => new RegExp(`^${DATE_DE_REPONSE}`, 'u').test(v))
}

/** Messages de refus pour les entrées d'une traduction. `code` : ses blocs Catala, essais compris. */
export function inputProblems(blocks: readonly string[]): string[] {
  const { parNom } = champs(blocks.join('\n'))
  const problemes: string[] = []
  const avecEntrees = [...parNom.values()].filter((c) => /^[ \t]+entrée[ \t]/m.test(c.declaration.join('\n')))
  for (const [nomDuChamp, champ] of parNom) {
    const blocs = sansCommentaires(champ.corps).split(DEBUT_DE_REGLE)
    const assertions = blocs.filter((b) => /^\s*assertion(?![\p{L}\p{N}_])/u.test(b))
    const regles = blocs.filter((b) =>
      /^\s*(?:assertion|définition|règle|exception|étiquette)(?![\p{L}\p{N}_])/u.test(b),
    )
    // Avec un seul champ, le commentaire peut être n'importe où ; sinon il est écrit dans le champ concerné.
    const commentaires =
      avecEntrees.length > 1 ? [...champ.declaration, ...champ.corps].join('\n') : blocks.join('\n')
    const admis = (mention: string, nom: string) =>
      new RegExp(`^[ \\t]*#[ \\t]*${mention} : \`?${echappe(nom)}\`?[ \\t]*[,;:(.—-][ \\t]*\\S`, 'mu').test(
        commentaires,
      )
    const declarees = sansCommentaires(champ.declaration)
    for (const [, nom, type] of declarees.matchAll(
      /^[ \t]+entrée[ \t]+(\S+)[ \t]+contenu[ \t]+(.+?)[ \t]*$/gm,
    )) {
      if (!nom || !type) continue
      if (QUANTITE.test(type)) {
        const ok = assertions.some((b) => portees(b, nom).some((p) => bornee(p.texte, p.nom)))
        if (!ok && !admis('Valeur négative admise', nom))
          problemes.push(
            `${nomDuChamp} : « ${nom} » accepte une valeur négative : ajouter une assertion (>= 0), ou un commentaire « # Valeur négative admise : ${nom} — raison ».`,
          )
      }
      if (DATE.test(type) && !EVALUATION.test(nom)) {
        const ok =
          anterieure(assertions, nom) ||
          regles.some((b) =>
            portees(b, nom).some(
              (p) =>
                compareeALaDateDeReponse(p.texte, p.nom) ||
                (/^\s*assertion/.test(b) && anterieure([p.texte], p.nom)),
            ),
          )
        if (!ok && !admis('Date à venir admise', nom))
          problemes.push(
            `${nomDuChamp} : « ${nom} » peut être postérieure à la date d'évaluation sans que rien ne le voie : la comparer à date_d_application, ou écrire « # Date à venir admise : ${nom} — raison ».`,
          )
      }
    }
  }
  return problemes
}
