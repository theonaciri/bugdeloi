import type { Declaration } from './traduction.ts'

export interface Invariant {
  entree: string
  sens: '>= 0' | '> 0' | '<=' | 'unique' | 'référence'
  cible?: string
  champs: string[]
  citation: string
}

/** Grammaire volontairement limitée aux prescriptions de l'interface. */
export function extraireInvariants(fiche: string, d: Declaration) {
  const resultat = new Map<string, Invariant>()
  const entrees = new Map(d.entrees.map((e) => [e.nom, e.type]))
  const prose = (fiche.split(/^##\s+Interface[^\n]*\n/im)[1]?.split(/^##\s+/m)[0] ?? fiche).replace(
    /```[\s\S]*?```/g,
    '',
  )
  // Si le contrat décrit la réponse hors domaine, l'appel doit rester possible.
  if (
    /(?:négati[fv]|hors (?:borne|domaine)|inférieur à zéro)[^.\n]{0,160}(?:donne|produit|renvoie|retourne|conduit à|vaut|→|représenté comme une entrée invalide)/iu.test(
      prose,
    )
  )
    return []
  function champsListe(nom: string) {
    const type = entrees.get(nom)
    if (!type?.startsWith('liste de ')) return []
    const bloc = d.types.split(`déclaration structure ${type.slice(9)}:`)[1]?.split(/^\S/m)[0] ?? ''
    return [...bloc.matchAll(/donnée (\S+) contenu entier/g)].map((m) => m[1] ?? '')
  }
  for (const citation of prose.split(/\n|(?<=[.!?])\s+/).map((s) => s.trim())) {
    if (
      !citation ||
      citation.length > 1200 ||
      /#|^>|^\||\b(?:si|sinon|lorsque|exemple|aucune|sauf|facultative)\b|ne doit pas être|pas nécessairement|peut être|par exemple/i.test(
        citation,
      )
    )
      continue
    function ajouter(entree: string, sens: Invariant['sens'], champs: string[] = [], cible?: string) {
      const type = entrees.get(entree)
      if (!type || (cible && !entrees.has(cible))) return
      if (![entree, ...champs, ...(cible ? [cible] : [])].every((n) => /^[\p{L}\d_]+$/u.test(n))) return
      if (champs.length) {
        const structure = type.replace(/^liste de /, '')
        const bloc = d.types.split(`déclaration structure ${structure}:`)[1]?.split(/^\S/m)[0]
        if (!bloc || !champs.every((c) => bloc.includes(`donnée ${c} contenu `))) return
      } else if (sens === '<=') {
        if (!type.endsWith('date') || !entrees.get(cible ?? '')?.endsWith('date')) return
      } else if (sens === 'unique') {
        if (!type.startsWith('liste de ')) return
      } else if (!/^(optionnel de )?(entier|argent|décimal)$/.test(type)) return
      resultat.set(JSON.stringify([entree, sens, champs, cible]), { entree, sens, champs, cible, citation })
    }
    const s = citation.replaceAll('`', '')
    for (const m of citation.matchAll(
      /`([\p{L}\d_]+)` \((?:argent|entier|décimal),? (strictement positif|positif ou nul)/gu,
    ))
      ajouter(m[1] ?? '', m[2] === 'strictement positif' ? '> 0' : '>= 0')
    const liste = /(?:La liste |^- )`([^\x60]+)`[^;]*identifiant (?:unique|\(?présent une seule fois)/.exec(
      citation,
    )
    if (liste) ajouter(liste[1] ?? '', 'unique')
    const tous = /les (deux|trois) montants sont (?:positifs ou nuls|supposés non négatifs)/i.exec(s)
    const montants = d.entrees.filter((e) => e.type === 'argent')
    if (tous && montants.length === (tous[1] === 'deux' ? 2 : 3))
      for (const e of montants) ajouter(e.nom, '>= 0')
    const notice = /^-?\s*`([^`]+)`\s*(?:\(|:|est )/.exec(citation)
    if (
      notice?.[1] &&
      !/peut|résultat|sortie|selon|lorsqu|jamais|à qualifier|n'est pas|n’est pas|inférieur/i.test(s)
    ) {
      const qualification =
        /^(?:[^;=`]|\x60(?:entier|argent|décimal)\x60){0,350}?(strictement positi[fv]e?|positi[fv]e? ou nul(le)?|non négati[fv]e?|>= 0|≥ 0)(?![\d,]\d)/i.exec(
          citation.slice(citation.indexOf(notice[1]) + notice[1].length + 1),
        )
      if (qualification) ajouter(notice[1], qualification[1]?.startsWith('strict') ? '> 0' : '>= 0')
    }
    for (const groupe of citation.matchAll(
      /((?:`[\p{L}\d_]+`(?:, | et ))+`[\p{L}\d_]+`)(?: sont| \((?:entiers|argent),) positifs ou nuls/gu,
    )) {
      for (const nom of groupe[1]?.matchAll(/`([^`]+)`/g) ?? []) ajouter(nom[1] ?? '', '>= 0')
    }
    for (const m of s.matchAll(
      /(?<![\p{L}\d_.])(?:0\s*(<=|≤|<)\s*([\p{L}\d_]+)(?![\p{L}\d_]|\.[\p{L}_])|([\p{L}\d_]+)\s*(>=|≥|>)\s*0(?!\d|[.,]\d))/gu,
    )) {
      if (
        !/assertion|concordance|cohérence|positif|non négatif|^[- *]*[\p{L}\d_]+\s*(?:>=|≥)|^[- *]*0\s*(?:<=|≤)/iu.test(
          s,
        )
      )
        continue
      ajouter(m[2] ?? m[3] ?? '', ['<', '>'].includes(m[1] ?? m[4] ?? '') ? '> 0' : '>= 0')
    }
    for (const m of citation.matchAll(
      /`([^'` ]+)`\s*(?:(?:est|doit être) |\((?:`[^`]+`, )?)(strictement positif, diviseur|positi[fv]e? ou nul(le)?)/gu,
    ))
      ajouter(m[1] ?? '', m[2]?.startsWith('strict') ? '> 0' : '>= 0')
    // Deux groupes nominaux, chacun avec un mot distinctif dans un seul montant déclaré.
    const paire = /^(?:Le|La|Les) ([\p{L} ]+) et (?:le|la|les) ([\p{L} ]+) sont positifs ou nuls/gu.exec(s)
    if (paire) {
      const candidats = paire
        .slice(1)
        .map((groupe) =>
          d.entrees.filter(
            (e) =>
              /^(?:optionnel de )?argent$/.test(e.type) &&
              groupe.split(' ').some((mot) => mot.length >= 5 && e.nom.split('_').includes(mot)),
          ),
        )
      const [a, b] = candidats
      if (a?.length === 1 && b?.length === 1 && a[0] && b[0] && a[0] !== b[0]) {
        ajouter(a[0].nom, '>= 0')
        ajouter(b[0].nom, '>= 0')
      }
    }
    for (const m of s.matchAll(/([\p{L}\d_]+) n['’]est pas postérieure à ([\p{L}\d_]+)/gu))
      ajouter(m[1] ?? '', '<=', [], m[2])
    for (const m of s.matchAll(/les identifiants de (\S+) sont uniques/gi)) {
      const nom = m[1] ?? ''
      const champs = champsListe(nom)
      const ids = champs.filter((c) => c.startsWith('identifiant'))
      if (ids.length === 1) ajouter(nom, 'unique', ids)
      if (s.includes('leurs effectifs et élus non syndicaux sont positifs ou nuls')) {
        for (const c of champs)
          if (/^effectifs?$/.test(c) || /élus.*non.*syndica/.test(c)) ajouter(nom, '>= 0', [c])
      }
    }
    for (const m of s.matchAll(/chaque (\S+) de (\S+) figure dans ([\p{L}\d_]+)/gu)) {
      const nom = m[2] ?? ''
      ajouter(nom, 'référence', [m[1] ?? ''], m[3])
      const ids = champsListe(nom).filter((c) => c.startsWith('identifiant'))
      if (s.includes('chaque couple est unique') && ids.length === 2) ajouter(nom, 'unique', ids)
      for (const champ of s.matchAll(/chaque (\S+) est positif ou nul/gu))
        ajouter(nom, '>= 0', [champ[1] ?? ''])
    }
  }
  return [...resultat.values()]
}

export function assertionsPrincipales(blocs: string[], scope: string) {
  return blocs.flatMap((b) =>
    b
      .replace(/#.*/g, '')
      .split(/^champ d'application\s+/m)
      .slice(1)
      .flatMap((part) => {
        if (part.split(':')[0]?.trim() !== scope) return []
        const corps = part.slice(part.indexOf(':') + 1).split(/^\S/m)[0] ?? ''
        return [
          ...corps.matchAll(
            /^\s*assertion\s+([\s\S]*?)(?=^\s*(?:définition|assertion|règle|étiquette|exception)\s+|(?![\s\S]))/gm,
          ),
        ].map((m) => m[1] ?? '')
      }),
  )
}

export function invariantsManquants(invariants: Invariant[], assertions: string[]) {
  return invariants.filter(
    ({ entree, sens, cible, champs }) =>
      !assertions.some((condition) => {
        const code = condition.replace(/#.*/g, '').replace(/\s+/g, ' ').trim()
        const mots: string[] = code.match(/[\p{L}\d_]+/gu) ?? []
        if (
          !mots.includes(entree) ||
          !champs.every((c) => mots.includes(c)) ||
          (cible && !mots.includes(cible))
        )
          return false
        if (sens === 'unique')
          return (
            /(?:nombre de|somme|comptage|taille|distinct|unique|≠|!=)/.test(code) &&
            /(?:=|≠|distinct|unique)/.test(code)
          )
        if (sens === 'référence') return /existe|appartient|contient/.test(code)
        if (/\b(?:non|ou|si)\b/.test(code)) return false
        const variable = champs.at(-1) ?? entree
        const liaison = new RegExp(
          'selon ' +
            entree +
            ' sous forme (?:(?!-- Présent).)*-- Présent contenu ([^ ]+) *: *([^:]*?)(?:--|$)',
        ).exec(code)
        const x = liaison?.[1] ?? variable
        if (!/^[\p{L}\d_]+$/u.test(x)) return false
        const expr = liaison?.[2] ?? code
        const gauche = sens.split(' ')[0]
        const droite = sens === '<=' ? '>=' : sens === '> 0' ? '<' : '<='
        const y = cible ?? '0(?:,0+)?(?: *€)?'
        return new RegExp(
          '(?:^|[ (.]|:)' +
            x +
            ' *' +
            gauche +
            ' *' +
            y +
            '(?= *[)]| et | *$)|(?:^|[ (]|:)' +
            y +
            ' *' +
            droite +
            ' *(?:[\\p{L}\\d_]+\\.)?' +
            x +
            '(?= *[)]| et | *$)',
          'u',
        ).test(expr)
      }),
  )
}

export function messageInvariant(i: Invariant) {
  return `Contrainte manquante pour ${[i.entree, ...i.champs].join('.')} (${i.sens} ${i.cible ?? ''}). Ajoute "assertions": [{"condition":"<expression booléenne sur les entrées>", "citation":${JSON.stringify(i.citation)}}].`
}
