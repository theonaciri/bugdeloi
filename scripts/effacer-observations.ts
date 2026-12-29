#!/usr/bin/env bun
/**
 * Efface l'explication privée des observations reçues il y a plus de 12 mois, avec la clé de renvoi.
 * Les éléments publics (type, article, version, passage, date, état) restent. Lancé chaque nuit par
 * scripts/nightly-sync.sh. Usage : bun scripts/effacer-observations.ts
 */
import { createSql, databaseUrl } from '../packages/db/src/index.ts'

export async function eraseOldExplanations(sql: Pick<ReturnType<typeof createSql>, 'unsafe'>) {
  const result = await sql.unsafe(`
    update observation set explanation = null, request_key = null
    where created_at < now() - interval '12 months' and (explanation is not null or request_key is not null)`)
  return result.count
}

if (import.meta.main) {
  const sql = createSql(databaseUrl(), { max: 1 })
  try {
    console.log(`explications effacées : ${await eraseOldExplanations(sql)}`)
  } finally {
    await sql.end()
  }
}
