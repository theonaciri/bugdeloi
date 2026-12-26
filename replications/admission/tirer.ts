#!/usr/bin/env bun
/**
 * Fige les deux ensembles du protocole (PROTOCOLE.md), avant toute mesure. Lecture seule.
 *   bun replications/admission/tirer.ts <commit de main>
 */
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createSql } from '../../packages/db/src/client.ts'

const GRAINE = 'admission-2026-12-26'
const h = (s: string) => createHash('sha256').update(s).digest('hex')
const git = (...a: string[]) => {
  const p = Bun.spawnSync(['git', ...a])
  if (!p.success) throw new Error(p.stderr.toString())
  return p.stdout.toString()
}
const commit = git('rev-parse', process.argv[2] ?? 'origin/main').trim()
const ecrire = (nom: string, x: unknown) =>
  Bun.write(join(import.meta.dir, nom), `${JSON.stringify(x, null, 1)}\n`)

const cadre: { path: string; legiarti: string; sha256: string }[] = []
for (const ligne of git('ls-tree', '-r', commit, 'corpus').split('\n')) {
  const m = /^\d+ blob [0-9a-f]+\t(corpus\/.*\/article_[^/]+\.catala_fr)$/.exec(ligne)
  if (!m?.[1]) continue
  const contenu = git('show', `${commit}:${m[1]}`)
  const ids = [...new Set([...contenu.matchAll(/^#+ .*\|(LEGIARTI\d{12})\s*$/gm)].map((x) => x[1] as string))]
  if (ids.length === 1 && ids[0] && /^champ d'application /m.test(contenu))
    cadre.push({ path: m[1], legiarti: ids[0], sha256: h(contenu) })
}
const tires = cadre
  .map((x) => ({ ...x, rang: h(`${GRAINE}|${x.path}`) }))
  .sort((a, b) => a.rang.localeCompare(b.rang))
  .map(({ rang: _, ...x }) => x)
await ecrire('echantillon.json', {
  graine: GRAINE,
  commit,
  cadre: cadre.length,
  cadre_sha256: h(cadre.map((x) => `${x.path} ${x.sha256}`).join('\n')),
  echantillon: tires.slice(0, 100),
  // Sources des versions piégées : elles mesurent ce que la relecture sait voir, jamais le taux de défauts.
  pieges: tires.slice(100, 140),
})

const sql = createSql(undefined, { max: 1, connection: { default_transaction_read_only: true } })
const lignes = await sql<{ id: number; path: string; content: string; model: string; family: string }[]>`
  select id, path, content, model, family
  from work_submission where role = 'translate' and status in ('retenue', 'en_pr') order by id`
await sql.end()
await ecrire('campagne.json', {
  releve: new Date().toISOString(),
  statuts: ['retenue', 'en_pr'],
  traductions: lignes.map((l) => ({
    id: Number(l.id),
    path: l.path,
    legiarti: /\|(LEGIARTI\d{12})/.exec(l.content)?.[1] ?? null,
    sha256: h(l.content),
    famille: l.family,
    resultats: [...(l.content.split(/^```$/m)[0] ?? '').matchAll(/^ {2}résultat /gm)].length,
  })),
})
console.log(`cadre ${cadre.length}, campagne ${lignes.length}`)
