import { resolve } from 'node:path'
import { court } from '../../apps/web/src/lib/server/eco.ts'
import { lireArticle, texteTache } from '../../apps/web/src/lib/server/travail.ts'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { createDb } from '../../packages/db/src/index.ts'

const dir = process.argv[2]
if (!dir) throw Error('Indiquer un dossier de sortie hors corpus.')
const { db, sql } = createDb()
try {
  const lignes = (await Bun.file(`${import.meta.dir}/calibration.csv`).text()).trim().split('\n').slice(1)
  for (const [i, l] of lignes.entries()) {
    const [node, hash, date, strate] = l.split(',')
    if (!node) throw Error('Article absent')
    const s = await db.transaction((tx) => lireArticle(tx, node), { accessMode: 'read only' })
    if (s.sha256 !== hash || s.dateDebut !== date || sha256Hex(s.text) !== hash) throw Error(node)
    const id = String(i + 1).padStart(2, '0')
    await Bun.write(resolve(dir, 'sources', `${id}.json`), JSON.stringify(s))
    for (const [format, prompt] of [
      ['court', court(s)],
      ['temoin', texteTache(s, [], null)],
    ] as const) {
      await Bun.write(resolve(dir, format, `${id}.txt`), prompt)
      console.log(id, strate, format, prompt.length)
    }
  }
} finally {
  await sql.end()
}
