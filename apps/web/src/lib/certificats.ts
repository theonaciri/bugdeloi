/** Certificats du noyau, mis en mots pour le site. Méthode : docs/NOYAU.md. */
import type { Primitive } from '@bugdeloi/noyau'

export interface FicheCertificat {
  legiarti: string
  num: string
  code: string
  statut: 'certifié' | 'hypothèse'
  /** Ce que le programme calcule, une phrase par règle. */
  resumes: string[]
  perimetre: string[]
  /** Énoncés prouvés, sans répétition, avec leur nombre. */
  enonces: { texte: string; nombre: number }[]
  /** Obligations établies par le solveur. Zéro : l'article ne fait que fixer des valeurs. */
  preuves: number
  validite: { debut: string; fin: string | null }
  dependances: { num: string; legiarti: string }[]
  /**
   * Ce que les preuves couvrent. `règles` : les règles dont le programme est engendré, contre le sens fixé pour chaque primitive. `propriétés` : la règle de départage d'une élection, dont
   * le programme n'est contrôlé que par des essais. `transcription` : aucune règle, donc aucune preuve.
   */
  nature: 'règles' | 'propriétés' | 'transcription'
  /** Raison pour laquelle le certificat ne vaut plus. `null` : il vaut. */
  perime: string | null
}

/** Ce que la fiche peut affirmer, sans dépasser docs/NOYAU.md. */
export function garantie(f: Pick<FicheCertificat, 'nature' | 'preuves'>): string {
  const n = `${f.preuves} preuve${f.preuves > 1 ? 's' : ''}`
  if (f.nature === 'transcription') return 'Valeur transcrite, sans règle à prouver'
  if (f.nature === 'propriétés')
    return `${n} sur la règle de départage ; le programme est contrôlé par des essais`
  return `${n} sur les règles, données manquantes comprises`
}

/** « en cas d’urgence », « en cas de force majeure ». */
export const enCasDe = (circonstance: string): string =>
  `en cas ${/^[aeiouyhàâéèêîôû]/i.test(circonstance) ? 'd’' : 'de '}${circonstance}`

export interface BilanNoyau {
  examines_le: string
  articles: number
  certifies: number
  abstentions: Record<string, number>
  presque: { legiarti: string; num: string; motif: string; detail: string }[]
}

/** Comment les articles certifiés se répartissent selon ce que le solveur a établi. */
export function repartition(
  fiches: Pick<FicheCertificat, 'nature'>[],
): Record<FicheCertificat['nature'], number> {
  const n = { règles: 0, propriétés: 0, transcription: 0 }
  for (const f of fiches) n[f.nature]++
  return n
}

/** Part à deux chiffres significatifs : un taux très faible ne doit pas être arrondi vers le haut. */
export function part(nombre: number, total: number): string | null {
  if (total <= 0) return null
  return new Intl.NumberFormat('fr-FR', { style: 'percent', maximumSignificantDigits: 2 }).format(
    nombre / total,
  )
}

/** Défaut trouvé après fusion dans un certificat publié (docs/noyau-defauts.json). */
export interface Defaut {
  date: string
  legiarti: string
  constat: string
  /** Numéro de la PR qui corrige. */
  correctif: number
  /** Test qui empêche le retour du défaut. */
  test: string
}

const texte = (v: unknown) => typeof v === 'string' && v.trim() !== ''
const CHAMPS: Record<keyof Defaut, (v: unknown) => boolean> = {
  date: (v) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
    const jour = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(jour.getTime()) && jour.toISOString().startsWith(v)
  },
  legiarti: (v) => typeof v === 'string' && /^LEGIARTI\d{12}$/.test(v),
  constat: texte,
  correctif: (v) => Number.isInteger(v) && (v as number) > 0,
  test: texte,
}

/** Refuse tout écart au schéma : un fichier mal écrit ne doit pas s'afficher comme « 0 relevé ». */
export function lireDefauts(json: unknown): Defaut[] {
  if (!Array.isArray(json)) throw new Error('noyau-defauts : une liste est attendue')
  return json.map((d, i) => {
    const e = (d ?? {}) as Record<string, unknown>
    const faux = [
      ...Object.entries(CHAMPS).flatMap(([champ, valide]) => (valide(e[champ]) ? [] : [champ])),
      ...Object.keys(e).filter((champ) => !(champ in CHAMPS)),
    ]
    if (faux.length) throw new Error(`noyau-defauts, entrée ${i + 1} : ${faux.join(', ')}`)
    return e as unknown as Defaut
  })
}

export const MOTIFS: Record<string, string> = {
  phrase_non_reconnue: 'Une phrase n’a pas encore de forme dans la grammaire',
  note_a_lire: 'LEGI joint une note, qui peut changer l’application du texte',
  mot_hors_lexique: 'Un mot n’a pas encore été admis dans le vocabulaire',
  contraintes_multiples: 'La même grandeur est réglée deux fois',
  unite_non_prise_en_charge: 'Le délai est trop court pour être compté en jours entiers',
  designation_conditionnelle: 'Une condition se cache dans un groupe de mots',
  grandeur_absente_du_renvoi: 'Le passage visé n’emploie pas le mot attendu',
  renvoi_non_resolu: 'Un renvoi ne mène à aucun passage applicable',
  renvoi_non_lu: 'Un renvoi n’a pas été compris',
  unite_incompatible: 'L’unité ne correspond pas à la grandeur',
  aucune_regle: 'Le texte ne pose aucune règle de calcul',
  preuve_refusee: 'Une preuve a échoué',
}
export const motif = (code: string): string => MOTIFS[code] ?? 'Autre motif'

const UNITES: Record<string, string> = {
  jour: 'jour',
  mois: 'mois',
  an: 'an',
  heure: 'heure',
  point: 'point',
  unité: '',
}
export function mesure(m: { valeur: number; unite: string }): string {
  const nombre = (x: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 }).format(x)
  if (m.unite === 'centime') return `${nombre(m.valeur / 100)} €`
  if (m.unite === 'millionième') return `${nombre(m.valeur / 10_000)} %`
  const nom = UNITES[m.unite] ?? m.unite
  return `${nombre(m.valeur)} ${nom}${nom && nom !== 'mois' && m.valeur > 1 ? 's' : ''}`.trim()
}

export function resumer(p: Primitive): string | null {
  switch (p.genre) {
    case 'valeur_fixée':
      return `${p.objet.texte} : ${mesure(p.mesure)}.`
    case 'limite':
      return `${p.objet.texte} : ${p.sens === 'maximum' ? 'au plus' : 'au moins'} ${mesure(p.mesure)}.`
    case 'délai':
      return `${p.acte.texte} : dans les ${mesure(p.mesure)}, départ : ${p.depart.texte}${p.exception ? `, ou ${mesure(p.exception.mesure)} ${enCasDe(p.exception.circonstance.texte)}` : ''}.`
    case 'autorisation':
      return `${p.acte.texte} : permis${p.circonstance ? ` ${enCasDe(p.circonstance.texte)}` : ''}, après ${p.prealables.map((x) => x.texte).join(' et après ')}.`
    case 'élection':
      return 'Résultat d’un tour de scrutin : majorité absolue, puis relative au troisième tour, puis bénéfice de l’âge.'
    case 'sans_calcul':
      return null
  }
}
