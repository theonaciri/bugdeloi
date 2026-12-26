#!/usr/bin/env bun
/**
 * Les 17 cas de l'audit ont des questions et des réponses fixées avant ce pilote. Un lecteur reçoit soit la fiche de
 * l'ancien circuit telle qu'elle était au moment de l'audit, soit les règles admises du nouveau, jamais le texte de loi ni
 * la réponse. Il applique ce qu'il lit, même si cela lui paraît faux, ou dit que ce document ne permet pas de répondre.
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clients, extraire, ouvrir, type Profil, type Proposition } from '@bugdeloi/compilateur'
import audit from '../audit-corpus/cases.json'

const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const appeler = clients(mkdtempSync(join(tmpdir(), 'bdl-verite-')))
const lecteur: Profil = { nom: 'lecteur', famille: 'anthropic', modele: 'claude-opus-5-6', effort: 'low' }
const consigne = `Tu reçois un document qui décrit un article de loi, puis des questions. Réponds en appliquant ce document mot à mot, même s'il te paraît faux. N'utilise ni ta connaissance du droit ni ce que tu devines du texte d'origine.
Si le document ne permet pas de répondre (règle absente, notion absente, lecture laissée ouverte), réponds "abstention". Ne comble jamais un manque.
Réponds par un seul objet JSON : {"reponses":[{"id":"Q1","reponse":true|false|nombre|"texte"|"abstention","appui":"règle utilisée, en dix mots"}]}`

type Rep = { id: string; reponse: unknown; appui: string }
const sorties: Record<string, unknown>[] = []
async function interroger(systeme: string, c: (typeof audit.cases)[number], document: string | null) {
  let reponses: Rep[] = []
  if (document) {
    const { texte } = await appeler(
      lecteur,
      consigne,
      `<document>\n${document}\n</document>\n${JSON.stringify(c.questions.map((x) => ({ id: x.id, question: x.question })))}`,
    )
    reponses = ((extraire(texte) as { reponses?: Rep[] })?.reponses ?? []) as Rep[]
  }
  for (const x of c.questions) {
    const r = reponses.find((y) => y.id === x.id)
    const dit = r?.reponse ?? 'abstention'
    const verdict =
      dit === 'abstention' ? 'abstention' : String(dit) === String(x.expected) ? 'juste' : 'faux'
    sorties.push({
      systeme,
      cas: c.id,
      legi: c.legi,
      question: x.id,
      attendu: x.expected,
      dit,
      verdict,
      appui: r?.appui ?? 'aucun document admis',
    })
  }
}
/** L'ancienne fiche sans la citation du texte officiel : c'est l'interprétation que l'on éprouve. */
const fiche = (id: string) => {
  const p = Bun.spawnSync(['git', 'show', `${audit.sourceCommit}:corpus/analyses/${id}.md`])
  return p.exitCode ? null : p.stdout.toString().replace(/^>.*$/gm, '')
}
const travaux = audit.cases.flatMap((c) => [
  () => interroger('ancien', c, fiche(c.legi)),
  async () => {
    const [d] =
      await m.sql`select sortie from travail where genre = 'verifier' and article = ${c.legi} and sortie is not null order by (entree->>'tour')::int desc limit 1`
    const etats = new Map(
      (await m.sql`select cle, etat from regle where article = ${c.legi}`).map((r) => [r.cle, r.etat]),
    )
    const rapport = d ? await m.lire<{ proposition: string }>(d.sortie) : null
    const p = rapport
      ? (await m.lire<{ proposition: Proposition | null }>(rapport.proposition)).proposition
      : null
    const regles = p?.regles.filter((r) => etats.get(r.cle) === 'admise') ?? []
    const autres = p?.regles.filter((r) => etats.get(r.cle) !== 'admise') ?? []
    const doc = regles.length
      ? JSON.stringify({
          lecture:
            'Une règle s’applique si « si » est vrai et qu’aucune exception « sauf » ne l’est. Un fait vrai signifie que les mots cités sont exacts. Les effets non admis ne sont pas décrits : toute question qui en dépend appelle une abstention.',
          faits: p?.faits,
          regles,
          effets_non_admis: autres.map((r) => ({
            effet: r.effet.t,
            etat: etats.get(r.cle),
            incertitudes: r.incertitudes,
          })),
        })
      : null
    await interroger('nouveau', c, doc)
  },
])
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let t = travaux.shift(); t; t = travaux.shift()) await t()
  }),
)
sorties.sort((a, b) => `${a.cas}${a.question}${a.systeme}`.localeCompare(`${b.cas}${b.question}${b.systeme}`))
await Bun.write(new URL('verite.json', import.meta.url), `${JSON.stringify(sorties, null, 1)}\n`)
for (const s of ['ancien', 'nouveau']) {
  const l = sorties.filter((x) => x.systeme === s)
  console.log(
    s,
    l.length,
    'questions :',
    ['juste', 'faux', 'abstention'].map((v) => `${v} ${l.filter((x) => x.verdict === v).length}`).join(', '),
  )
}
for (const x of sorties.filter((y) => y.verdict === 'faux'))
  console.log(x.systeme, x.cas, x.question, 'attendu', x.attendu, 'dit', x.dit, '·', x.appui)
await m.fermer()
