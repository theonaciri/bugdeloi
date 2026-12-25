/**
 * Certificat : ce qui a été démontré, sur quel texte, avec quels outils et dans quelles limites. Il se recalcule en entier
 * depuis les textes épinglés, sans base ni réseau. Un octet de différence, et il ne vaut plus rien.
 */
import { legalTextHash, normalizeLegalText, sha256Hex } from '../../core/src/legi.ts'
import { type ArticleSource, constante, ecrireCatala } from './catala.ts'
import { reconnaitre, renvois } from './grammaire.ts'
import type { Abstention, Mesure, Primitive, Renvoi, Representation } from './ir.ts'
import { ecrireMots, lireMesure } from './nombres.ts'
import { obligations } from './preuves.ts'
import { programmer } from './semantique.ts'
import { EFFORT, prouver, SOLVEUR } from './solveur.ts'
import { localiser } from './subdivision.ts'

export const FORMAT = 1

/** Article tel qu'épinglé : un alinéa par ligne. L'empreinte est celle de LEGI, calculée sur le texte normalisé. */
export interface TexteEpingle {
  legiarti: string
  num: string
  code: string
  date_debut: string
  date_fin: string | null
  text_sha256: string
  /** LEGI joint une note à cette version. L'article certifié n'en a jamais ; un article visé peut en avoir une, non lue. */
  note: boolean
  alineas: string[]
}

export interface Dependance {
  /** Passage que le renvoi désigne dans la version épinglée. */
  passage_vise: string
  /** Mots exacts du renvoi. */
  renvoi: string
  note: boolean
  num: string
  code: string
  legiarti: string
  text_sha256: string
  date_debut: string
  date_fin: string | null
}

export interface Certificat {
  format: number
  /** Une proposition d'agent, même entièrement prouvée, reste une hypothèse : son lien avec le texte n'est pas établi. */
  statut: 'certifié' | 'hypothèse'
  article: Omit<TexteEpingle, 'alineas' | 'note'>
  dependances: Dependance[]
  /** Période où l'article et tous ses renvois gardent la version épinglée. */
  validite: { debut: string; fin: string | null }
  representation: Representation
  perimetre: string[]
  /**
   * `règles` : des règles ont été prouvées par le solveur. `transcription` : le texte pose seulement des valeurs, lues,
   * relues et rattachées à leur source ; il n'y a alors aucune règle à prouver.
   */
  portee: 'règles' | 'transcription'
  /** Contrôles sans solveur : constantes et renvois. */
  controles: string[]
  /** Obligations posées au solveur. */
  preuves: { obligation: string; enonce: string; reponse: string }[]
  empreintes: { representation: string; obligations: string; programme: string }
  outils: { noyau: string; solveur: string; effort: number; catala: string }
}

export type Issue =
  | { ok: true; certificat: Certificat; programme: string }
  | { ok: false; motif: Abstention | 'preuve_refusee'; detail: string }

/** Une ligne par alinéa. La normalisation, donc l'empreinte, ne change pas. */
export function alineas(html: string): string[] {
  return html
    .replace(/<br\s*\/?>|<\/?p[^>]*>|<\/?div[^>]*>|<\/li>/gi, '\n')
    .split('\n')
    .map(normalizeLegalText)
    .filter(Boolean)
}

const LIMITES: Record<Primitive['genre'], string[]> = {
  valeur_fixée: [
    "La valeur est celle que le texte attribue à la grandeur qu'il désigne. Le certificat ne dit pas à qui elle s'applique.",
  ],
  limite: [
    'La limite vaut pour la grandeur que le texte désigne. Sa mesure dans un cas réel est une donnée fournie.',
  ],
  peine: [
    'Les faits sont ceux que le texte décrit, conditions comprises. Le certificat ne dit pas s’ils sont réunis.',
    'Le noyau vérifie que les passages visés existent, pas qu’ils traitent des mêmes faits.',
    'Les peines sont celles que cette phrase prévoit, pas celles qu’un juge prononce : il peut prononcer moins. La récidive, les personnes morales, les peines complémentaires et les autres textes ne sont pas lus.',
  ],
  délai: [
    'Le délai est compté en jours de calendrier. La prorogation au premier jour ouvrable, que ce texte ne prévoit pas, n’est pas modélisée.',
    'La réponse décrit la situation à la date d’observation. Elle ne dit pas la conséquence d’un dépassement.',
  ],
  autorisation: [
    '« Non autorisé par ce texte » ne veut pas dire interdit : un autre texte peut autoriser l’acte.',
    'Les faits sont datés au jour. Si l’acte et un préalable ont la même date, leur ordre reste à établir.',
  ],
  élection: [
    'L’éligibilité des candidats, le secret du vote et la validité des bulletins sont des données fournies.',
    'L’âge est comparé par la date de naissance, au jour près.',
    'Les propriétés de la règle de départage sont prouvées. La sélection écrite en Catala est contrôlée par des essais, pas par une preuve.',
  ],
  sans_calcul: [],
}

/** Toutes les constantes d'une représentation. */
function mesures(primitives: Primitive[]): Mesure[] {
  return primitives.flatMap((p) =>
    p.genre === 'délai'
      ? [p.mesure, ...(p.exception ? [p.exception.mesure] : [])]
      : p.genre === 'peine'
        ? [p.emprisonnement, p.amende, p.classe].filter((m) => m !== null)
        : 'mesure' in p
          ? [p.mesure]
          : [],
  )
}

/**
 * Relit une constante par le chemin inverse : le nombre retenu, réécrit en lettres ou en chiffres, doit redonner les mots
 * du texte. L'écriture ne partage aucun code avec la lecture.
 */
export function relue(m: Mesure, texte: string): boolean {
  const mots = texte.slice(m.passage.debut, m.passage.fin)
  const uni = (x: string) => x.toLowerCase().replace(/[ -]+/g, ' ')
  return ecrireMots(m).some((x) => uni(x) === uni(mots))
}

/** Le littéral imprimé dans le Catala, relu depuis zéro, redonne la même constante. */
export function imprimee(m: Mesure): boolean {
  const { type, valeur } = constante(m)
  if (type === 'argent') return lireMesure(valeur, 0)?.valeur === m.valeur
  if (type === 'décimal') {
    const [entiere = '', fraction = ''] = valeur.split(',')
    return BigInt(entiere) * 1_000_000n + BigInt(fraction.padEnd(6, '0')) === BigInt(m.valeur)
  }
  return valeur === String(m.valeur)
}

/**
 * Mots que le passage visé doit employer. « Le montant mentionné à… » : ce montant. « Le taux de la contribution prévue
 * à… » : le renvoi peut porter sur la contribution, l'un des noms suffit donc.
 */
export function motsAttendus(avant: string): string[] {
  const mots = avant
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((m) => m.length > 2 && !/^(?:les|des|une|aux)$/.test(m))
  return mots.length > 1 ? mots.slice(1) : mots
}
const racine = (m: string) => m.replace(/(?:aux|al|ales|ale|es|s|e|x)$/, '')
const emploie = (texte: string, mot: string) =>
  texte
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .some((x) => racine(x) === racine(mot))

const precede = (a: string, b: string) => (a < b ? b : a)

/** Vérifie qu'un texte épinglé porte bien l'empreinte de LEGI. */
export function integre(t: TexteEpingle): boolean {
  // Un alinéa par ligne, déjà normalisé : regrouper deux alinéas déplacerait un « quatrième alinéa » sans changer l'empreinte.
  return (
    t.alineas.every((a) => a !== '' && normalizeLegalText(a) === a) &&
    legalTextHash(t.alineas.join('\n')) === t.text_sha256
  )
}

/**
 * Chaîne complète pour un article. `cible` rend la version visée par un renvoi, ou `null`. `proposition` remplace la
 * grammaire par la correspondance d'un agent : les preuves sont les mêmes, le statut non.
 */
export async function certifier(
  article: TexteEpingle,
  cible: (r: Renvoi) => TexteEpingle | null,
  outils: { noyau: string; catala: string },
  proposition?: Representation,
): Promise<Issue> {
  if (article.note) return { ok: false, motif: 'note_a_lire', detail: 'LEGI joint une note à cette version' }
  if (!integre(article)) throw new Error(`${article.legiarti} : texte différent de son empreinte LEGI`)
  const texte = normalizeLegalText(article.alineas.join('\n'))
  const lu = proposition ? { ok: true as const, representation: proposition } : reconnaitre(texte)
  if (!lu.ok) return lu
  const { representation } = lu
  if (!representation.primitives.some((p) => p.genre !== 'sans_calcul'))
    return { ok: false, motif: 'aucune_regle', detail: 'Aucune primitive' }
  const dependances: Dependance[] = []
  const cibles = new Map<number, { t: TexteEpingle; lignes: string[]; texte: string }>()
  let [debut, fin] = [article.date_debut, article.date_fin]
  for (const r of renvois(representation.primitives)) {
    const mots = texte.slice(r.passage.debut, r.passage.fin)
    const t = cible(r)
    if (!t)
      return {
        ok: false,
        motif: 'renvoi_non_resolu',
        detail: `« ${mots} » ne mène à aucune version applicable`,
      }
    if (!integre(t)) throw new Error(`${t.legiarti} : texte différent de son empreinte LEGI`)
    const lieu = localiser(r.liste ? `visé à l'article ${mots}` : mots, t.alineas)
    if (!lieu.ok)
      return {
        ok: false,
        motif: 'renvoi_non_resolu',
        detail: `« ${mots} », dans ${t.legiarti} : ${lieu.raison}`,
      }
    cibles.set(r.passage.debut, { t, lignes: lieu.lignes, texte: lieu.lignes.join(' ') })
    debut = precede(debut, t.date_debut)
    if (t.date_fin && (!fin || t.date_fin < fin)) fin = t.date_fin
    dependances.push({
      renvoi: mots,
      passage_vise: lieu.lignes.join('\n'),
      note: t.note,
      num: t.num,
      code: t.code,
      legiarti: t.legiarti,
      text_sha256: t.text_sha256,
      date_debut: t.date_debut,
      date_fin: t.date_fin,
    })
  }
  if (fin && fin <= debut)
    return {
      ok: false,
      motif: 'renvoi_non_resolu',
      detail: 'Les versions visées ne sont jamais en vigueur ensemble',
    }

  // Deux contraintes dont les renvois mènent au même passage, ou dont l'un contient l'autre, peuvent viser la même grandeur.
  // La comparaison porte sur le passage trouvé dans LEGI, donc sur aucune façon d'écrire le renvoi.
  const regles = representation.primitives.flatMap((p) =>
    p.genre === 'valeur_fixée' || p.genre === 'limite'
      ? [p.objet.renvois.flatMap((r) => cibles.get(r.passage.debut) ?? [])]
      : [],
  )
  const chevauche = (a: (typeof regles)[number], b: (typeof regles)[number]) =>
    a.some((x) => b.some((y) => x.t.legiarti === y.t.legiarti && x.lignes.some((l) => y.lignes.includes(l))))
  if (regles.some((a, i) => regles.slice(i + 1).some((b) => chevauche(a, b))))
    return { ok: false, motif: 'contraintes_multiples', detail: 'Deux règles visent le même passage' }

  const controles: Certificat['controles'] = []
  for (const m of mesures(representation.primitives)) {
    const mots = texte.slice(m.passage.debut, m.passage.fin)
    if (!relue(m, texte) || !imprimee(m))
      return {
        ok: false,
        motif: 'preuve_refusee',
        detail: `« ${mots} » relu autrement : ${ecrireMots(m)[0]}`,
      }
    controles.push(
      `« ${mots} » : la constante, réécrite en lettres ou en chiffres, redonne les mots du texte.`,
    )
  }
  for (const p of representation.primitives) {
    if (p.genre !== 'valeur_fixée' && p.genre !== 'limite') continue
    for (const r of p.objet.renvois) {
      const c = cibles.get(r.passage.debut)
      const attendus = motsAttendus(p.objet.texte.slice(0, r.passage.debut - p.objet.passage.debut))
      const mot = c && attendus.find((m) => emploie(c.texte, m))
      if (!c || !mot)
        return {
          ok: false,
          motif: 'grandeur_absente_du_renvoi',
          detail: `« ${attendus.join(' », « ')} » ne figure pas dans le passage visé de ${c?.t.num} (${c?.t.legiarti})`,
        }
      controles.push(`Le passage visé de l'article ${c.t.num} emploie le mot « ${mot} ».`)
    }
  }

  const source: ArticleSource = { ...article, texte, date_debut: debut, date_fin: fin }
  const prog = programmer(representation.primitives)
  const liste = obligations(prog)
  const reponses = await prouver(liste)
  const refusee = reponses.find((x) => !x.tenue)
  if (refusee) return { ok: false, motif: 'preuve_refusee', detail: `${refusee.id} : ${refusee.reponse}` }
  const programme = ecrireCatala(source, prog)
  const { alineas: _texte, note: _note, ...identite } = article
  return {
    ok: true,
    programme,
    certificat: {
      format: FORMAT,
      statut: proposition ? 'hypothèse' : 'certifié',
      article: identite,
      dependances,
      validite: { debut, fin },
      representation,
      perimetre: [
        ...new Set([
          ...representation.primitives.flatMap((p) => LIMITES[p.genre]),
          ...dependances.flatMap((d) =>
            d.note ? [`LEGI joint à l'article visé ${d.num} une note que le noyau ne lit pas.`] : [],
          ),
        ]),
      ],
      portee: liste.length ? 'règles' : 'transcription',
      controles,
      preuves: liste.map((o, i) => ({
        obligation: o.id,
        enonce: o.enonce,
        reponse: (reponses[i] as { reponse: string }).reponse,
      })),
      empreintes: {
        representation: sha256Hex(JSON.stringify(representation)),
        obligations: sha256Hex(JSON.stringify(liste)),
        programme: sha256Hex(programme),
      },
      outils: {
        noyau: outils.noyau,
        solveur: `${SOLVEUR.nom} ${SOLVEUR.version}`,
        effort: EFFORT,
        catala: outils.catala,
      },
    },
  }
}

/** Version en vigueur à la date demandée, telle que LEGI la donne. */
export interface VersionActuelle {
  legiarti: string
  code: string
  num: string
  text_sha256: string
  note: boolean
}

/**
 * Pourquoi un certificat ne vaut plus, ou `null`. `enVigueur` contient toutes les versions en vigueur des numéros cités :
 * une seconde version applicable, ou une note apparue sans que le texte change, périme autant qu'un texte modifié.
 */
export function perime(c: Certificat, enVigueur: readonly VersionActuelle[], date: string): string | null {
  if (date < c.validite.debut || (c.validite.fin && date >= c.validite.fin))
    return `hors de la période certifiée (${c.validite.debut} à ${c.validite.fin ?? 'sans fin connue'})`
  for (const x of [{ ...c.article, note: false }, ...c.dependances]) {
    const versions = enVigueur.filter((l) => l.code === x.code && l.num === x.num)
    const l = versions.find((y) => y.legiarti === x.legiarti)
    if (!l) return `${x.num} (${x.legiarti}) n'est plus la version en vigueur`
    if (versions.length > 1) return `${x.num} a plusieurs versions en vigueur`
    if (l.text_sha256 !== x.text_sha256) return `le texte de ${x.num} (${x.legiarti}) a changé`
    if (l.note !== x.note) return `la note de LEGI sur ${x.num} (${x.legiarti}) a changé`
  }
  return null
}
