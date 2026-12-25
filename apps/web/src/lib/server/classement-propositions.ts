import { legalArticle as a, articleInForce, type Db, kernelProposal as p } from '@bugdeloi/db'
import { and, eq, sql } from 'drizzle-orm'
import { presqueDuNoyau } from './certificats.ts'

/** Le même instantané détermine les places occupées et le classement des constructions. */
export function instantaneCourant(liste: ReturnType<typeof presqueDuNoyau>) {
  const motifs = JSON.stringify(Object.fromEntries(liste.map((x) => [x.legiarti, x.motif])))
  return and(
    eq(p.article, a.id),
    eq(p.hash, a.textSha256),
    eq(p.abstention, sql`(${motifs}::jsonb ->> ${a.id})`),
  )
}

export function classement(db: Db, liste = presqueDuNoyau()) {
  return db.execute(sql`
 select lower(citation) as construction, count(distinct ${p.article})::int as articles
 from ${p} join ${a} on ${instantaneCourant(liste)}
 cross join lateral jsonb_array_elements_text(${p.form}->'conditions') as c(citation)
 where ${p.outcome}='hypothèse' and ${articleInForce()}
 group by 1 order by 2 desc, 1`)
}
