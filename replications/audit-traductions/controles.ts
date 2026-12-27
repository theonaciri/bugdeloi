#!/usr/bin/env bun
/**
 * Contrôles HORS LEGI : ils confrontent une traduction à sa fiche et au texte cité DANS LE DÉPÔT. Aucun ne dit que ce
 * texte est celui de LEGI ; seul `comparer.ts` le fait. Les fichiers sont lus au commit du tirage.
 *
 *   bun replications/audit-traductions/controles.ts            # tableau : tirage et corpus entier
 *   bun replications/audit-traductions/controles.ts --ecrire   # écrit controles-tirage.csv et controles-corpus.csv
 *   bun replications/audit-traductions/controles.ts --classe entree_inutilisee   # liste une classe
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeLegalText, sha256Hex } from '../../packages/core/src/legi.ts'
import { testsWithoutAssertion } from '../../scripts/catala-test-assertions.ts'
import { interfaceBlock, sheetHash, sheetVersion } from '../../scripts/corpus-sheet.ts'
import { bornesDe } from './bornes.ts'
import { constantesAbsentes } from './constantes.ts'
import { csv } from './csv.ts'
import { codeRegles, contient, echapper, lire, sansCommentaire, type Traduction } from './lecture.ts'
import { arbreAu, deserialiser, lirePopulation, lireTirage } from './tirer.ts'

/** `confirme` : le fait relevé suffit, la règle du dépôt l'écarte. `candidat` : une lecture du texte doit trancher. */
export const CLASSES = {
  empreinte_fiche: ['confirme', 'le texte cité par la fiche n’a pas l’empreinte qu’elle annonce'],
  texte_different_fiche: ['confirme', 'le texte de la traduction diffère de celui de sa fiche'],
  interface_differente: ['confirme', 'l’interface déclarée n’est pas celle de la fiche citée'],
  fiche_plus_recente: ['candidat', 'une fiche plus récente que celle citée existe'],
  borne_debut: ['confirme', 'la date de début de version n’est pas assertée'],
  borne_fin: ['confirme', 'une date de fin annoncée par la fiche ou la prose n’est pas assertée'],
  essai_sans_assertion: ['confirme', 'un champ d’essai ne contient aucune assertion'],
  entree_inutilisee: ['candidat', 'une entrée déclarée n’est lue par aucune règle ni assertion'],
  entree_jamais_variee: ['confirme', 'une entrée booléenne a la même valeur dans tous les essais'],
  residu_agent: ['confirme', 'une note de travail d’agent est restée dans le fichier publié'],
  conclusion_penale: ['confirme', 'une sortie affirme une infraction constituée (corpus.md, §7 bis, 5)'],
  zero_hors_champ: ['candidat', 'une peine ou un montant vaut 0 hors du cas visé (corpus.md, §7 bis, 2)'],
  inconnu_en_faux: ['candidat', 'une entrée absente donne faux ou 0 dans une sortie sans état inconnu'],
  constante_absente: ['candidat', 'une constante des règles n’est pas dans le texte cité'],
  duree_sans_unite: ['candidat', 'une durée reçue est comparée à des mois ou années, unité non annoncée'],
  sortie_non_essayee: ['confirme', 'une sortie n’est lue par aucune assertion d’essai'],
  booleen_un_seul_cote: ['confirme', 'une sortie booléenne n’est essayée que dans un sens'],
  numero_interface: ['candidat', 'le numéro porté par l’interface n’est pas celui de l’article'],
  autre_legiarti: ['candidat', 'un commentaire de règle cite un autre LEGIARTI comme source'],
} as const satisfies Record<string, readonly ['confirme' | 'candidat', string]>

export type Classe = keyof typeof CLASSES
export interface Constat {
  classe: Classe
  ligne: number
  detail: string
}

/** Déclarations comparables : en-tête puis lignes utiles, sans commentaire ni variable interne. */
export function declarations(code: string): Map<string, string> {
  const lues = new Map<string, string>()
  let tete: string | null = null
  let corps: string[] = []
  let interne = false
  const clore = () => {
    if (tete) lues.set(tete, corps.join('\n'))
    tete = null
    corps = []
  }
  for (const brut of code.split('\n')) {
    const l = sansCommentaire(brut)
    if (/^déclaration\s/.test(l)) {
      clore()
      tete = l.trim()
    } else if (tete && /^\s+\S/.test(l)) {
      const contenu = l.trim().replace(/\s+/g, ' ')
      interne = /^interne\s/.test(contenu) || (interne && /^dépend de\s/.test(contenu))
      if (!interne) corps.push(contenu)
    } else if (l.trim()) clore()
  }
  clore()
  return lues
}

const RESIDU =
  /(?:[Jj]e n['’]ai pas|[Jj]['’]ai (?:écrit|aussi|gardé|ajouté|choisi|repris|retenu)|sans outil|aucun outil|bdl\.ts check|clerk test|à valider avant publication|assertion de date va ici)/i
const PENAL_CONSTITUE =
  /(?:infraction|délit|delit|contravention|crime)s?_(?:.*_)?(?:constitu|caract[ée]ris)|coupable/i
const PENAL_CHIFFRE =
  /amende|emprisonnement|peine|suspension|points|r[ée]clusion|jours_amende|penalit|pénalit/i

const citation = (fiche: string) =>
  fiche
    .split('\n')
    .filter((l) => l.startsWith('>'))
    .map((l) => l.replace(/^>\s?/, ''))
    .join('\n')

const MOIS = 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ')
/** Date `AAAA-MM-JJ` ou « 1er janvier 2027 ». */
function dateIso(s: string): string | null {
  const iso = /\d{4}-\d{2}-\d{2}/.exec(s)?.[0]
  if (iso) return iso
  const m = /(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4})/u.exec(s)
  const mois = m?.[2] ? MOIS.indexOf(m[2].toLowerCase()) + 1 : 0
  return m && mois ? `${m[3]}-${String(mois).padStart(2, '0')}-${m[1]?.padStart(2, '0')}` : null
}

/** Fin de version annoncée : « du … au 2027-01-01 exclu », « du … (fin le … exclu) », « du … (jusqu'au …) ». */
export function finAnnoncee(texte: string): string | null {
  const d = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}(?:er)?\s+\p{L}+\s+\d{4})`
  const m = new RegExp(
    String.raw`(?:version|vigueur|applicable)[^.\n]{0,60}?(?:du|depuis le)\s+${d}(?:\s+inclus)?\s*[,(]?\s*(?:au|jusqu['’]au|fin le)\s+(${d})`,
    'iu',
  ).exec(texte)
  const date = m?.[1] ? dateIso(m[1]) : null
  return date && date < '2999' ? date : null
}

export function controler(source: string, t: Traduction, fiches: Fiches): Constat[] {
  const constats: Constat[] = []
  const note = (classe: Classe, ligne: number, detail: string) => constats.push({ classe, ligne, detail })
  const regles = codeRegles(t)
  const essais = t.essais.map((l) => l.code).join('\n')
  const prose = t.prose.map((l) => l.brut).join('\n')
  const proseNormale = normalizeLegalText(prose)
  const codeDeclare = declarations(
    [...source.matchAll(/```catala(?:-metadata)?[ \t]*\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n'),
  )
  const cite = t.interfaces[0]
  const versionCitee = Number(/@v(\d+)$/.exec(cite ?? '')?.[1] ?? 1)

  for (const texte of t.textes) {
    const bornes = bornesDe(t, texte.legiarti)
    const versions = fiches.versions(texte.legiarti)
    const fiche = fiches.lire(texte.legiarti, versionCitee)
    if (Math.max(0, ...versions) > versionCitee)
      note(
        'fiche_plus_recente',
        texte.ligne,
        `fiche v${Math.max(...versions)}, traduction ${cite ?? 'sans interface'}`,
      )
    if (fiche) {
      const quote = normalizeLegalText(citation(fiche))
      const empreinte = sheetHash(fiche)
      if (empreinte !== sha256Hex(quote))
        note(
          'empreinte_fiche',
          texte.ligne,
          `annoncée ${empreinte ?? 'absente'}, calculée ${sha256Hex(quote)}`,
        )
      if (!proseNormale.includes(quote))
        note(
          'texte_different_fiche',
          texte.ligne,
          `texte de ${texte.legiarti}@v${versionCitee} absent du fichier`,
        )
      const bloc = interfaceBlock(fiche)
      for (const [tete, corps] of bloc ? declarations(bloc) : [])
        if (codeDeclare.get(tete) !== corps)
          note(
            'interface_differente',
            texte.ligne,
            `« ${tete} » ${codeDeclare.has(tete) ? 'diffère' : 'manque'}`,
          )
      const debut = sheetVersion(fiche)
      if (/date_d_application\s+contenu/.test(source) && debut && bornes.debut !== debut)
        note('borne_debut', texte.ligne, `début ${debut} non asserté`)
    }
    const fin = finAnnoncee(prose) ?? (fiche ? finAnnoncee(fiche.split(/^##\s/m)[0] ?? '') : null)
    if (fin && bornes.fin !== fin)
      note(
        'borne_fin',
        texte.ligne,
        `fin ${fin} ${bornes.fin ? `annoncée, ${bornes.fin} dans le code` : 'non assertée'}`,
      )
  }

  const corpsDeclare = [...source.matchAll(/```catala(?:-metadata)?[ \t]*\n([\s\S]*?)```/g)]
    .map((m) => m[1])
    .join('\n')
  for (const nom of testsWithoutAssertion(corpsDeclare)) note('essai_sans_assertion', 1, nom)

  for (const l of t.prose) if (RESIDU.test(l.brut)) note('residu_agent', l.n, l.brut.trim().slice(0, 160))

  // Une sortie d'un champ auxiliaire est lue par les règles d'un autre : elle compte comme essayée.
  const assertions = essais
    .split(/^(?=\s*(?:assertion|définition|règle)\b)/m)
    .filter((b) => /^\s*assertion\b/.test(b))
    .join('\n')
  for (const champ of t.champs) {
    for (const e of champ.entrees)
      if (e.nom !== 'date_d_application' && !contient(regles, e.nom))
        note('entree_inutilisee', e.ligne, `${champ.nom}.${e.nom}`)
    for (const e of champ.entrees.filter((x) => x.type === 'booléen')) {
      const valeurs = [
        ...essais.matchAll(
          new RegExp(
            `\\.${echapper(e.nom)}\\s+égal à\\s+(\\S+)|--\\s*${echapper(e.nom)}\\s*:\\s*(\\S+)`,
            'gu',
          ),
        ),
      ].map((m) => m[1] ?? m[2])
      if (valeurs.length > 1 && new Set(valeurs).size === 1 && /^(vrai|faux)$/.test(valeurs[0] ?? ''))
        note(
          'entree_jamais_variee',
          e.ligne,
          `${champ.nom}.${e.nom} : ${valeurs[0]} dans ${valeurs.length} essais`,
        )
    }
    for (const r of champ.resultats) {
      if (PENAL_CONSTITUE.test(r.nom)) note('conclusion_penale', r.ligne, r.nom)
      const defs = t.definitions.filter((d) => d.champ === champ.nom && d.nom === r.nom)
      const code = defs.map((d) => d.code).join('\n')
      const ligne = defs[0]?.ligne ?? r.ligne
      if (/^(argent|entier|décimal|durée)$/.test(r.type) && PENAL_CHIFFRE.test(r.nom)) {
        const zero =
          /(?:sinon|conséquence\s+égal\s+à|n'importe quel\s*:)\s*\(?0(?:,0+)?(?:\s*(?:€|mois|an|jour))?(?![\d,])/u
        if (zero.test(code)) note('zero_hors_champ', ligne, `${r.nom} contenu ${r.type}`)
      }
      if (
        /^(booléen|argent|entier|décimal)$/.test(r.type) &&
        /--\s*(?:Absent|\S*(?:Inconnu|Manquante|ÀQualifier|AQualifier)\S*)\s*:\s*\(?(?:faux|0(?:,0)?(?:\s*€)?)(?![\d,\p{L}])/u.test(
          code,
        )
      )
        note('inconnu_en_faux', ligne, `${r.nom} contenu ${r.type}`)
      const lue = new RegExp(`\\.${echapper(r.nom)}(?![\\p{L}\\p{N}_'])`, 'u')
      const parRegle = t.champs.length > 1 && lue.test(regles)
      if (!lue.test(assertions)) {
        if (!parRegle) note('sortie_non_essayee', r.ligne, `${champ.nom}.${r.nom}`)
      } else if (r.type === 'booléen') {
        const v = polarites(assertions, r.nom)
        const constante = /égal à\s+(?:vrai|faux)\s*$/.test(code.trim())
        if (v.size === 1 && !v.has('?') && !constante && !parRegle)
          note('booleen_un_seul_cote', r.ligne, `${champ.nom}.${r.nom} : seulement ${[...v][0]}`)
      }
    }
    for (const e of champ.entrees.filter((x) => x.type === 'durée')) {
      const compare = new RegExp(`${echapper(e.nom)}\\s*(?:<=?|>=?)\\s*\\(?\\d+\\s*(?:mois|an)\\b`, 'u')
      const l = t.regles.find((x) => compare.test(x.code))
      const annonce = /(?:exprim|fourni|donn|en)[^.\n]{0,60}\b(?:en mois|en années|mois ou années)/iu
      if (l && !annonce.test(prose)) note('duree_sans_unite', l.n, l.code.trim().slice(0, 160))
    }
  }

  const texteCite = t.textes.map((x) => x.texte).join('\n')
  for (const c of constantesAbsentes(t.regles, texteCite))
    note('constante_absente', c.ligne, `${c.valeur} : ${c.code.slice(0, 140)}`)

  const ids = new Set(t.textes.map((x) => x.legiarti))
  for (const l of t.regles)
    for (const m of l.brut.matchAll(/#.*?(LEGIARTI\d{12})/g))
      if (m[1] && !ids.has(m[1])) note('autre_legiarti', l.n, m[1])

  if (t.textes.length === 1 && t.champs[0]) {
    const numero = (t.textes[0]?.article ?? '').replace(/^Article\s+/, '')
    const base = /\d{2,}/.exec(numero)?.[0]
    // Lettre de partie suivie du numéro : `RouteR325_14`, `SuspensionConseiller1422_16`.
    for (const c of t.champs) {
      const porte = /(?:^|\p{L})(\d{2,4})(?:_\d+)*$/u.exec(c.nom)?.[1]
      if (base && porte && porte !== base && c.nom.includes(`${porte}_`))
        note('numero_interface', c.ligne, `${c.nom} pour ${numero}`)
    }
  }
  return constats
}

/** Sens dans lesquels une sortie booléenne est assertée : `vrai`, `faux`, ou `?` si la forme n'est pas lue. */
export function polarites(assertions: string, nom: string): Set<string> {
  const sens = new Set<string>()
  const n = echapper(nom)
  const re = new RegExp(
    `(non\\s+\\(?\\s*)?(?:[\\p{L}\\p{N}_'()]+)\\.${n}(?![\\p{L}\\p{N}_'])\\s*\\)?\\s*(?:=\\s*(\\S+))?`,
    'gu',
  )
  for (const m of assertions.matchAll(re)) {
    const valeur = m[2]?.replace(/[()]/g, '')
    if (valeur && valeur !== 'vrai' && valeur !== 'faux') sens.add('?')
    else sens.add(Boolean(m[1]) === (valeur === 'faux') ? 'vrai' : 'faux')
  }
  return sens
}

export interface Fiches {
  versions(id: string): number[]
  lire(id: string, version: number): string | null
}

/** Fiches d'analyse prises dans l'arbre lu. */
export function fichesDe(arbre: Map<string, string>): Fiches {
  const chemin = (id: string, version: number) =>
    `corpus/analyses/${id}${version > 1 ? `.v${version}` : ''}.md`
  const parId = new Map<string, number[]>()
  for (const f of arbre.keys()) {
    const m = /^corpus\/analyses\/(LEGIARTI\d{12})(?:\.v(\d+))?\.md$/.exec(f)
    if (m?.[1]) parId.set(m[1], [...(parId.get(m[1]) ?? []), Number(m[2] ?? 1)])
  }
  return {
    versions: (id) => parId.get(id) ?? [],
    lire: (id, version) => arbre.get(chemin(id, version))?.replaceAll('\r\n', '\n') ?? null,
  }
}

export interface ConstatFichier extends Constat {
  fichier: string
  legiarti: string
}

export function controlerFichiers(fichiers: string[], arbre: Map<string, string>): ConstatFichier[] {
  const fiches = fichesDe(arbre)
  return fichiers.flatMap((fichier) => {
    const source = arbre.get(fichier)?.replaceAll('\r\n', '\n')
    if (source === undefined) throw new Error(`${fichier} absent de l’arbre lu`)
    const t = lire(source)
    return controler(source, t, fiches).map((c) => ({ fichier, legiarti: t.textes[0]?.legiarti ?? '', ...c }))
  })
}

if (import.meta.main) {
  const corpus = [...new Set(deserialiser(lirePopulation()).map((u) => u.fichier))]
  const tirage = lireTirage()
  const tires = new Set(tirage.tires.map((u) => u.fichier))
  const constats = controlerFichiers(corpus, await arbreAu(tirage.commit, 'corpus/**'))
  const indice = process.argv.indexOf('--classe')
  if (indice > 0) {
    for (const c of constats.filter((x) => x.classe === process.argv[indice + 1]))
      console.log(`${tires.has(c.fichier) ? '* ' : ''}${c.fichier}:${c.ligne} ${c.detail}`)
  } else {
    const compte = (liste: ConstatFichier[], classe: string) => {
      const c = liste.filter((x) => x.classe === classe)
      return `${c.length} (${new Set(c.map((x) => x.fichier)).size} fichiers)`
    }
    const duTirage = constats.filter((c) => tires.has(c.fichier))
    console.log(`${corpus.length} fichiers du corpus, ${tires.size} du tirage. Constats (fichiers) :`)
    for (const [classe, [statut]] of Object.entries(CLASSES))
      console.log(
        `${classe.padEnd(24)} ${statut.padEnd(9)} tirage ${compte(duTirage, classe).padEnd(18)} corpus ${compte(constats, classe)}`,
      )
    if (process.argv.includes('--ecrire')) {
      const lignes = (liste: ConstatFichier[]) =>
        csv(
          ['classe', 'statut', 'legiarti', 'fichier', 'ligne', 'detail'],
          liste.map((c) => [
            c.classe,
            CLASSES[c.classe][0],
            c.legiarti,
            c.fichier,
            String(c.ligne),
            c.detail,
          ]),
        )
      writeFileSync(join(import.meta.dir, 'controles-tirage.csv'), lignes(duTirage))
      writeFileSync(join(import.meta.dir, 'controles-corpus.csv'), lignes(constats))
    }
  }
}
