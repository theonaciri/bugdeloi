import { createSql } from '../packages/db/src/index.ts'

const sql = createSql()
try {
  const lignes = await sql`
select lower(citation) as construction, count(distinct article) as articles
from kernel_proposal cross join lateral jsonb_array_elements_text(form->'conditions') as c(citation)
where outcome='hypothèse'
group by 1 order by 2 desc, 1`
  console.table(lignes)
} finally {
  await sql.end()
}
