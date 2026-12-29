/**
 * Prédicats SQL partagés. Doivent rester équivalents aux règles JS de @bugdeloi/core.
 */
import { LEGI_OPEN_END, NEVER_IN_FORCE_ETATS } from '@bugdeloi/core/legi'
import { REVIEW_ATTEMPTS, REVIEW_DAYS } from '@bugdeloi/core/observations'
import { type SQL, sql } from 'drizzle-orm'
import { legalArticle, legiState } from './schema.ts'

/**
 * Observations qui attendent un examen : même règle pour le programme et pour l'attente annoncée au formulaire.
 * SQL fixe, sans paramètre, sur les alias `o` (observation) et `r` (observation_review, jointure à gauche).
 */
export const REVIEW_PENDING = `o.ai_consent and o.review_slot = 'programme' and o.explanation is not null and o.state = 'recue'
  and r.outcome is null and r.closed is null and coalesce(r.attempts, 0) < ${REVIEW_ATTEMPTS}
  and o.created_at > now() - interval '${REVIEW_DAYS} days'`

/**
 * « Article en vigueur » (équivalent de `isInForce` de @bugdeloi/core/legi), évalué à la date de
 * projection de son code (`legi_state.as_of`, celle de l'arbre des sections), ou à `asOf` si fourni.
 * À utiliser dans toute requête sur `legal_article` non aliasée.
 */
export function articleInForce(asOf?: string): SQL {
  const date = asOf
    ? sql`${asOf}::date`
    : sql`coalesce((select ${legiState.asOf} from ${legiState} where ${legiState.textId} = ${legalArticle.textId}), current_date)`
  const excluded = sql.join(
    NEVER_IN_FORCE_ETATS.map((e) => sql`${e}`),
    sql`, `,
  )
  const openEnd = sql`(${legalArticle.dateFin} is null or ${legalArticle.dateFin} = ${LEGI_OPEN_END}::date)`
  return sql`(coalesce(${legalArticle.etat}, '') not in (${excluded})
    and not (coalesce(${legalArticle.etat}, '') = 'MODIFIE' and ${openEnd})
    and ${legalArticle.dateDebut} <= ${date}
    and (${legalArticle.dateFin} is null or ${legalArticle.dateFin} = ${LEGI_OPEN_END}::date or ${date} < ${legalArticle.dateFin}))`
}
