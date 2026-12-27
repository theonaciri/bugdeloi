#!/usr/bin/env bun
/**
 * Chaîne mécanique de promotion du corpus Catala (`corpus/`):
 * - N1 Ancré : vérifie que le titre `#### Article …|LEGIARTI…` correspond à un article en vigueur
 *   en base LEGI, que le texte officiel est présent verbatim (normalisé) et qu'au moins un bloc
 *   ```catala contient une déclaration/définition/règle.
 * - N2 Compilé : exécute `clerk test` dans le bac à sable Catala 1.3.2 épinglé sans réseau.
 * - Isolation : un article dont le texte LEGI a changé, abrogé ou en double est mis de côté et signalé ;
 *   les autres sont promus. Avec `--check-only`, tout article mis de côté fait échouer le contrôle.
 * - Promotion : met à jour `article_status` au niveau `N2` et publie un événement dans `event`
 *   (diffusé en direct via PostgreSQL LISTEN/NOTIFY -> SSE).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { and, eq, inArray, sql } from '../packages/db/node_modules/drizzle-orm'
import {
  articleInForce,
  articleStatus,
  createDb,
  event,
  legalArticle,
  legalText,
} from '../packages/db/src/index.ts'
import { runInSandbox } from '../packages/runner/src/index.ts'
import { n4ContestFlags, runN4Checks } from './check-n4.ts'
import { runOracleChecks } from './check-oracles.ts'
import { sheetHash } from './corpus-sheet.ts'
import { type SetAside, splitByLegi, suspiciousSetAside } from './lib/promotion-isolation.ts'
import { echecEssais, lotsParDossiers, stagedPath, withStagedCorpus } from './stage-corpus.ts'

const checkOnly = process.argv.includes('--check-only')
const workdir = 'corpus'
const files = Array.from(new Bun.Glob('**/*.catala_fr').scanSync({ cwd: workdir })).sort()

if (files.length === 0) {
  console.error('Aucun fichier .catala_fr trouvé dans corpus/.')
  process.exit(1)
}

interface ParsedFile {
  file: string
  legiarti: string
  prose: string
  hasCatalaCode: boolean
  sheetSha256: string | null
}

/** Empreinte annoncée par la fiche `vN` d'un article, ou `null` sans fiche. */
function sheetSha(legiarti: string, version: number): string | null {
  const path = join(workdir, `analyses/${legiarti}${version > 1 ? `.v${version}` : ''}.md`)
  return existsSync(path) ? sheetHash(readFileSync(path, 'utf8')) : null
}

const sheetVersions = new Map<string, number>()
for (const file of new Bun.Glob('analyses/LEGIARTI*.v*.md').scanSync({ cwd: workdir })) {
  const [, id, version] = /(LEGIARTI\d{12})\.v(\d+)\.md$/.exec(file) ?? []
  if (id) sheetVersions.set(id, Math.max(sheetVersions.get(id) ?? 1, Number(version)))
}
const latestSheet = (legiarti: string) => sheetVersions.get(legiarti) ?? 1

const parsed: ParsedFile[] = []
const aside: SetAside[] = []
const seenLegiarti = new Map<string, string>()
const seenSymbols = new Map<string, string>()
const declRe = /^\s*déclaration\s+(structure|énumération|champ d'application)\s+([^\s:]+)\s*:/gm

filesLoop: for (const file of files) {
  const raw = readFileSync(join(workdir, file), 'utf8')
  const isInterface = file.startsWith('interfaces/')
  const headings = [...raw.matchAll(/^#{1,6}\s+.*\|(LEGIARTI\d+)\s*$/gm)].map((m) => m[1]).filter(Boolean)
  if (!isInterface && headings.length === 0) {
    aside.push({ file, legiarti: null, reason: 'heading', detail: 'en-tête LEGIARTI introuvable' })
    continue
  }
  const codeBlocks = [...raw.matchAll(/```catala\n([\s\S]*?)```/g)].map((m) => m[1] ?? '')
  const hasCatalaCode = codeBlocks.some((b) =>
    /\b(déclaration|champ d'application|définition|règle|assertion)\b/.test(b),
  )
  if (!hasCatalaCode) {
    aside.push({ file, legiarti: null, reason: 'code', detail: 'aucun bloc Catala formalisé' })
    continue
  }

  const symbols = new Set<string>()
  for (const block of codeBlocks) {
    for (const match of block.matchAll(declRe)) {
      const kind = match[1]
      const name = match[2]
      if (!kind || !name || name.startsWith('Test')) continue
      const key = `${kind} ${name}`
      const prev = seenSymbols.get(key)
      if (prev && prev !== file) {
        aside.push({
          file,
          legiarti: null,
          reason: 'duplicate',
          detail: `« ${key} » est déjà défini dans ${prev}`,
        })
        continue filesLoop
      }
      symbols.add(key)
    }
  }

  const prose = raw.replace(/```catala[\s\S]*?```/g, ' ')
  const twice = headings.find((id) => (seenLegiarti.get(id) ?? file) !== file)
  if (twice) {
    const detail = `déjà formalisé dans ${seenLegiarti.get(twice)}`
    aside.push({ file, legiarti: twice, reason: 'duplicate', detail })
    continue
  }
  for (const key of symbols) seenSymbols.set(key, file)
  for (const legiarti of headings) {
    seenLegiarti.set(legiarti, file)
    // Même lecture que check-corpus-pr.ts : la version citée est celle de la phrase « Interface `Nom@vN` ».
    const cited = Number(/Interface `[^`]+@v(\d+)`/.exec(prose)?.[1] ?? 1)
    parsed.push({ file, legiarti, prose, hasCatalaCode, sheetSha256: sheetSha(legiarti, cited) })
  }
}

console.log(
  `[N1] Anti-doublon : ${seenLegiarti.size} LEGIARTI uniques et ${seenSymbols.size} déclarations Catala uniques.`,
)

// 1. Contrôle N2 : clerk test dans le bac à sable Catala 1.3.2 épinglé
// (peut être ignoré via --skip-clerk lors des déploiements : la CI a déjà exécuté clerk test sur la PR).
const setAsideFiles = new Set(aside.map((a) => a.file))
const testable = files.filter((file) => !setAsideFiles.has(file))
const skipClerk = process.argv.includes('--skip-clerk')
if (skipClerk) {
  console.log(`[N2] clerk test ignoré (--skip-clerk, vérifié en CI) pour ${testable.length} fichier(s).`)
} else {
  console.log(
    `[N2] Exécution de clerk test sur ${testable.length} fichier(s) dans le bac à sable Catala 1.3.2…`,
  )
  for (const lot of lotsParDossiers(testable)) {
    const sandbox = await withStagedCorpus(
      workdir,
      (staged) =>
        runInSandbox({
          workdir: staged,
          command: ['clerk', 'test', '--color=never', ...lot.map(stagedPath)],
          timeoutMs: 300_000,
          memoryMb: 1536,
          cpus: 2,
          network: false,
        }),
      lot,
    )
    process.stdout.write(sandbox.stdout)
    process.stderr.write(sandbox.stderr)
    const echec = echecEssais(lot, sandbox)
    if (echec) {
      console.error(`[N2 ECHEC] ${echec}.`)
      process.exit(sandbox.exitCode || 1)
    }
  }
}

// 2. Contrôle N1 contre la base LEGI locale + promotion en N2
const { db, sql: client } = createDb()
try {
  const ids = parsed.map((p) => p.legiarti)
  const rows = await db
    .select({
      id: legalArticle.id,
      num: legalArticle.num,
      code: legalText.shortTitle,
      contentText: legalArticle.contentText,
      textSha256: legalArticle.textSha256,
    })
    .from(legalArticle)
    .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
    .where(and(inArray(legalArticle.id, ids), articleInForce()))

  const byId = new Map(rows.map((r) => [r.id, r]))
  const promoted: { id: string; code: string; num: string; file: string }[] = []

  const split = splitByLegi(parsed, byId)
  aside.push(...split.aside)
  for (const item of split.valid) {
    const dbRow = byId.get(item.legiarti)
    if (dbRow) promoted.push({ id: dbRow.id, code: dbRow.code, num: dbRow.num ?? '', file: item.file })
  }
  for (const { file, legiarti, detail } of aside) {
    console.warn(`[MIS DE CÔTÉ] ${legiarti ?? 'fichier'} (${file}) : ${detail}.`)
  }
  // Une base vide ou une ingestion cassée mettrait tout de côté : là, on s'arrête.
  if (suspiciousSetAside(promoted.length, aside.length)) {
    console.error(
      `[ECHEC] ${aside.length} mises de côté pour ${promoted.length} articles valides : lot suspect.`,
    )
    process.exit(1)
  }

  const oracleRes = await runOracleChecks(workdir)
  if (!oracleRes.ok) {
    for (const err of oracleRes.errors) {
      console.error(`[N3 ECHEC] ${err}`)
    }
    // Un oracle peut échouer à cause d'un article mis de côté : les niveaux N1 et N2 avancent quand même.
    if (aside.length === 0 || checkOnly) process.exit(1)
    console.warn('[N3] Aucun nouveau niveau N3 pour ce passage.')
    oracleRes.eligibleN3 = []
  }

  const n4Res = runN4Checks(workdir)
  if (!n4Res.ok) {
    for (const err of n4Res.errors) {
      console.error(`[N4 ECHEC] ${err}`)
    }
    process.exit(1)
  }

  if (checkOnly) {
    if (aside.length > 0) {
      console.error(`[ECHEC --check-only] ${aside.length} article(s) mis de côté.`)
      process.exit(1)
    }
    console.log(
      `\n[OK --check-only] ${promoted.length} articles vérifiés (N1 anti-doublon + verbatim LEGI + N2 clerk test), ${oracleRes.eligibleN3.length} articles éligibles N3 (${oracleRes.executedCases} cas d'oracle), ${n4Res.eligibleN4.length} éligibles N4 (${n4Res.contestedN4.length} contestés).`,
    )
    process.exit(0)
  }

  const HIGHER_THAN_N2 = new Set(['N3', 'N4', 'REF'])
  const HIGHER_THAN_N3 = new Set(['N4', 'REF'])
  // Un oracle ou un dossier N4 commun à un article mis de côté repose en partie sur l'ancien texte : il
  // n'accorde de nouveau niveau à aucun des articles qu'il couvre.
  const asideIds = new Set(aside.map((a) => a.legiarti).filter((id) => id !== null))
  const staleOracles = new Set(
    [...new Set(oracleRes.eligibleN3.flatMap((e) => e.oracleFiles))].filter((file) => {
      // `oracleFiles` part de la racine du dépôt (« corpus/oracles/… »).
      const yaml = asideIds.size > 0 ? readFileSync(file, 'utf8') : ''
      return [...asideIds].some((id) => yaml.includes(id))
    }),
  )
  const staleManifests = new Set(
    n4Res.eligibleN4.filter((e) => asideIds.has(e.legiarti)).map((e) => e.manifestId),
  )
  const eligibleN3ById = new Map(
    oracleRes.eligibleN3
      .filter((e) => !e.oracleFiles.some((file) => staleOracles.has(file)))
      .map((e) => [e.legiarti, e]),
  )
  const n4ById = new Map(
    n4Res.eligibleN4.filter((e) => !staleManifests.has(e.manifestId)).map((e) => [e.legiarti, e]),
  )
  const contestedN4ById = new Map(n4Res.contestedN4.map((e) => [e.legiarti, e]))
  const promotedN2: typeof promoted = []
  const promotedN3: { id: string; code: string; num: string; cases: number; sources: string[] }[] = []
  const promotedN4: { id: string; code: string; num: string; mutationPct: number; diffCases: number }[] = []

  const now = new Date()
  await db.transaction(async (tx) => {
    // Relire les niveaux après le verrou afin qu'un rejeu concurrent n'annonce pas les mêmes promotions.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi:promote-corpus'))`)
    const existing = await tx
      .select({
        articleId: articleStatus.articleId,
        level: articleStatus.level,
        flags: articleStatus.flags,
        evidence: articleStatus.evidence,
      })
      .from(articleStatus)
      .where(
        inArray(
          articleStatus.articleId,
          promoted.map((art) => art.id),
        ),
      )
    const existingById = new Map(existing.map((row) => [row.articleId, row]))
    // Le niveau acquis reste affiché, mais la preuve dit qu'elle porte sur un texte dépassé.
    if (asideIds.size > 0)
      await tx
        .update(articleStatus)
        .set({
          evidence: sql`${articleStatus.evidence} || ${JSON.stringify({ outdated: { noted_at: now.toISOString() } })}::jsonb`,
        })
        .where(
          and(
            inArray(articleStatus.articleId, [...asideIds]),
            sql`not (${articleStatus.evidence} ? 'outdated')`,
          ),
        )
    for (const art of promoted) {
      const current = existingById.get(art.id)
      const prevEvidence =
        current?.evidence && typeof current.evidence === 'object'
          ? (current.evidence as Record<string, unknown>)
          : {}
      const n3Info = eligibleN3ById.get(art.id)
      const n4Info = n4ById.get(art.id)
      const contestation = contestedN4ById.get(art.id)
      const { flags, addedByN4 } = n4ContestFlags(
        current?.flags ?? [],
        prevEvidence.n4_contest_flag_added === true,
        !!contestation,
      )
      const nextLevel =
        current && flags.includes('contested')
          ? current.level
          : n4Info && (n3Info || n4Info.crossFamily)
            ? current && current.level === 'REF'
              ? current.level
              : 'N4'
            : n3Info
              ? current && HIGHER_THAN_N3.has(current.level)
                ? current.level
                : 'N3'
              : current && HIGHER_THAN_N2.has(current.level)
                ? current.level
                : 'N2'
      if ((!current || current.level === 'N0' || current.level === 'N1') && nextLevel !== current?.level)
        promotedN2.push(art)

      const evidence: Record<string, unknown> = {
        ...prevEvidence,
        corpus: {
          file: `corpus/${art.file}`,
          legiarti: art.id,
          n1_anchor: true,
          n2_clerk_test: 'passed',
          verified_at: now.toISOString(),
        },
      }
      // N2 et N3 viennent d'être rejoués. N4 lit des rapports antérieurs : la mention reste tant que son dossier
      // n'est pas plus récent que l'écart.
      const noted = (evidence.outdated as { noted_at?: string } | undefined)?.noted_at
      const n4Redone = n4Info && noted && n4Info.redteamOpenedAt > noted.slice(0, 10)
      if (nextLevel === 'N2' || (nextLevel === 'N3' && n3Info) || n4Redone) delete evidence.outdated
      if (n3Info) {
        evidence.oracles = {
          files: n3Info.oracleFiles,
          total_cases: n3Info.totalCases,
          non_llm_cases: n3Info.nonLlmCases,
          sources: n3Info.sources,
          verified_at: now.toISOString(),
        }
        if (nextLevel === 'N3' && current?.level !== nextLevel) {
          promotedN3.push({
            id: art.id,
            code: art.code,
            num: art.num,
            cases: n3Info.totalCases,
            sources: n3Info.sources,
          })
        }
      }
      if (contestation) {
        evidence.n4 = {
          manifest_id: contestation.manifestId,
          eligible: false,
          ...(contestation.objection ? { objection: contestation.objection } : {}),
          ...(contestation.acceptedCounterexamples > 0
            ? { accepted_counterexamples: contestation.acceptedCounterexamples }
            : {}),
        }
        evidence.n4_contest_flag_added = addedByN4
      } else {
        delete evidence.n4_contest_flag_added
        if (prevEvidence.n4_contest_flag_added !== undefined) delete evidence.n4
      }
      if (n4Info) {
        evidence.n4 = {
          manifest_id: n4Info.manifestId,
          differential_cases: n4Info.differentialCases,
          unexplained_divergences: n4Info.unexplainedDivergences,
          mutation_score_pct: n4Info.mutationScorePct,
          redteam_opened_at: n4Info.redteamOpenedAt,
          eligible: true,
          verified_at: now.toISOString(),
        }
        if (nextLevel === 'N4' && current?.level !== nextLevel) {
          promotedN4.push({
            id: art.id,
            code: art.code,
            num: art.num,
            mutationPct: n4Info.mutationScorePct,
            diffCases: n4Info.differentialCases,
          })
        }
      }

      await tx
        .insert(articleStatus)
        .values({
          articleId: art.id,
          level: nextLevel,
          flags,
          evidence,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: articleStatus.articleId,
          set: {
            level: nextLevel,
            flags,
            evidence,
            updatedAt: now,
          },
        })
    }

    if (promotedN2.length > 0) {
      await tx.insert(event).values({
        type: 'article_promoted',
        actor: 'system:corpus',
        summary: `${promotedN2.length} articles promus au niveau N2 Compilé (${promotedN2.map((p) => `${p.code} ${p.num}`).join(', ')})`,
        payload: {
          level: 'N2',
          count: promotedN2.length,
          articles: promotedN2,
        },
      })
    }

    if (promotedN3.length > 0) {
      await tx.insert(event).values({
        type: 'oracle.promoted',
        actor: 'system:oracles',
        summary: `${promotedN3.length} articles promus au niveau N3 Testé (${promotedN3.map((p) => `${p.code} ${p.num}`).join(', ')})`,
        payload: {
          level: 'N3',
          count: promotedN3.length,
          executed_cases: oracleRes.executedCases,
          articles: promotedN3,
        },
      })
    }

    if (promotedN4.length > 0) {
      await tx.insert(event).values({
        type: 'n4.promoted',
        actor: 'system:n4',
        summary: `${promotedN4.length} articles promus au niveau N4 Éprouvé (${promotedN4.map((p) => `${p.code} ${p.num}`).join(', ')})`,
        payload: {
          level: 'N4',
          count: promotedN4.length,
          articles: promotedN4,
        },
      })
    }
  })

  // Promotion N1 Analysé depuis corpus/analyses/LEGIARTI*.md (sans jamais rétrograder N2..N4 / REF)
  const analysisFiles = Array.from(new Bun.Glob('analyses/LEGIARTI*.md').scanSync({ cwd: workdir })).sort()
  const analysisIds = analysisFiles
    .map((f) => /^analyses\/(LEGIARTI\d{12})\.md$/.exec(f)?.[1])
    .filter((id): id is string => Boolean(id))

  let promotedN1 = 0
  if (analysisIds.length > 0) {
    const inForceAnalyses = await db
      .select({ id: legalArticle.id, textSha256: legalArticle.textSha256 })
      .from(legalArticle)
      .where(and(inArray(legalArticle.id, analysisIds), articleInForce()))
      // N1 exige l'empreinte LEGI courante : celle de la dernière version de la fiche.
      .then((rows) => rows.filter((row) => sheetSha(row.id, latestSheet(row.id)) === row.textSha256))
    const nowN1 = new Date()
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi:promote-corpus'))`)
      const existingStatuses = await tx
        .select({
          articleId: articleStatus.articleId,
          level: articleStatus.level,
          flags: articleStatus.flags,
          evidence: articleStatus.evidence,
        })
        .from(articleStatus)
        .where(
          inArray(
            articleStatus.articleId,
            inForceAnalyses.map((r) => r.id),
          ),
        )
      const statusById = new Map(existingStatuses.map((s) => [s.articleId, s]))

      for (const row of inForceAnalyses) {
        const current = statusById.get(row.id)
        if (current && (current.level !== 'N0' || current.flags.includes('contested'))) continue
        const prevEvidence =
          current?.evidence && typeof current.evidence === 'object'
            ? (current.evidence as Record<string, unknown>)
            : {}
        const evidence = {
          ...prevEvidence,
          analysis: {
            file: `corpus/analyses/${row.id}${latestSheet(row.id) > 1 ? `.v${latestSheet(row.id)}` : ''}.md`,
            verified_at: nowN1.toISOString(),
          },
        }
        const updated = await tx
          .insert(articleStatus)
          .values({
            articleId: row.id,
            level: 'N1',
            evidence,
            updatedAt: nowN1,
          })
          .onConflictDoUpdate({
            target: articleStatus.articleId,
            setWhere: eq(articleStatus.level, 'N0'),
            set: {
              level: 'N1',
              evidence,
              updatedAt: nowN1,
            },
          })
          .returning({ id: articleStatus.articleId })
        promotedN1 += updated.length
      }
    })
  }

  console.log(
    `\n[OK] ${promoted.length} articles contrôlés, ${aside.length} mis de côté, ${promotedN2.length} passages au niveau N2 Compilé, ${promotedN3.length} au niveau N3 Testé, ${promotedN4.length} au niveau N4 Éprouvé et ${promotedN1} au niveau N1 Analysé.`,
  )
  // Seulement ce qui change : la liste complète écrivait plus de 300 000 lignes de journal par jour.
  for (const [niveau, l] of [
    ['N2', promotedN2],
    ['N3', promotedN3],
    ['N4', promotedN4],
  ] as const)
    for (const art of l.slice(0, 50)) console.log(`  - ${art.code} ${art.num} (${art.id}) → ${niveau}`)
} finally {
  await client.end({ timeout: 5 })
}
