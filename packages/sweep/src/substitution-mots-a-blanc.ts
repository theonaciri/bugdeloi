/** bun packages/sweep/src/substitution-mots-a-blanc.ts > rapport.json */
import { createDb, type Db, legalArticle } from '@bugdeloi/db'
import { inArray } from 'drizzle-orm'
import { loadContext } from './context.ts'
import { lireSubstitutions, relever } from './detectors/substitution-mots.ts'

const { db, sql } = createDb()
try {
  const rapport = await db.transaction(
    async (tx) => {
      const plan = lireSubstitutions(await loadContext(tx as unknown as Db))
      const ids = [...new Set(plan.substitutions.filter((s) => s.rang).map((s) => s.cible.id))]
      const rows = ids.length
        ? await tx
            .select({ id: legalArticle.id, html: legalArticle.contentHtml })
            .from(legalArticle)
            .where(inArray(legalArticle.id, ids))
        : []
      return relever(plan, new Map(rows.map((r) => [r.id, r.html])))
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
  console.log(JSON.stringify(rapport, null, 2))
} finally {
  await sql.end()
}
