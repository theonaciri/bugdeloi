/**
 * Lecture d'une traduction pour l'audit : texte cité, déclarations, règles et essais, avec les numéros de ligne.
 * Lecture ligne à ligne des conventions du corpus (docs/agents/corpus.md, §7), sans compilateur Catala.
 */

export interface Ligne {
  /** Numéro dans le fichier, à partir de 1. */
  n: number
  /** Ligne d'origine. */
  brut: string
  /** Ligne sans commentaire. */
  code: string
  /** Champ d'application de la règle. */
  champ?: string
  /** Vrai sous un corps ouvert par « sous condition » : ce qui suit ne vaut pas toujours. */
  conditionnel?: boolean
}

export interface Champ {
  nom: string
  ligne: number
  entrees: { nom: string; type: string; ligne: number }[]
  resultats: { nom: string; type: string; ligne: number }[]
}

export interface Definition {
  /** Variable définie, avec son éventuel chemin (`cas.entrée`). */
  nom: string
  champ: string
  ligne: number
  /** Code sans commentaire, condition comprise. */
  code: string
}

export interface Traduction {
  textes: { article: string; legiarti: string; ligne: number; texte: string }[]
  champs: Champ[]
  /** Corps des champs d'application, hors essais. Un champ peut en avoir plusieurs, sous des titres différents. */
  corps: { nom: string; ligne: number }[]
  /** Appels d'un champ d'application par un autre, hors essais. */
  appels: { de: string; vers: string }[]
  /** Énumérations et leurs variantes. */
  enumerations: Map<string, string[]>
  /** Code des règles : champs d'application hors essais, assertions et fonctions comprises. */
  regles: Ligne[]
  definitions: Definition[]
  essais: Ligne[]
  prose: Ligne[]
  /** Identifiants d'interface cités : « Interface `Nom@vN` ». */
  interfaces: string[]
}

const TITRE = /^#{1,6}\s+(.*)\|(LEGIARTI\d{12})\s*$/

/** Retire un commentaire `#…`, sauf l'attribut `#[test]`. Catala n'a pas de chaîne de caractères. */
export const sansCommentaire = (ligne: string) => ligne.replace(/#(?!\[).*$/, '').trimEnd()

export function lire(source: string): Traduction {
  const lignes = source.replaceAll('\r\n', '\n').split('\n')
  const t: Traduction = {
    textes: [],
    champs: [],
    corps: [],
    appels: [],
    enumerations: new Map(),
    regles: [],
    definitions: [],
    essais: [],
    prose: [],
    interfaces: [],
  }
  const champsEssai = new Set<string>()
  let bloc = false
  let attributTest = false
  let mode: 'rien' | 'declaration' | 'enumeration' | 'champ' | 'regle' | 'essai' = 'rien'
  let champ: Champ | null = null
  let nomChamp = ''
  let conditionnel = false
  let definition: Definition | null = null
  let enumeration: string[] = []
  let texte: Traduction['textes'][number] | null = null

  lignes.forEach((brut, i) => {
    const n = i + 1
    if (/^```/.test(brut)) {
      bloc = !bloc && /^```catala(-metadata)?[ \t]*$/.test(brut)
      mode = 'rien'
      definition = null
      return
    }
    if (!bloc) {
      const titre = TITRE.exec(brut)
      if (titre) {
        texte = { article: (titre[1] ?? '').trim(), legiarti: titre[2] ?? '', ligne: n, texte: '' }
        t.textes.push(texte)
        return
      }
      for (const m of brut.matchAll(/Interface `([^`]+@v\d+)`/g)) if (m[1]) t.interfaces.push(m[1])
      // Le texte officiel précède l'annonce d'interface ; la suite est de la prose de traduction.
      if (/^\s*(?:Cite )?Interface `/.test(brut)) texte = null
      if (texte) texte.texte += `${brut}\n`
      t.prose.push({ n, brut, code: brut })
      return
    }
    const code = sansCommentaire(brut)
    const ligne = { n, brut, code }
    if (/^\s*#\[test\]/.test(code)) {
      attributTest = true
      return
    }
    const decl = /^déclaration\s+(structure|énumération|champ d'application)?\s*([^\s:]+)/.exec(code)
    const corps = /^champ d'application\s+([^\s:]+)/.exec(code)
    if (decl) {
      definition = null
      champ = null
      const nom = decl[2] ?? ''
      if (decl[1] === "champ d'application") {
        if (attributTest || nom.startsWith('Test')) {
          champsEssai.add(nom)
          mode = 'essai'
        } else {
          champ = { nom, ligne: n, entrees: [], resultats: [] }
          t.champs.push(champ)
          mode = 'champ'
        }
      } else if (decl[1] === 'énumération') {
        enumeration = []
        t.enumerations.set(nom, enumeration)
        mode = 'enumeration'
      } else mode = decl[1] ? 'declaration' : 'regle'
      attributTest = false
    } else if (corps) {
      definition = null
      nomChamp = corps[1] ?? ''
      mode = champsEssai.has(nomChamp) || nomChamp.startsWith('Test') ? 'essai' : 'regle'
      // Un en-tête sans deux-points se poursuit à la ligne suivante, où seule une condition peut venir.
      conditionnel = !/^champ d'application\s+[^\s:]+\s*:/.test(code)
      if (mode === 'regle') t.corps.push({ nom: nomChamp, ligne: n })
      return
    }
    if (mode === 'champ' && champ) {
      const sousChamp = /^\s+(?:résultat\s+)?\S+\s+champ d'application\s+([^\s:]+)/.exec(code)?.[1]
      if (sousChamp) t.appels.push({ de: champ.nom, vers: sousChamp })
      const v = /^\s+(entrée(?:\s+résultat)?|contexte|résultat)\s+(\S+)\s+contenu\s+(.+)$/.exec(code)
      if (v?.[2] && v[3]) {
        const variable = { nom: v[2], type: v[3].trim(), ligne: n }
        ;(v[1] === 'résultat' ? champ.resultats : champ.entrees).push(variable)
      }
    } else if (mode === 'enumeration') {
      const variante = /^\s*--\s+([^\s]+)/.exec(code)?.[1]
      if (variante) enumeration.push(variante)
    } else if (mode === 'essai') t.essais.push(ligne)
    else if (mode === 'regle') {
      t.regles.push({ ...ligne, champ: nomChamp, ...(conditionnel ? { conditionnel } : {}) })
      for (const m of code.matchAll(/résultat\s+de\s+([\p{L}\p{N}_.]+)/gu))
        if (m[1]) t.appels.push({ de: nomChamp, vers: m[1] })
      const def = /^\s*(?:définition|règle)\s+(\S+)/.exec(code)
      if (def?.[1]) {
        definition = { nom: def[1], champ: nomChamp, ligne: n, code }
        t.definitions.push(definition)
      } else if (/^\s*(assertion|étiquette|exception)\b/.test(code)) definition = null
      else if (definition) definition.code += `\n${code}`
    }
  })
  for (const x of t.textes) x.texte = x.texte.trim()
  return t
}

/** Code des règles d'un bloc, en une chaîne. */
export const codeRegles = (t: Traduction) => t.regles.map((l) => l.code).join('\n')

export const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Vrai si l'identifiant figure dans le code comme un mot entier. */
export const contient = (code: string, nom: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_'])${echapper(nom)}(?![\\p{L}\\p{N}_'])`, 'u').test(code)
