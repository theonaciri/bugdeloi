#!/usr/bin/env bun
/** Écrit `lecture-reglage.md` : le texte et les règles admises du lot `reglage-astra`, sans avis. `fiche-lecture.ts > lecture-reglage.md`. */
interface Cite {
  t: string
}
interface Regle {
  cle: string
  genre: string
  destinataire: Cite | null
  effet: Cite
  acte?: Record<string, Cite | null>
  si: unknown
  sauf: { si: unknown }[]
  calcul?: unknown
  borne?: string | null
}
interface Cas {
  essayeur: string
  source: { legiarti: string; num: string; html: string }
  proposition: { faits: { id: string; cite: Cite }[]; regles: Regle[] }
  etats: Record<string, Record<string, string>>
}
const { cas } = (await Bun.file(new URL('reglage-astra.json', import.meta.url)).json()) as { cas: Cas[] }
const texte = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const lignes = [
  '# Règles admises sur les 14 articles de réglage, à lire face au texte',
  '',
  'Fiche engendrée par `fiche-lecture.ts` depuis `reglage-astra.json`. Elle ne contient aucun avis.',
  "« Admise » est un état du compilateur, pas un niveau de preuve. L'auteur et l'essayeur sont des modèles.",
]
for (const v of ['v22', 'v21']) {
  lignes.push('', `## Version ${v.slice(1)}`)
  let n = 0
  for (const c of cas.filter((x) => x.essayeur === `astra-${v}`)) {
    const admises = c.proposition.regles.filter((r) => c.etats[v]?.[r.cle] === 'admise')
    if (!admises.length) continue
    const faits = new Map(c.proposition.faits.map((f) => [f.id, f.cite.t]))
    const dire = (x: unknown) =>
      JSON.stringify(x ?? null).replace(
        /"(vrai|fait)":"([^"]+)"/g,
        (_, k, id) => `"${k}":"${faits.get(id) ?? id}"`,
      )
    lignes.push('', `### ${c.source.num} (${c.source.legiarti})`, '', `> ${texte(c.source.html)}`)
    for (const r of admises) {
      lignes.push('', `**${v}-${++n}. \`${r.cle}\`** (${r.genre})`, '')
      lignes.push(
        `- effet : « ${r.effet.t} »`,
        `- personne : ${r.destinataire ? `« ${r.destinataire.t} »` : 'aucune'}`,
      )
      for (const [k, x] of Object.entries(r.acte ?? {})) if (x) lignes.push(`- ${k} : « ${x.t} »`)
      lignes.push(`- si : \`${dire(r.si)}\``)
      for (const x of r.sauf) lignes.push(`- sauf : \`${dire(x.si)}\``)
      if (r.calcul) lignes.push(`- calcul : \`${dire(r.calcul)}\`, borne ${r.borne ?? 'non dite'}`)
    }
  }
}
console.log(lignes.join('\n'))
