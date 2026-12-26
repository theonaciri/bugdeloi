#!/usr/bin/env bun
/**
 * Relecture adverse par une troisième famille, sans savoir de quel système vient ce qu'elle lit. Même consigne pour les
 * règles admises et pour les fiches retenues par l'ancien guichet. Son avis mesure le pilote ; il n'admet jamais rien.
 *
 *   PILOTE_DATABASE_URL=… ANCIEN_DATABASE_URL=… bun juger.ts <sortie.json>
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clients,
  extraire,
  ouvrir,
  PROFILS,
  type Proposition,
  type Source,
  segmenter,
} from '@bugdeloi/compilateur'
import { createSql } from '../../packages/db/src/client.ts'

const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const ancien = process.env.ANCIEN_DATABASE_URL ? createSql(process.env.ANCIEN_DATABASE_URL) : null
const appeler = clients(mkdtempSync(join(tmpdir(), 'bdl-juge-')))
/** Une famille qui n'a ni écrit les règles ni écrit leurs essais. */
const JUGE = PROFILS[(process.env.JUGE ?? 'astra') as keyof typeof PROFILS]
const consigne = `Tu cherches des erreurs dans une description de règles juridiques, face au texte officiel. Tu ne juges ni le style, ni ce qui n'est pas décrit : seulement ce que chaque règle affirme.
Une règle est infidèle si tu peux donner une situation précise où elle répond autrement que le texte : borne, condition ajoutée ou perdue, exception perdue, mauvaise personne, unité, date, montant, effet. Si le texte admet deux lectures et que la règle en choisit une sans le dire, donne la situation où elles divergent.
Réponds par un seul objet JSON : {"regles":nombre de règles lues,"defauts":[{"regle":"nom","situation":"…","texte":"mots exacts du texte","dit":"ce que répond la règle","attendu":"ce que dit le texte","gravite":"fausse|lecture_choisie"}]}
Aucun défaut : "defauts":[]. N'invente pas de défaut.`

type Tache = { systeme: string; article: string; texte: string; regles: string; n: number | null }
const taches: Tache[] = []
const sources = new Map<string, string>()
for (const {
  article,
  rapport,
} of await m.sql`select distinct article, rapport from regle order by article`) {
  const r = await m.lire<{ source: string; proposition: string }>(rapport)
  const source = await m.lire<Source>(r.source)
  const texte = segmenter(source)
    .map((s) => `[${s.id}] ${s.texte}`)
    .join('\n')
  sources.set(article, texte)
  const p = (await m.lire<{ proposition: Proposition | null }>(r.proposition)).proposition
  const admises = new Set(
    (await m.sql`select cle from regle where article = ${article} and etat = 'admise'`).map((x) => x.cle),
  )
  const regles = p?.regles.filter((x) => admises.has(x.cle)) ?? []
  if (!regles.length) continue
  taches.push({
    systeme: 'nouveau',
    article,
    texte,
    n: regles.length,
    regles: `Conventions : une règle s'applique si « si » est vrai (null : sans condition) et si aucun « sauf » ne l'est. Un fait oui_non vrai signifie que les mots cités, tels qu'écrits, sont exacts. « destinataire » est la personne visée. Ce que l'article dit d'autre est traité ailleurs.\n${JSON.stringify({ faits: p?.faits, regles }, null, 1)}`,
  })
}
if (ancien)
  for (const x of await ancien`select distinct on (node) node, content from work_submission where role = 'analyst' and status = 'retenue' order by node, id desc`) {
    const texte = sources.get(x.node)
    if (texte)
      taches.push({
        systeme: 'ancien',
        article: x.node,
        texte,
        n: null,
        regles: String(x.content)
          .replace(/^>.*$/gm, '')
          .replace(/\n## Provenance[\s\S]*$/, ''),
      })
  }
const sorties: unknown[] = []
const file = [...taches].sort((a, b) => a.article.localeCompare(b.article))
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let t = file.shift(); t; t = file.shift()) {
      const { texte, mesure } = await appeler(
        JUGE,
        consigne,
        `<texte>\n${t.texte}\n</texte>\n<regles>\n${t.regles}\n</regles>`,
      )
      const x = extraire(texte) as { regles?: number; defauts?: { gravite?: string }[] } | null
      sorties.push({
        systeme: t.systeme,
        article: t.article,
        regles: t.n ?? x?.regles ?? null,
        defauts: x?.defauts ?? null,
        usd: mesure.usd,
      })
    }
  }),
)
await Bun.write(process.argv[2] ?? 'juge.json', `${JSON.stringify(sorties, null, 1)}\n`)
type S = {
  systeme: string
  article: string
  regles: number | null
  defauts: { gravite?: string; regle: string }[] | null
  usd: number
}
for (const s of ['nouveau', 'ancien']) {
  const l = (sorties as S[]).filter((x) => x.systeme === s && x.defauts)
  const f = l.map((x) => x.defauts?.filter((d) => d.gravite === 'fausse').length ?? 0)
  console.log(
    s,
    l.length,
    'articles',
    l.reduce((n, x) => n + (x.regles ?? 0), 0),
    'règles ; fausses',
    f.reduce((a, b) => a + b, 0),
    'dans',
    f.filter(Boolean).length,
    'articles ; lectures choisies',
    l.reduce((n, x) => n + (x.defauts?.filter((d) => d.gravite !== 'fausse').length ?? 0), 0),
    'usd',
    l.reduce((n, x) => n + x.usd, 0).toFixed(2),
  )
}
await m.fermer()
await ancien?.end()
