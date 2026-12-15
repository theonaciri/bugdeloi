#!/usr/bin/env bun
/**
 * Usine locale N0 → N1 (sans PR GitHub par lot de 30, 100 % locale).
 *
 * Pipeline asynchrone article par article :
 *   1. Sélection depuis PostgreSQL local (`legal_article` en vigueur non encore analysé).
 *   2. Génération par la Famille A (défaut : `opencode-go/deepseek-v4.1-flash` via `opencode run`).
 *      L'en-tête LEGI, la citation `>` et l'empreinte SHA-256 sont toujours ré-ancrés depuis la BDD.
 *   3. Validation mécanique instantanée : `sheetErrors()` + `catala typecheck` (Podman épinglé).
 *      En cas d'erreur mécanique, retry ciblé vers Famille A (max `--max-retries`).
 *   4. Relecture indépendante par la Famille B (défaut : `gpt-6.3-astra` effort `low` via `codex exec`).
 *      En cas de défauts signalés, 1 passe de correction par Famille A + re-validation mécanique + re-revue.
 *   5. Écriture des fiches vertes dans `corpus/analyses/<LEGIARTI>.md` et journalisation dans
 *      `.bdl/local-factory-log.jsonl`. Option `--commit` pour créer un commit groupé propre.
 *
 * Exemples :
 *   # Test rapide sur 1 article (ARM 4 cœurs)
 *   bun scripts/local-factory.ts --count 1
 *
 *   # Production sur serveur ARM 4 cœurs
 *   bun scripts/local-factory.ts --count 50 --concurrency 2 --catala-concurrency 1 --commit
 *
 *   # Production sur PC 32 cœurs
 *   bun scripts/local-factory.ts --count 300 --concurrency 16 --catala-concurrency 8 --commit
 */
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { legifranceArticleUrl } from '../packages/core/src/legi.ts'
import { and, eq, isNotNull, ne, sql } from '../packages/db/node_modules/drizzle-orm'
import { articleInForce, articleStatus, createDb, legalArticle, legalText } from '../packages/db/src/index.ts'
import { sheetErrors } from './check-sheets.ts'
import { interfaceBlock, sheetHints } from './corpus-sheet.ts'

const REPO_ROOT = resolve(import.meta.dir, '..')
const CONTAINER_ENGINE = Bun.which('podman') ? 'podman' : Bun.which('docker') ? 'docker' : null
const CATALA_IMAGE =
  process.env.BDL_CATALA_IMAGE ??
  (CONTAINER_ENGINE &&
  Bun.spawnSync([CONTAINER_ENGINE, 'image', 'exists', 'localhost/bugdeloi-catala:1.3.2']).exitCode === 0
    ? 'localhost/bugdeloi-catala:1.3.2'
    : 'ghcr.io/theonaciri/bugdeloi-catala:1.3.2')
const LOG_PATH = join(REPO_ROOT, '.bdl', 'local-factory-log.jsonl')
const LESSONS_PATH = join(REPO_ROOT, 'docs', 'notes', 'lecons-usine-locale.md')
const RAW_FEEDBACK_PATH = join(REPO_ROOT, '.bdl', 'local-factory-raw-feedback.jsonl')
const ARCHIVE_FEEDBACK_PATH = join(REPO_ROOT, '.bdl', 'local-factory-feedback-archive.jsonl')

interface Config {
  count: number
  concurrency: number
  catalaConcurrency: number
  maxRetries: number
  writer: string
  reviewer: string
  reviewerCli: 'codex' | 'opencode'
  reviewerEffort: string
  outDir: string
  source: 'auto' | 'db' | 'api' | 'file'
  site: string
  handle: string
  inputFile?: string
  code?: string
  legiarti?: string
  skipCatala: boolean
  skipReview: boolean
  noDistill: boolean
  distillOnly: boolean
  commit: boolean
}

interface RawFeedbackEntry {
  ts: string
  legiarti: string
  source: 'mechanical' | 'reviewer' | 'writer-retry'
  detail: string
  lesson?: string | null
}

interface CandidateArticle {
  id: string
  num: string | null
  codeTitle: string
  shortTitle: string | null
  dateDebut: string
  textSha256: string
  contentText: string
  notaHtml: string | null
}

interface ReviewVerdict {
  verdict: 'accept' | 'reject'
  issues: string[]
  lesson?: string | null
}

function inferFamily(model: string): string {
  const m = model.toLowerCase()
  if (m.includes('deepseek')) return 'deepseek'
  if (
    m.includes('gpt-') ||
    m.includes('o1') ||
    m.includes('o3') ||
    m.includes('astra') ||
    m.includes('openai')
  )
    return 'openai'
  if (m.includes('claude') || m.includes('anthropic')) return 'anthropic'
  if (m.includes('gemini') || m.includes('google')) return 'google'
  if (m.includes('qwen')) return 'qwen'
  if (m.includes('mistral')) return 'mistral'
  if (m.includes('llama') || m.includes('meta')) return 'meta'
  return 'local-autre'
}

function parseArgs(argv: string[]): Config {
  const cpus = availableParallelism()
  const cfg: Config = {
    count: 10,
    concurrency: cpus <= 4 ? 2 : Math.min(16, Math.max(2, Math.floor(cpus / 2))),
    catalaConcurrency: cpus <= 4 ? 1 : Math.min(8, Math.max(1, Math.floor(cpus / 4))),
    maxRetries: 2,
    writer: 'opencode-go/deepseek-v4.1-flash',
    reviewer: 'gpt-6.3-astra',
    reviewerCli: 'codex',
    reviewerEffort: 'low',
    outDir: join(REPO_ROOT, 'corpus', 'analyses'),
    source: 'auto',
    site: process.env.BDL_SITE ?? 'https://bugdeloi.theonaciri.fr',
    handle: process.env.BDL_HANDLE ?? 'theonaciri',
    skipCatala: !CONTAINER_ENGINE,
    skipReview: false,
    noDistill: false,
    distillOnly: false,
    commit: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`Argument manquant après ${a}`)
      return v
    }
    if (a === '--help' || a === '-h') {
      console.log(`Usage: bun scripts/local-factory.ts [options]
  --count <N>               Nombre d'articles à produire (défaut: 10)
  --concurrency <N>         Articles en parallèle (défaut: ${cfg.concurrency} sur ${cpus} CPU)
  --catala-concurrency <N>  Conteneurs catala typecheck max (défaut: ${cfg.catalaConcurrency})
  --max-retries <N>         Tentatives de correction mécanique (défaut: 2)
  --writer <provider/model> Modèle rédacteur opencode (défaut: ${cfg.writer})
  --reviewer <model>        Modèle relecteur indépendant (défaut: ${cfg.reviewer})
  --reviewer-cli <cli>      codex | opencode (défaut: ${cfg.reviewerCli})
  --reviewer-effort <level> Effort codex : low | medium | high (défaut: ${cfg.reviewerEffort})
  --code <SHORT>            Filtrer par code (ex. CGI, CSS, CMF, CT)
  --legiarti <ID>           Traiter un seul article précis (ex. LEGIARTI0000...)
  --source <mode>           auto | db | api | file (défaut: auto — repli HTTP si pas de Postgres)
  --site <url>              URL du guichet en mode api (défaut: ${cfg.site})
  --handle <pseudo>         Pseudo GitHub pour le guichet en mode api (défaut: ${cfg.handle})
  --input <fichier.json>    Fichier JSON d'articles (active --source file, 0 Postgres / 0 réseau)
  --out-dir <dir>           Dossier de sortie (défaut: corpus/analyses)
  --skip-catala             Sauter catala typecheck (auto si ni podman ni docker installé)
  --skip-review             Sauter la relecture indépendante (mécanique seul)
  --no-distill              Ne pas mettre à jour docs/notes/lecons-usine-locale.md en fin de lot
  --distill-only            Distiller les retours bruts en attente sans générer de nouveaux articles
  --commit                  Créer un commit groupé avec les fiches validées`)
      process.exit(0)
    } else if (a === '--count') cfg.count = Number(next())
    else if (a === '--concurrency') cfg.concurrency = Number(next())
    else if (a === '--catala-concurrency') cfg.catalaConcurrency = Number(next())
    else if (a === '--max-retries') cfg.maxRetries = Number(next())
    else if (a === '--writer') cfg.writer = next()
    else if (a === '--reviewer') cfg.reviewer = next()
    else if (a === '--reviewer-cli') {
      const v = next()
      if (v !== 'codex' && v !== 'opencode') throw new Error(`--reviewer-cli invalide : ${v}`)
      cfg.reviewerCli = v
    } else if (a === '--reviewer-effort') cfg.reviewerEffort = next()
    else if (a === '--source') {
      const v = next()
      if (v !== 'auto' && v !== 'db' && v !== 'api' && v !== 'file')
        throw new Error(`--source invalide : ${v}`)
      cfg.source = v
    } else if (a === '--site') cfg.site = next()
    else if (a === '--handle') cfg.handle = next()
    else if (a === '--input') {
      cfg.inputFile = resolve(next())
      cfg.source = 'file'
    } else if (a === '--code') cfg.code = next()
    else if (a === '--legiarti') cfg.legiarti = next()
    else if (a === '--out-dir') cfg.outDir = resolve(next())
    else if (a === '--skip-catala') cfg.skipCatala = true
    else if (a === '--skip-review') cfg.skipReview = true
    else if (a === '--no-distill') cfg.noDistill = true
    else if (a === '--distill-only') cfg.distillOnly = true
    else if (a === '--commit') cfg.commit = true
    else throw new Error(`Option inconnue : ${a}`)
  }
  return cfg
}

class Semaphore {
  private available: number
  private queue: (() => void)[] = []
  constructor(limit: number) {
    this.available = Math.max(1, limit)
  }
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.available <= 0) {
      await new Promise<void>((res) => this.queue.push(res))
    }
    this.available--
    try {
      return await fn()
    } finally {
      this.available++
      this.queue.shift()?.()
    }
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
}

/** Construit l'en-tête LEGI immuable + citation exacte en `>` (garantit le SHA-256). */
function buildHeader(article: CandidateArticle): string {
  const url = legifranceArticleUrl(article.id)
  const quote = article.contentText
    .replace(/\r\n/g, '\n')
    .trimEnd()
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n')
  const nota = article.notaHtml ? stripHtml(article.notaHtml) : ''
  return [
    `# ${article.num ? `Article ${article.num} (${article.codeTitle})` : article.id}`,
    `Source [LEGI ${article.id}](${url}) — version du ${article.dateDebut}.`,
    `Empreinte normalisée SHA-256 \`${article.textSha256}\`.`,
    quote,
    nota ? `### Note LEGI (hors empreinte)\n\n${nota}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * Extrait la partie rédigée par le LLM (`## Interface proposée` …) et la recolle sous l'en-tête
 * officiel immuable : le LLM ne peut jamais corrompre la citation `>` ni l'empreinte SHA-256.
 */
function assembleSheet(article: CandidateArticle, rawOutput: string): string {
  let body = rawOutput.trim()
  // Retire d'éventuelles balises markdown englobantes ```markdown ... ```
  const fenced = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(body)
  if (fenced?.[1]) body = fenced[1].trim()
  const idx = body.search(/^##\s+Interface\s+proposée/im)
  const clsIdx = body.search(/^##\s+Classement\s+des\s+alinéas/im)
  if (idx >= 0) {
    body = body.slice(idx).trim()
  } else if (clsIdx >= 0) {
    body = `## Interface proposée\n\nAucune (article hors périmètre).\n\n${body.slice(clsIdx).trim()}`
  }
  return `${buildHeader(article)}\n\n${body}\n`
}

async function runProcess(
  cmd: string[],
  input: string,
  timeoutMs = 180_000,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, {
    cwd: REPO_ROOT,
    stdin: new Response(input),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const timer = setTimeout(() => proc.kill(), timeoutMs)
  try {
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    return { exitCode, stdout, stderr }
  } finally {
    clearTimeout(timer)
  }
}

/** Extrait le texte final de la sortie JSON lines (ou brute) d'`opencode run`. */
function parseOpenCodeOutput(stdout: string): string {
  const lines = stdout.split('\n').filter((l) => l.trim().startsWith('{'))
  const chunks: string[] = []
  for (const line of lines) {
    try {
      const ev = JSON.parse(line) as {
        type?: string
        part?: { type?: string; text?: string }
        text?: string
      }
      if (ev.type === 'text' && ev.part?.text) chunks.push(ev.part.text)
      else if (ev.type === 'text' && ev.text) chunks.push(ev.text)
    } catch {
      // Ignore les lignes non JSON
    }
  }
  return chunks.length > 0 ? chunks.join('') : stdout
}

async function callWriter(model: string, prompt: string): Promise<string> {
  const res = await runProcess(
    ['opencode', 'run', '-m', model, '--archived', '--auto', '--format', 'json'],
    prompt,
    240_000,
  )
  if (res.exitCode !== 0) {
    throw new Error(`opencode run échoué (${res.exitCode}): ${(res.stderr || res.stdout).slice(0, 300)}`)
  }
  return parseOpenCodeOutput(res.stdout)
}

function loadLessons(): string {
  return existsSync(LESSONS_PATH) ? readFileSync(LESSONS_PATH, 'utf8').trim() : ''
}

function recordFeedback(entry: Omit<RawFeedbackEntry, 'ts'>) {
  mkdirSync(join(REPO_ROOT, '.bdl'), { recursive: true })
  appendFileSync(RAW_FEEDBACK_PATH, `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`)
}

async function callReviewerRaw(cfg: Config, prompt: string): Promise<string> {
  if (cfg.reviewerCli === 'codex') {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-rev-'))
    const outFile = join(dir, 'last.txt')
    try {
      const res = await runProcess(
        [
          'codex',
          'exec',
          '-m',
          cfg.reviewer,
          '-c',
          `model_reasoning_effort="${cfg.reviewerEffort}"`,
          '--ephemeral',
          '-s',
          'read-only',
          '--skip-git-repo-check',
          '-o',
          outFile,
          '-',
        ],
        prompt,
        240_000,
      )
      const outText = existsSync(outFile) ? readFileSync(outFile, 'utf8').trim() : ''
      if (res.exitCode !== 0 && !outText) {
        throw new Error(`codex exec échoué (${res.exitCode}): ${(res.stderr || res.stdout).slice(0, 300)}`)
      }
      return outText || res.stdout
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  return callWriter(cfg.reviewer, prompt)
}

async function callReviewer(
  cfg: Config,
  lessons: string,
  article: CandidateArticle,
  sheet: string,
): Promise<ReviewVerdict> {
  const prompt = [
    "Tu es un relecteur juridique et technique indépendant pour BugDeLoi (lecture seule, n'édite aucun fichier).",
    'Compare la fiche d’analyse N1 ci-dessous au texte officiel LEGI cité en `>`.',
    '',
    ...(lessons ? ['--- LEÇONS PARTAGÉES DES LOTS PRÉCÉDENTS ---', lessons, ''] : []),
    'Signale UNIQUEMENT les vrais défauts de fond bloquants :',
    '1. Condition inversée, oubliée ou ajoutée sans fondement dans le texte LEGI.',
    '2. Faculté (« peut se borner à… », « notamment ») transformée en obligation exclusive.',
    '3. Préconditions ou états `Inconnu`/`Absent` non vérifiés en premier avant de conclure `Respecté`/`Engagé`.',
    '4. Confusion entre fait non survenu et date inconnue (`optionnel de date` au lieu de 3 variantes).',
    '5. Bornes/planchers/plafonds faux (soustraction pouvant devenir négative sans max(0, …), borne `>` vs `>=` fausse, sortie non optionnelle pouvant être indéfinie).',
    '6. Contradiction entre le bloc `catala` et la prose des règles.',
    '',
    'Ne bloque PAS sur le style, le BOFiP ou la jurisprudence.',
    'Si un défaut relève d’un piège général utile pour les futurs articles, formule aussi une règle courte (1 phrase) dans `lesson`, sinon `null`.',
    'Réponds STRICTEMENT par un objet JSON valide sans aucun texte autour :',
    '{"verdict":"accept","issues":[],"lesson":null}',
    'ou',
    '{"verdict":"reject","issues":["Description précise du défaut 1 + correction attendue"],"lesson":"Règle générale courte ou null"}',
    '',
    `--- FICHE À RELIRE (${article.id}) ---`,
    sheet,
  ].join('\n')

  const raw = await callReviewerRaw(cfg, prompt)
  const jsonMatch = /\{[\s\S]*\}/.exec(raw)
  if (!jsonMatch) {
    throw new Error(`Réponse du relecteur non JSON : ${raw.slice(0, 200)}`)
  }
  const parsed = JSON.parse(jsonMatch[0]) as { verdict?: string; issues?: unknown; lesson?: unknown }
  const issues = Array.isArray(parsed.issues) ? parsed.issues.map(String).filter(Boolean) : []
  const lesson = typeof parsed.lesson === 'string' && parsed.lesson.trim() ? parsed.lesson.trim() : null
  const verdict = parsed.verdict === 'accept' && issues.length === 0 ? 'accept' : 'reject'
  return { verdict, issues, lesson }
}

/**
 * Distille les retours bruts (erreurs mécaniques, retries rédacteurs, remarques relecteurs)
 * dans `docs/notes/lecons-usine-locale.md` (max 25 règles dédupliquées, 1 seul appel en fin de lot).
 */
async function distillLessons(cfg: Config): Promise<boolean> {
  if (!existsSync(RAW_FEEDBACK_PATH)) return false
  const rawLines = readFileSync(RAW_FEEDBACK_PATH, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (rawLines.length === 0) return false

  const currentLessons = loadLessons()
  const prompt = [
    "Tu maintiens la mémoire partagée `docs/notes/lecons-usine-locale.md` pour l'usine locale BugDeLoi (partagée entre agents rédacteurs et relecteurs).",
    'Fusionne les nouveaux retours ci-dessous dans le fichier actuel en respectant STRICTEMENT ces règles :',
    '1. Garde exactement la structure Markdown (`# Leçons partagées…`, citation d’en-tête, `## Syntaxe Catala`, `## Pièges juridiques et modélisation`).',
    '2. **Maximum 25 puces au total** (fusionne les doublons, remplace les règles trop vagues par des formulations précises).',
    '3. N’ajoute QUE des règles générales réutilisables issues des erreurs/remarques concrètes (jamais de cas isolé propre à un seul article, jamais de doctrine BOFiP ni de jurisprudence).',
    '4. Si les nouveaux retours sont déjà couverts par les règles existantes, renvoie le fichier tel quel sans l’allonger.',
    '5. Réponds UNIQUEMENT par le contenu Markdown complet du fichier, sans balises ``` autour ni commentaire.',
    '',
    '--- FICHIER ACTUEL (`docs/notes/lecons-usine-locale.md`) ---',
    currentLessons,
    '',
    `--- NOUVEAUX RETOURS (${rawLines.length} entrées) ---`,
    rawLines.slice(-60).join('\n'),
  ].join('\n')

  console.log(
    `[local-factory] Distillation de ${rawLines.length} retour(s) vers docs/notes/lecons-usine-locale.md…`,
  )
  let updated = (await callReviewerRaw(cfg, prompt)).trim()
  const fenced = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(updated)
  if (fenced?.[1]) updated = fenced[1].trim()

  if (!updated.startsWith('# ') || !updated.includes('## Syntaxe Catala')) {
    console.warn('[local-factory] Distillation ignorée : sortie mal formée.')
    return false
  }
  const bulletCount = updated.split('\n').filter((l) => /^\s*-\s+/.test(l)).length
  if (bulletCount === 0 || bulletCount > 30) {
    console.warn(`[local-factory] Distillation ignorée : nombre de règles hors bornes (${bulletCount}).`)
    return false
  }

  const changed = updated.trim() !== currentLessons.trim()
  if (changed) {
    writeFileSync(LESSONS_PATH, `${updated}\n`, 'utf8')
    console.log(`[local-factory] Leçons partagées mises à jour (${bulletCount} règles).`)
  } else {
    console.log('[local-factory] Leçons partagées déjà à jour (aucune nouvelle règle nécessaire).')
  }
  appendFileSync(ARCHIVE_FEEDBACK_PATH, `${rawLines.join('\n')}\n`)
  rmSync(RAW_FEEDBACK_PATH, { force: true })
  return changed
}

/** Vérifie le bloc ```catala d'une fiche dans le conteneur Catala 1.3.2 épinglé. */
async function catalaTypecheck(
  catalaSem: Semaphore,
  legiarti: string,
  catalaCode: string,
): Promise<string | null> {
  if (!CONTAINER_ENGINE) return null
  return catalaSem.run(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bdl-cat-'))
    const file = join(dir, `${legiarti}.catala_fr`)
    try {
      const wrapped = `# Interface\n\n\`\`\`catala\n${catalaCode.trim()}\n\`\`\`\n`
      writeFileSync(file, wrapped, 'utf8')
      chmodSync(dir, 0o755)
      chmodSync(file, 0o644)
      const res = await runProcess(
        [
          CONTAINER_ENGINE,
          'run',
          '--rm',
          '--pull=never',
          '--network=none',
          '--read-only',
          '--cpus=1',
          '--memory=512m',
          '--tmpfs',
          '/tmp:rw,nodev,nosuid,size=64m,mode=1777',
          '-v',
          `${dir}:/work:ro`,
          CATALA_IMAGE,
          'catala',
          'typecheck',
          '--no-stdlib',
          '--color=never',
          `/work/${legiarti}.catala_fr`,
        ],
        '',
        60_000,
      )
      if (res.exitCode === 0) return null
      return (res.stderr || res.stdout).trim()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

async function validateMechanically(
  cfg: Config,
  catalaSem: Semaphore,
  article: CandidateArticle,
  sheet: string,
): Promise<{ errors: string[]; hints: string[] }> {
  const filename = `${article.id}.md`
  const errors = sheetErrors(
    filename,
    sheet,
    { textSha256: article.textSha256, dateDebut: article.dateDebut },
    true,
  )
  const hints = sheetHints(sheet)
  if (errors.length === 0 && !cfg.skipCatala) {
    const block = interfaceBlock(sheet)
    if (block) {
      const catalaErr = await catalaTypecheck(catalaSem, article.id, block)
      if (catalaErr) errors.push(`catala typecheck a échoué :\n${catalaErr}`)
    }
  }
  return { errors, hints }
}

function buildWriterPrompt(
  guide: string,
  lessons: string,
  article: CandidateArticle,
  previousSheet?: string,
  feedback?: string[],
): string {
  const header = buildHeader(article)
  if (!previousSheet) {
    return [
      'Tu es un agent analyste BugDeLoi. Ne lance aucun outil ni commande shell : réponds directement par le contenu Markdown des sections `## Interface proposée` et `## Classement des alinéas` uniquement.',
      '',
      '--- GUIDE D’ANALYSE ---',
      guide,
      '',
      ...(lessons ? ['--- LEÇONS PARTAGÉES DES LOTS PRÉCÉDENTS ---', lessons, ''] : []),
      '--- ARTICLE À ANALYSER (en-tête déjà fixé, ne le réécris pas) ---',
      header,
      '',
      'Réponds UNIQUEMENT par les sections `## Interface proposée` et `## Classement des alinéas` (en français, sans texte avant ni après).',
    ].join('\n')
  }
  return [
    'Corrige la fiche d’analyse N1 ci-dessous pour résoudre TOUS les défauts signalés. Ne lance aucun outil : réponds directement par les sections `## Interface proposée` et `## Classement des alinéas` corrigées (sans réécrire l’en-tête LEGI).',
    '',
    ...(lessons ? ['--- LEÇONS PARTAGÉES DES LOTS PRÉCÉDENTS ---', lessons, ''] : []),
    '--- DÉFAUTS À CORRIGER ---',
    ...(feedback ?? []).map((f, i) => `${i + 1}. ${f}`),
    '',
    '--- FICHE ACTUELLE ---',
    previousSheet,
    '',
    'Réponds UNIQUEMENT par les sections `## Interface proposée` et `## Classement des alinéas` corrigées.',
  ].join('\n')
}

function existingSheetIds(outDir: string): Set<string> {
  const existing = new Set<string>()
  if (existsSync(outDir)) {
    const glob = new Bun.Glob('LEGIARTI*.md')
    for (const f of glob.scanSync(outDir)) {
      const m = /^(LEGIARTI\d{12})/.exec(f)
      if (m?.[1]) existing.add(m[1])
    }
  }
  return existing
}

async function fetchCandidatesFromDb(cfg: Config, existing: Set<string>): Promise<CandidateArticle[]> {
  const { db, sql: client } = createDb()
  try {
    const conditions = [
      articleInForce(),
      isNotNull(legalArticle.sectionId),
      isNotNull(legalArticle.num),
      eq(legalArticle.type, 'AUTONOME'),
      ne(legalArticle.contentText, ''),
      sql`case when octet_length(${legalArticle.contentText}) <= 32
        then ${legalArticle.contentText} !~* '^(article )?réservé[. ]*$' else true end`,
    ]
    if (cfg.legiarti) {
      conditions.push(eq(legalArticle.id, cfg.legiarti))
    } else {
      conditions.push(
        sql`not exists (select 1 from ${articleStatus}
          where ${articleStatus.articleId} = ${legalArticle.id} and ${articleStatus.level} <> 'N0')`,
      )
    }
    if (cfg.code) {
      conditions.push(eq(legalText.shortTitle, cfg.code))
    }

    const rows = await db
      .select({
        id: legalArticle.id,
        num: legalArticle.num,
        codeTitle: legalText.title,
        shortTitle: legalText.shortTitle,
        dateDebut: legalArticle.dateDebut,
        textSha256: legalArticle.textSha256,
        contentText: legalArticle.contentText,
        notaHtml: legalArticle.notaHtml,
      })
      .from(legalArticle)
      .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
      .where(and(...conditions))
      .orderBy(legalArticle.id)
      .limit(cfg.legiarti ? 1 : cfg.count * 3 + 50)

    const filtered: CandidateArticle[] = []
    for (const r of rows) {
      if (!cfg.legiarti && existing.has(r.id)) continue
      if (!r.dateDebut) continue
      filtered.push({
        id: r.id,
        num: r.num,
        codeTitle: r.codeTitle,
        shortTitle: r.shortTitle,
        dateDebut: r.dateDebut,
        textSha256: r.textSha256,
        contentText: r.contentText,
        notaHtml: r.notaHtml,
      })
      if (filtered.length >= cfg.count) break
    }
    return filtered
  } finally {
    await client.end()
  }
}

async function fetchCandidatesFromApi(
  cfg: Config,
  writerFamily: string,
  existing: Set<string>,
): Promise<CandidateArticle[]> {
  const base = cfg.site.replace(/\/+$/, '')
  const out: CandidateArticle[] = []
  const seen = new Set(existing)
  while (out.length < cfg.count) {
    const batchSize = Math.min(20, cfg.count - out.length)
    const url = `${base}/desk/next?role=analyst&limit=${batchSize}&handle=${encodeURIComponent(cfg.handle)}&family=${encodeURIComponent(writerFamily)}`
    const res = await fetch(url)
    if (res.status === 429) {
      const waitSec = Math.min(60, Math.max(2, Number(res.headers.get('retry-after')) || 5))
      console.log(`[local-factory] Limite guichet (429), pause ${waitSec}s…`)
      await Bun.sleep(waitSec * 1000)
      continue
    }
    if (!res.ok) {
      throw new Error(`Guichet ${url} a répondu HTTP ${res.status} : ${(await res.text()).slice(0, 200)}`)
    }
    const data = (await res.json()) as {
      tasks?: {
        task?: {
          legal_units?: { legiarti?: string; date_debut?: string; text_sha256?: string; text?: string }[]
          context_pack?: {
            text?: string
            article_number?: string | null
            code_title?: string
            nota?: string | null
          }
        }
      }[]
    }
    const items = data.tasks ?? []
    if (items.length === 0) break
    let added = 0
    for (const item of items) {
      const unit = item.task?.legal_units?.[0]
      const ctx = item.task?.context_pack
      const text = ctx?.text ?? unit?.text
      if (!unit?.legiarti || !unit.date_debut || !unit.text_sha256 || !text) continue
      if (seen.has(unit.legiarti)) continue
      seen.add(unit.legiarti)
      added++
      out.push({
        id: unit.legiarti,
        num: ctx?.article_number ?? null,
        codeTitle: ctx?.code_title ?? '',
        shortTitle: null,
        dateDebut: unit.date_debut,
        textSha256: unit.text_sha256,
        contentText: text,
        notaHtml: ctx?.nota ?? null,
      })
      if (out.length >= cfg.count) break
    }
    if (added === 0 || items.length < batchSize) break
  }
  return out
}

async function fetchCandidates(cfg: Config, writerFamily: string): Promise<CandidateArticle[]> {
  const existing = existingSheetIds(cfg.outDir)
  if (cfg.source === 'file') {
    if (!cfg.inputFile) throw new Error('--input requis avec --source file')
    const all = JSON.parse(readFileSync(cfg.inputFile, 'utf8')) as CandidateArticle[]
    return all.filter((a) => !existing.has(a.id)).slice(0, cfg.count)
  }
  if (cfg.source === 'api') {
    return fetchCandidatesFromApi(cfg, writerFamily, existing)
  }
  try {
    return await fetchCandidatesFromDb(cfg, existing)
  } catch (err) {
    if (cfg.source === 'db') throw err
    console.log(
      `[local-factory] PostgreSQL local indisponible (${err instanceof Error ? err.message.split('\n')[0] : String(err)}), bascule automatique sur l'API ${cfg.site}`,
    )
    return fetchCandidatesFromApi(cfg, writerFamily, existing)
  }
}

async function processArticle(
  cfg: Config,
  guide: string,
  lessons: string,
  catalaSem: Semaphore,
  article: CandidateArticle,
): Promise<{ id: string; ok: boolean; reason?: string; retries: number; durationMs: number }> {
  const t0 = Date.now()
  let retries = 0
  let sheet = ''
  let feedback: string[] | undefined

  // Phase 1 : Génération + boucle mécanique
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    const prompt = buildWriterPrompt(guide, lessons, article, attempt > 0 ? sheet : undefined, feedback)
    const raw = await callWriter(cfg.writer, prompt)
    sheet = assembleSheet(article, raw)
    const { errors, hints } = await validateMechanically(cfg, catalaSem, article, sheet)
    if (errors.length === 0) {
      if (attempt > 0 && feedback?.length) {
        recordFeedback({
          legiarti: article.id,
          source: 'writer-retry',
          detail: `Corrigé après retry mécanique : ${feedback[0]?.slice(0, 200)}`,
        })
      }
      feedback = hints.length > 0 ? hints : undefined
      break
    }
    retries++
    feedback = errors
    recordFeedback({
      legiarti: article.id,
      source: 'mechanical',
      detail: errors[0]?.slice(0, 260) ?? 'Erreur mécanique',
    })
    if (attempt === cfg.maxRetries) {
      return {
        id: article.id,
        ok: false,
        reason: `Échec mécanique après ${attempt + 1} essais : ${errors[0]?.slice(0, 180)}`,
        retries,
        durationMs: Date.now() - t0,
      }
    }
  }

  // Phase 2 : Relecture indépendante d'une autre famille
  if (!cfg.skipReview) {
    const review1 = await callReviewer(cfg, lessons, article, sheet)
    if (review1.verdict === 'reject') {
      recordFeedback({
        legiarti: article.id,
        source: 'reviewer',
        detail: review1.issues.join(' | ').slice(0, 320),
        lesson: review1.lesson,
      })
      retries++
      const fixRaw = await callWriter(
        cfg.writer,
        buildWriterPrompt(guide, lessons, article, sheet, review1.issues),
      )
      sheet = assembleSheet(article, fixRaw)
      const mech2 = await validateMechanically(cfg, catalaSem, article, sheet)
      if (mech2.errors.length > 0) {
        recordFeedback({
          legiarti: article.id,
          source: 'mechanical',
          detail: `Post-revue : ${mech2.errors[0]?.slice(0, 240)}`,
        })
        return {
          id: article.id,
          ok: false,
          reason: `Échec mécanique post-revue : ${mech2.errors[0]?.slice(0, 180)}`,
          retries,
          durationMs: Date.now() - t0,
        }
      }
      const review2 = await callReviewer(cfg, lessons, article, sheet)
      if (review2.verdict === 'reject') {
        recordFeedback({
          legiarti: article.id,
          source: 'reviewer',
          detail: `2e revue : ${review2.issues.join(' | ').slice(0, 300)}`,
          lesson: review2.lesson,
        })
        return {
          id: article.id,
          ok: false,
          reason: `Refusé en 2e revue : ${review2.issues[0]?.slice(0, 180)}`,
          retries,
          durationMs: Date.now() - t0,
        }
      }
    } else if (review1.lesson) {
      recordFeedback({
        legiarti: article.id,
        source: 'reviewer',
        detail: 'Accepté avec recommandation générale',
        lesson: review1.lesson,
      })
    }
  }

  mkdirSync(cfg.outDir, { recursive: true })
  writeFileSync(join(cfg.outDir, `${article.id}.md`), sheet, 'utf8')
  return { id: article.id, ok: true, retries, durationMs: Date.now() - t0 }
}

async function main() {
  const cfg = parseArgs(process.argv.slice(2))
  const writerFamily = inferFamily(cfg.writer)
  const reviewerFamily = inferFamily(cfg.reviewer)
  if (!cfg.skipReview && writerFamily === reviewerFamily) {
    throw new Error(
      `AGENTS.md §1.3 : le relecteur (${cfg.reviewer}, famille ${reviewerFamily}) doit être d'une autre famille que le rédacteur (${cfg.writer}, famille ${writerFamily}).`,
    )
  }

  if (cfg.distillOnly) {
    await distillLessons(cfg)
    return
  }

  const guide = readFileSync(join(REPO_ROOT, 'tools', 'bdl.guide-analyst.md'), 'utf8')
  const lessons = loadLessons()
  const candidates = await fetchCandidates(cfg, writerFamily)
  if (candidates.length === 0) {
    console.log('Aucun article candidat trouvé.')
    return
  }

  console.log(
    `[local-factory] ${candidates.length} article(s) | writer=${cfg.writer} (${writerFamily}) | reviewer=${cfg.skipReview ? 'désactivé' : `${cfg.reviewer} (${reviewerFamily}, ${cfg.reviewerCli}/${cfg.reviewerEffort})`} | concurrency=${cfg.concurrency} | catala=${cfg.skipCatala ? 'désactivé (check-sheets seul)' : `${cfg.catalaConcurrency} (${CONTAINER_ENGINE})`}`,
  )

  const catalaSem = new Semaphore(cfg.catalaConcurrency)
  const workerSem = new Semaphore(cfg.concurrency)
  mkdirSync(join(REPO_ROOT, '.bdl'), { recursive: true })

  const results = await Promise.all(
    candidates.map((article) =>
      workerSem.run(async () => {
        try {
          const r = await processArticle(cfg, guide, lessons, catalaSem, article)
          const mark = r.ok ? 'OK' : 'KO'
          console.log(
            `[${mark}] ${article.id} (${article.shortTitle ?? ''} ${article.num ?? ''}) — ${(r.durationMs / 1000).toFixed(1)}s, retries=${r.retries}${r.reason ? ` | ${r.reason}` : ''}`,
          )
          appendFileSync(
            LOG_PATH,
            `${JSON.stringify({ ts: new Date().toISOString(), ...r, writer: cfg.writer, writerFamily, reviewer: cfg.skipReview ? null : cfg.reviewer, reviewerFamily: cfg.skipReview ? null : reviewerFamily })}\n`,
          )
          return r
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          console.error(`[ERR] ${article.id} : ${reason}`)
          return { id: article.id, ok: false, reason, retries: 0, durationMs: 0 }
        }
      }),
    ),
  )

  const accepted = results.filter((r) => r.ok)
  const rejected = results.filter((r) => !r.ok)
  console.log(
    `[local-factory] Terminé : ${accepted.length}/${results.length} acceptés, ${rejected.length} écartés.`,
  )

  let lessonsUpdated = false
  if (!cfg.noDistill && !cfg.skipReview) {
    lessonsUpdated = await distillLessons(cfg)
  }

  if (cfg.commit && (accepted.length > 0 || lessonsUpdated)) {
    const files = [
      ...accepted.map((r) => join(cfg.outDir, `${r.id}.md`)),
      ...(lessonsUpdated ? [LESSONS_PATH] : []),
    ]
    const add = await runProcess(['git', 'add', ...files], '')
    if (add.exitCode !== 0) throw new Error(`git add échoué : ${add.stderr}`)
    const trailers = [
      `BugDeLoi-Role: analyst`,
      `BugDeLoi-Family: ${writerFamily}`,
      `BugDeLoi-Model: ${cfg.writer}`,
      ...(cfg.skipReview
        ? []
        : [`BugDeLoi-Reviewer-Family: ${reviewerFamily}`, `BugDeLoi-Reviewer-Model: ${cfg.reviewer}`]),
    ].join('\n')
    const msg = `Analyser ${accepted.length} article(s) via usine locale\n\n${trailers}\n`
    const commit = await runProcess(['git', 'commit', '-m', msg], '')
    if (commit.exitCode !== 0) throw new Error(`git commit échoué : ${commit.stderr}`)
    console.log(`[local-factory] Commit créé : ${commit.stdout.trim().split('\n')[0]}`)
  }
}

await main()
