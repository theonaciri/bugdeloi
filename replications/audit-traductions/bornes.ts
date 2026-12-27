/**
 * Bornes de version qu'une traduction asserte pour un article, lues sans compilateur Catala.
 *
 * Seule compte une assertion entière `date_d_application <op> |AAAA-MM-JJ|`, seule ou jointe à d'autres par `et`, dans un
 * champ d'application (hors essais) qui déclare l'entrée `date_d_application`. Une comparaison dans une définition, sur
 * une autre variable ou sous condition n'est pas une borne de version.
 *
 * Tous les champs qui répondent pour l'article doivent porter la même période, sans quoi l'un d'eux répond hors version.
 * Dans un module de plusieurs articles, ce sont ceux dont la déclaration ou un corps est sous son titre, et ceux qui ne
 * sont sous aucun titre. Un champ qui ne reçoit pas la date est borné par ceux qui l'appellent, ou par rien. Une borne
 * écrite sous un autre titre peut être celle de l'autre article : rien n'est alors établi.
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
interface Assertion {
  ligne: number
  champ: string
  code: string
  conditionnel: boolean
}
function assertions(regles: Ligne[]): Assertion[] {
  const lues: Assertion[] = []
  let ouverte = false
  for (const { n, code, champ = '', conditionnel = false } of regles) {
    const derniere = lues.at(-1)
    if (/^\s*assertion\b/.test(code)) {
      ouverte = true
      lues.push({ ligne: n, champ, code: code.replace(/^\s*assertion\b/, ''), conditionnel })
    } else if (INSTRUCTION.test(code) || derniere?.champ !== champ) ouverte = false
    else if (ouverte) derniere.code += ` ${code}`
  }
  return lues
}

/** Champs qui répondent pour l'article dont le titre couvre les lignes `dedans`. */
function porteurs(
  t: Traduction,
  dedans: (ligne: number) => boolean,
  date: (nom: string) => boolean,
): Set<string> {
  const debutDesTitres = t.textes[0]?.ligne ?? 0
  const lieux = Map.groupBy([...t.champs, ...t.corps], (c) => c.nom)
  const directs = [...lieux].flatMap(([nom, l]) => {
    const sousTitre = l.filter((c) => c.ligne >= debutDesTitres)
    return !sousTitre.length || l.some((c) => dedans(c.ligne)) ? [nom] : []
  })
  const retenus = new Set<string>()
  const vus = new Set<string>()
  const suivre = (nom: string) => {
    if (vus.has(nom)) return
    vus.add(nom)
    const appelants = date(nom) ? [] : t.appels.filter((x) => x.vers === nom && x.de !== nom)
    if (!appelants.length) retenus.add(nom)
    for (const x of appelants) suivre(x.de)
  }
  for (const nom of directs) suivre(nom)
  return retenus
}

export function bornesDe(t: Traduction, legiarti: string): Bornes {
  const rien = (reserve: string): Bornes => ({ debut: '', fin: '', reserve })
  const seul = new Set(t.textes.map((x) => x.legiarti)).size === 1
  const dedans = (ligne: number) => seul || t.textes.findLast((x) => x.ligne <= ligne)?.legiarti === legiarti
  if (!t.textes.some((x) => x.legiarti === legiarti)) return rien('')
  const dates = new Set(t.champs.filter((c) => c.entrees.some((e) => e.nom === ENTREE)).map((c) => c.nom))
  const concernes = porteurs(t, dedans, (nom) => dates.has(nom))
  const parChamp = new Map([...concernes].map((nom) => [nom, { debut: '', fin: '' }]))
  const autres = new Set<string>()
  let ailleurs = false

  for (const { ligne, champ, code, conditionnel } of assertions(t.regles)) {
    const ici = dedans(ligne)
    const bornes = parChamp.get(champ)
    if (!ici && !bornes) continue
    const atomes = code.split(/\s+et\s+/).map((x) => ATOME.exec(x.trim()))
    const surLaDate = new RegExp(`(?<![\\p{L}\\p{N}_.])${ENTREE}(?![\\p{L}\\p{N}_])`, 'u').test(code)
    if (atomes.some((x) => !x) || (conditionnel && surLaDate)) {
      // Une date comparée à la date d'application dans une forme non reconnue peut déplacer la période.
      if (surLaDate && /\|\d{4}-\d{2}-\d{2}\|/.test(code))
        return rien(`assertion sur ${ENTREE} de forme non reconnue`)
      continue
    }
    for (const atome of atomes) {
      const [, nom = '', operateur = '', date = ''] = atome ?? []
      if (nom !== ENTREE || !dates.has(champ)) {
        if (ici) autres.add(nom)
        continue
      }
      if (!bornes) continue
      if (!ici) ailleurs = true
      const jour = operateur === '>' || operateur === '<=' ? lendemain(date) : date
      // Plusieurs bornes s'ajoutent : la plus tardive ouvre la période, la plus précoce la ferme.
      if (operateur.startsWith('>')) {
        if (jour > bornes.debut) bornes.debut = jour
      } else if (!bornes.fin || jour < bornes.fin) bornes.fin = jour
    }
  }

  if (ailleurs) return rien('borne écrite sous le titre d’un autre article')
  const lues = [...parChamp]
  const premiere = lues[0]?.[1] ?? { debut: '', fin: '' }
  const sansBorne = lues.filter(([, b]) => !b.debut && !b.fin).map(([nom]) => nom)
  if (sansBorne.length && sansBorne.length < lues.length)
    return rien(`${sansBorne.sort().join(', ')} répond sans borne de version`)
  if (lues.some(([, b]) => b.debut !== premiere.debut || b.fin !== premiere.fin))
    return rien('champs d’application aux périodes différentes')
  const reserve =
    premiere.debut && premiere.fin
      ? ''
      : autres.size
        ? `borne portée par ${[...autres].sort().join(', ')}, pas par ${ENTREE}`
        : ''
  return { ...premiere, reserve }
}
