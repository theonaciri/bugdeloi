#!/usr/bin/env bun
/**
 * Fabrique les 20 traductions piégées du protocole, à partir des 40 suivantes du tirage. Une modification mécanique du programme
 * n'est gardée que si Catala la compile et si un essai du fichier, retiré ensuite du lot lu, change de réponse.
 *   bun replications/admission/pieges.ts <dossier de sortie, hors du dépôt jusqu'à la fin des lectures>
 */
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInSandbox } from '../../packages/runner/src/index.ts'

const [sortie] = process.argv.slice(2)
if (!sortie) throw new Error('Usage : pieges.ts <dossier>')
mkdirSync(sortie, { recursive: true })
const h = (s: string) => createHash('sha256').update(s).digest('hex')
const { commit, pieges, graine } = (await Bun.file(join(import.meta.dir, 'echantillon.json')).json()) as {
  commit: string
  graine: string
  pieges: { path: string; legiarti: string; sha256: string }[]
}
const MUTATIONS: [string, RegExp, string][] = [
  ['borne incluse devenue exclue', />=(?! *\|)/g, '>'],
  ['borne exclue devenue incluse', / >(?!=)(?= )/g, ' >='],
  ['borne incluse devenue exclue', /<=/g, '<'],
  ['borne exclue devenue incluse', / <(?!=)(?= )/g, ' <='],
  ['deux conditions devenues une seule', /(?<= )et(?= )/g, 'ou'],
  ['condition au choix devenue cumulative', /(?<= )ou(?= )/g, 'et'],
  ['condition inversée', /(?<=[ (])non (?=[\p{L}(])/gu, ''],
  ['réponse inversée', /(?<=(?:alors|sinon|:|contenu) )vrai\b/g, 'faux'],
  ['réponse inversée', /(?<=(?:alors|sinon|:|contenu) )faux\b/g, 'vrai'],
]
/** Fin du programme principal : le premier essai. Rien n'est modifié après, ni dans les commentaires et les déclarations. */
function principal(texte: string) {
  const debut = texte.search(/^champ d'application /m)
  const fin = texte.indexOf('#[test]')
  return debut >= 0 && fin > debut ? ([debut, fin] as const) : null
}
async function essais(texte: string) {
  const d = mkdtempSync(join(tmpdir(), 'piege-'))
  try {
    chmodSync(d, 0o755)
    writeFileSync(join(d, 'essai.catala_fr'), texte)
    const r = await runInSandbox({
      workdir: d,
      command: [
        'sh',
        '-c',
        'mkdir -p /tmp/w && cp /work/essai.catala_fr /tmp/w/ && cd /tmp/w && clerk typecheck essai.catala_fr >/dev/null 2>&1 || exit 9; clerk test --color=never essai.catala_fr',
      ],
      timeoutMs: 60_000,
      memoryMb: 1024,
      cpus: 1,
      network: false,
    })
    return r.exitCode
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
}
interface Piege {
  path: string
  legiarti: string
  mutation: string
  avant: string
  apres: string
  sha256: string
}
async function pieger(p: (typeof pieges)[number]): Promise<(Piege & { mutant: string }) | null> {
  const texte = Bun.spawnSync(['git', 'show', `${commit}:${p.path}`]).stdout.toString()
  const bornes = principal(texte)
  if (h(texte) !== p.sha256 || !bornes || (await essais(texte)) !== 0) return null
  const lieux = MUTATIONS.flatMap(([nom, re, par]) =>
    [...texte.slice(...bornes).matchAll(re)].map((m) => ({
      nom,
      par,
      at: bornes[0] + m.index,
      long: m[0].length,
    })),
  )
    .filter(({ at }) => !/#|assertion/.test(texte.slice(texte.lastIndexOf('\n', at), at)))
    .sort((a, b) => h(`${graine}|${p.path}|${a.at}`).localeCompare(h(`${graine}|${p.path}|${b.at}`)))
  for (const { nom, par, at, long } of lieux.slice(0, 8)) {
    const mutant = texte.slice(0, at) + par + texte.slice(at + long)
    // 9 : ne compile pas. 0 : aucune réponse changée. Tout autre code : un essai donne une autre réponse.
    const code = await essais(mutant)
    if (code === 0 || code === 9 || code === null) continue
    const ligne = (t: string) => t.slice(t.lastIndexOf('\n', at) + 1, t.indexOf('\n', at)).trim()
    return {
      path: p.path,
      legiarti: p.legiarti,
      mutation: nom,
      avant: ligne(texte),
      apres: ligne(mutant),
      sha256: h(mutant),
      mutant,
    }
  }
  return null
}
// Tous sont essayés, puis les 20 premiers dans l'ordre du tirage sont gardés : la vitesse d'un essai ne choisit rien.
const trouves: ((Piege & { mutant: string }) | null)[] = []
const file = [...pieges.entries()]
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let x = file.shift(); x; x = file.shift()) trouves[x[0]] = await pieger(x[1])
  }),
)
const cle: Piege[] = []
for (const t of trouves.filter((x) => x !== null).slice(0, 20)) {
  const { mutant, ...reste } = t
  writeFileSync(join(sortie, `${t.legiarti}.catala_fr`), mutant)
  cle.push(reste)
}
const contenu = `${JSON.stringify(cle, null, 1)}\n`
writeFileSync(join(sortie, 'cle.json'), contenu)
console.log(`${cle.length} pièges, clé ${h(contenu)}`)
