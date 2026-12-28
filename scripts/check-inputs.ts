/**
 * Deux erreurs que la relecture trouve encore et encore, signalées dans les nouvelles traductions :
 * une quantité négative acceptée, et un fait daté après la date d'évaluation tenu pour accompli.
 *
 * C'est une heuristique sur le texte du programme, pas une preuve. Elle exige que la question ait été posée sur la
 * bonne entrée, champ d'application par champ d'application, et non que la réponse soit juste. Ne sont pas couverts :
 * les listes, les types déclarés dans un autre fichier, et les bornes obtenues par un calcul.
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
  const types = new Map<string, string[]>()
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
      const [, genre, nom] = declare
      if (genre === "champ d'application") {
        if (essai) essais.add(nom)
        const champ = parNom.get(nom) ?? { declaration: [], corps: [] }
        parNom.set(nom, champ)
        lignes = champ.declaration
      } else {
        lignes = []
        types.set(nom, lignes)
      }
      essai = false
    } else if (corps?.[1]) {
      const champ = parNom.get(corps[1]) ?? { declaration: [], corps: [] }
      parNom.set(corps[1], champ)
      lignes = champ.corps
    } else if (/^\s*déclaration(?![\p{L}\p{N}_])/u.test(ligne)) lignes = libres
    lignes.push(ligne)
  }
  for (const nom of essais) parNom.delete(nom)
  return { parNom, types }
}

const sansCommentaires = (lignes: readonly string[]) => lignes.filter((l) => !/^[ \t]*#/.test(l)).join('\n')

/** Les noms sous lesquels un bloc désigne l'entrée : elle-même, ses champs, et les contenus qu'un `selon` lie. */
function alias(bloc: string, nom: string, champsDuType: readonly string[]): string[] {
  if (!new RegExp(`(?<!${NOM})${echappe(nom)}(?!${NOM})`, 'u').test(bloc)) return []
  const lies = [...bloc.matchAll(/--[ \t]*[^\s:]+[ \t]+contenu[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]*:/gu)]
  return champsDuType.length
    ? [...champsDuType.map((c) => `${nom}.${c}`), ...lies.map((m) => m[1] ?? '')]
    : [nom, ...lies.map((m) => m[1] ?? '')]
}

const exact = (nom: string) => `(?<![\\p{L}\\p{N}_.])${echappe(nom)}(?![\\p{L}\\p{N}_.])`
const DECALAGE = '(?:[ \\t]*[+-]@?[ \\t]*\\d+[ \\t]*(?:jour|mois|an))?'
const INFERIEUR = '<=?[€^@.]?'
const SUPERIEUR = '>=?[€^@.]?'

/** Vrai si une assertion met une borne basse non négative écrite sur ce nom. */
const bornee = (bloc: string, nom: string) =>
  new RegExp(`${exact(nom)}\\s*${SUPERIEUR}\\s*(?![=\\s-])`, 'u').test(bloc) ||
  new RegExp(`(?<!-)${INFERIEUR}\\s*${exact(nom)}`, 'u').test(bloc)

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
  const { parNom, types } = champs(blocks.join('\n'))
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
      const compose = types.get(type.replace(/^optionnel de /, ''))
      const contenus = compose
        ? [
            ...sansCommentaires(compose).matchAll(
              /^[ \t]*(?:--|donnée[ \t]+(\S+))[^\n]*?[ \t]contenu[ \t]+(.+?)[ \t]*$/gm,
            ),
          ]
        : []
      const champsDuType = (motif: RegExp) =>
        contenus.filter((m) => m[1] && motif.test(m[2] ?? '')).map((m) => m[1] ?? '')
      const porte = (motif: RegExp) => motif.test(type) || contenus.some((m) => motif.test(m[2] ?? ''))
      if (porte(QUANTITE)) {
        const ok = assertions.some((b) => alias(b, nom, champsDuType(QUANTITE)).some((n) => bornee(b, n)))
        if (!ok && !admis('Valeur négative admise', nom))
          problemes.push(
            `${nomDuChamp} : « ${nom} » accepte une valeur négative : ajouter une assertion (>= 0), ou un commentaire « # Valeur négative admise : ${nom} — raison ».`,
          )
      }
      if (porte(DATE) && !EVALUATION.test(nom)) {
        const ok = regles.some((b) =>
          alias(b, nom, champsDuType(DATE)).some(
            (n) => compareeALaDateDeReponse(b, n) || anterieure(assertions, n),
          ),
        )
        if (!ok && !anterieure(assertions, nom) && !admis('Date à venir admise', nom))
          problemes.push(
            `${nomDuChamp} : « ${nom} » peut être postérieure à la date d'évaluation sans que rien ne le voie : la comparer à date_d_application, ou écrire « # Date à venir admise : ${nom} — raison ».`,
          )
      }
    }
  }
  return problemes
}
