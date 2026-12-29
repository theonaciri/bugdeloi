import { legalArticle, legalText } from '@bugdeloi/db'
import { eq, inArray } from 'drizzle-orm'
import { type ReferencedItem, type TextView, textRefs, textViews } from '../finding-texts.ts'
import { db } from './db.ts'

/** Lecture seule des versions citées, par leur identifiant LEGIARTI. */
export async function findingTexts(
  item: ReferencedItem & { excerpts: { before: string; marked: string; after: string }[] },
  database = db(),
): Promise<TextView[]> {
  const refs = textRefs(item)
  if (!refs.length) return []
  const rows = await database
    .select({
      id: legalArticle.id,
      num: legalArticle.num,
      codeTitle: legalText.title,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      etat: legalArticle.etat,
      contentText: legalArticle.contentText,
      textSha256: legalArticle.textSha256,
    })
    .from(legalArticle)
    .leftJoin(legalText, eq(legalText.id, legalArticle.textId))
    .where(
      inArray(
        legalArticle.id,
        refs.map((r) => r.id),
      ),
    )
  return textViews(refs, rows, item.excerpts)
}
