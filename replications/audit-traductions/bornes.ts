/**
 * Bornes de version qu'une traduction asserte pour un article, lues sans compilateur Catala.
 *
 * Seule compte une assertion entière `date_d_application <op> |AAAA-MM-JJ|`, seule ou jointe à d'autres par `et`, dans un
 * champ d'application (hors essais) qui déclare l'entrée `date_d_application`. Une comparaison dans une définition, sur
 * une autre variable ou sous condition n'est pas une borne de version. Dans un module de plusieurs articles, seules
 * comptent les assertions placées sous le titre de l'article.
 */
import type { Ligne, Traduction } from './lecture.ts'

export interface Bornes {
  /** Premier jour admis, ou vide. */
  debut: string
  /** Premier jour refusé (fin exclue), ou vide. */
  fin: string
  /** Pourquoi une borne n'a pas pu être lue, ou vide. */
  reserve: string
}

const ENTREE = 'date_d_application'
const INSTRUCTION =
  /^\s*(?:assertion|définition|règle|étiquette|exception|champ|déclaration|date|variation)\b/
const ATOME = /^\(*\s*([\p{L}\p{N}_.]+)\s*(>=|>|<=|<)\s*\|(\d{4}-\d{2}-\d{2})\|\s*\)*$/u

/** `<= |J|` refuse à partir du lendemain, `> |J|` admet à partir du lendemain. */
const lendemain = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** Assertions des règles, chacune en une chaîne, avec sa première ligne et son champ. */
function assertions(regles: Ligne[]): { ligne: number; champ: string; code: string }[] {
  const lues: { ligne: number; champ: string; code: string }[] = []
  let ouverte = false
  for (const { n, code, champ = '' } of regles) {
    const derniere = lues.at(-1)
    if (/^\s*assertion\b/.test(code)) {
      ouverte = true
      lues.push({ ligne: n, champ, code: code.replace(/^\s*assertion\b/, '') })
    } else if (INSTRUCTION.test(code) || derniere?.champ !== champ) ouverte = false
    else if (ouverte) derniere.code += ` ${code}`
  }
  return lues
}

export function bornesDe(t: Traduction, legiarti: string): Bornes {
  const rang = t.textes.findIndex((x) => x.legiarti === legiarti)
  const seul = t.textes.length === 1
  const de = seul ? 0 : (t.textes[rang]?.ligne ?? Number.POSITIVE_INFINITY)
  const a = seul ? Number.POSITIVE_INFINITY : (t.textes[rang + 1]?.ligne ?? Number.POSITIVE_INFINITY)
  const dates = t.champs.filter((c) => c.entrees.some((e) => e.nom === ENTREE)).map((c) => c.nom)
  const parChamp = new Map<string, { debut: string; fin: string }>()
  const autres = new Set<string>()
  let illisible = false

  for (const { ligne, champ, code } of assertions(t.regles)) {
    if (ligne < de || ligne >= a) continue
    const atomes = code.split(/\s+et\s+/).map((x) => ATOME.exec(x.trim()))
    if (atomes.some((x) => !x) && !/\|\d{4}-\d{2}-\d{2}\|/.test(code)) continue
    if (atomes.some((x) => !x)) {
      // Une date comparée à la date d'application dans une forme non reconnue peut déplacer la période.
      if (new RegExp(`(?<![\\p{L}\\p{N}_.])${ENTREE}(?![\\p{L}\\p{N}_])`, 'u').test(code)) illisible = true
      continue
    }
    for (const atome of atomes) {
      const [, nom = '', operateur = '', date = ''] = atome ?? []
      if (nom !== ENTREE || !dates.includes(champ)) {
        autres.add(nom)
        continue
      }
      const bornes = parChamp.get(champ) ?? { debut: '', fin: '' }
      parChamp.set(champ, bornes)
      const jour = operateur === '>' || operateur === '<=' ? lendemain(date) : date
      // Plusieurs bornes s'ajoutent : la plus tardive ouvre la période, la plus précoce la ferme.
      if (operateur.startsWith('>')) {
        if (jour > bornes.debut) bornes.debut = jour
      } else if (!bornes.fin || jour < bornes.fin) bornes.fin = jour
    }
  }

  if (illisible) return { debut: '', fin: '', reserve: `assertion sur ${ENTREE} de forme non reconnue` }
  // Chaque champ d'application qui reçoit la date doit porter la même période (un seul titre par fichier) ; dans un
  // module de plusieurs articles, un champ sans assertion sous ce titre relève d'un autre article.
  const lues = seul ? dates.map((nom) => parChamp.get(nom) ?? { debut: '', fin: '' }) : [...parChamp.values()]
  const premiere = lues[0] ?? { debut: '', fin: '' }
  if (lues.some((b) => b.debut !== premiere.debut || b.fin !== premiere.fin))
    return { debut: '', fin: '', reserve: 'champs d’application aux périodes différentes' }
  const reserve =
    premiere.debut && premiere.fin
      ? ''
      : autres.size
        ? `borne portée par ${[...autres].sort().join(', ')}, pas par ${ENTREE}`
        : ''
  return { ...premiere, reserve }
}
