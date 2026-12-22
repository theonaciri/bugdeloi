import { classement } from '../apps/web/src/lib/server/classement-propositions.ts'
import { createDb } from '../packages/db/src/index.ts'

const { db, sql } = createDb()
try {
  console.table(await classement(db))
} finally {
  await sql.end()
}
