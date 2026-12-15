#!/usr/bin/env bun
/**
 * Contrôle des fiches d'analyse ajoutées ou modifiées par une PR, avant fusion.
 *
 *   bun scripts/check-sheets.ts --base <commit> [--emit-dir <dossier>]
 *   bun scripts/check-sheets.ts --files <fiche.md>... [--emit-dir <dossier>] [--offline]
 *
 * L'empreinte écrite dans une fiche ne prouve rien seule : elle est calculée sur le texte que la fiche
 * cite. Chaque fiche touchée est donc comparée à l'enregistrement LEGI publié par le site (empreinte et
 * date de version), sauf avec `--offline` (contrôle local sans accès réseau). Une fiche nouvelle calculable
 * ou mixte déclare son interface dans un bloc ```catala ; `--emit-dir` écrit ces blocs pour que la CI ou
 * `tools/bdl.sh check` les passe au vérificateur de types de Catala.
 * Codes de sortie : 0 conforme, 1 refusé, 2 texte LEGI injoignable (panne, à relancer).
 */
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import {
  citedText,
  interfaceBlock,
  RESERVED,
  sheetConsistencyErrors,
  sheetHash,
  sheetHints,
  sheetNeedsInterface,
  sheetVersion,
} from './corpus-sheet.ts'

export interface LegiRecord {
  textSha256: string
  dateDebut: string
}

const sheetName = /^(LEGIARTI\d{12})(?:\.v(\d+))?\.md$/

/** Motifs de refus d'une fiche face à l'enregistrement LEGI (`null` : inconnu ; `undefined` : hors ligne). */
export function sheetErrors(
  path: string,
  sheet: string,
  record: LegiRecord | null | undefined,
  isNew: boolean,
): string[] {
  const errors: string[] = []
  const fail = (message: string) => errors.push(`${path} : ${message}`)
  const matched = sheetName.exec(basename(path))
  if (!matched) return [`${path} : nom attendu LEGIARTI…​.md ou LEGIARTI….vN.md.`]
  const versionNum = matched[2] ? Number(matched[2]) : 1
  if (citedText(sheet) === null)
    fail('empreinte SHA-256 absente ou différente de celle du texte cité en `>`.')
  if (record === null) fail('article inconnu de la base LEGI du site.')
  else if (record !== undefined) {
    if (sheetHash(sheet) !== record.textSha256)
      fail(`le texte cité diffère de LEGI (empreinte attendue ${record.textSha256}).`)
    if (sheetVersion(sheet) !== record.dateDebut)
      fail(`l'en-tête doit dire « version du ${record.dateDebut} » (date de début LEGI).`)
  } else if (sheetVersion(sheet) === null) {
    fail("l'en-tête doit indiquer « version du AAAA-MM-JJ ».")
  }
  if (sheet.includes('\uFFFD') || /appr\?\?ciation/i.test(sheet))
    fail('caractères UTF-8 corrompus détectés (« \uFFFD » ou « appr??ciation »).')
  const markdown = sheet.replace(/<!--[\s\S]*?-->/g, '')
  const block = interfaceBlock(markdown)
  if (isNew && block === null && sheetNeedsInterface(markdown))
    fail(
      'une fiche nouvelle calculable ou mixte déclare son interface dans un bloc ```catala. Si l’article est hors périmètre, la section « Classement » dit « hors périmètre » et n’emploie ni « calculable » seul ni « entrée d’appréciation ».',
    )
  if (block === null && /^ {0,3}```catala[ \t]*\r?$/m.test(markdown))
    fail('bloc ```catala non fermé : il manque la ligne de fermeture ```.')
  if (block) {
    for (const match of block.matchAll(
      /^\s*(data|input|output|entrada|salida)\s+(\S+)\s*:?\s*contenu\b/gim,
    )) {
      fail(`mot-clé « ${match[1]} » non français : écris « donnée », « entrée » ou « résultat ».`)
    }
    for (const match of block.matchAll(/^\s*(donnée|entrée|résultat|interne)\s+([^\s:]+):\s+contenu\b/gm)) {
      fail(`syntaxe Catala invalide : retire « : » après « ${match[2]} » devant « contenu ».`)
    }
    for (const match of block.matchAll(/^\s*(?:donnée|entrée|résultat)\s+(\S+)\s+contenu\b/gm)) {
      if (match[1] && RESERVED.has(match[1])) fail(`« ${match[1]} » est un mot réservé de Catala.`)
    }
    for (const match of block.matchAll(/^\s*(donnée|entrée|résultat)\s+(\S+)\s+(?!contenu\b)(\S+)/gm)) {
      fail(`syntaxe Catala invalide : « ${match[1]} ${match[2]} ${match[3]} » doit utiliser « contenu ».`)
    }
    if (/^\s*déclaration\s+énumération\s+\S+\s*\{/m.test(block))
      fail('syntaxe Catala invalide : un nom d’énumération est suivi de « : », jamais de « { ».')
    const blockLines = block.split('\n').map((rawLine) => rawLine.replace(/#.*/, '').trimEnd())
    const upperIdent = /^\p{Lu}[\p{L}\p{N}_']*$/u
    const lowerIdent = /^[\p{Ll}_][\p{L}\p{N}_']*$/u
    let currentDeclKind: 'scope' | 'enum' | 'structure' | null = null
    let currentDeclName: string | null = null
    let scopeVars = new Set<string>()
    for (const [index, line] of blockLines.entries()) {
      const missingDecl = /^(énumération|structure)\s+\p{Lu}/u.exec(line)
      if (missingDecl?.[1])
        fail(`syntaxe Catala invalide : écris « déclaration ${missingDecl[1]} … » pour déclarer un type.`)
      const declHead =
        /^\s*déclaration\s+(champ d'application|énumération|structure)\s+([^\s:{]+)\s*:?$/.exec(line)
      if (declHead?.[1] && declHead[2]) {
        currentDeclKind =
          declHead[1] === "champ d'application"
            ? 'scope'
            : declHead[1] === 'énumération'
              ? 'enum'
              : 'structure'
        const validDeclName = upperIdent.test(declHead[2])
        currentDeclName = validDeclName ? declHead[2] : null
        scopeVars = new Set<string>()
        if (!/@v\d+$/.test(declHead[2]) && !validDeclName)
          fail(
            `identifiant Catala invalide « ${declHead[2]} » : seuls les lettres, chiffres, « _ » et « ' » sont admis, en commençant par une majuscule.`,
          )
      } else if (/^\S/.test(line)) {
        currentDeclKind = null
        currentDeclName = null
      }
      if (currentDeclKind === 'scope' && /^\s+assertion\b/.test(line))
        fail(
          "syntaxe Catala invalide : « assertion » n’est pas admise dans un bloc « déclaration champ d'application » (elle va dans le corps du champ d’application).",
        )
      if (/^\s*champ\s+\S+\s+contenu\s/.test(line))
        fail('syntaxe Catala invalide : déclare chaque champ de structure avec « donnée nom contenu type ».')
      if (/^\s*\|\s+\p{Lu}/u.test(line))
        fail('syntaxe Catala invalide : une variante commence par « -- », pas par une barre verticale.')
      if (/^\s*déclaration\s+champ d'application\s*:/.test(line))
        fail('syntaxe Catala invalide : donne au champ d’application le nom proposé dans la fiche.')
      if (/^\s*déclaration\s+champ d'application\s+\S+@v\d+\s*:?$/.test(line))
        fail('syntaxe Catala invalide : garde la version @vN dans la prose et retire-la du nom Catala.')
      if (
        /^\s*déclaration\s+(?:champ d'application|énumération|structure)\s+[\p{L}_][\p{L}\p{N}_']*$/u.test(
          line,
        ) &&
        !blockLines
          .slice(index + 1)
          .find((next) => next.trim() !== '')
          ?.trimStart()
          .startsWith(':')
      )
        fail('syntaxe Catala invalide : termine la déclaration par « : ».')
      const postfix = /^\s*(?:donnée|entrée|résultat|champ)\s+\S+\s+contenu\s+(\S+)\s+optionnel$/.exec(line)
      if (postfix)
        fail(`syntaxe Catala invalide : écris « optionnel de ${postfix[1]} » avant de soumettre la fiche.`)
      if (/^\s*variante\s+\S/.test(line))
        fail(
          'syntaxe Catala invalide : « variante » n’existe pas ; écris une variante d’énumération « -- Nom ».',
        )
      if (/^\s*--\s+\S+\s*:/.test(line))
        fail('syntaxe Catala invalide : une variante d’énumération ne se termine pas par « : ».')
      const opt = /^\s*(?:donnée|entrée|résultat)\s+\S+\s+contenu\s+optionnel\s+(?!de\b)(\S+)/.exec(line)
      if (opt?.[1])
        fail(`syntaxe Catala invalide : « optionnel ${opt[1]} » doit s’écrire « optionnel de ${opt[1]} ».`)
      const lst = /^\s*(?:donnée|entrée|résultat)\s+\S+\s+contenu\s+liste\s+(?!de\b)(\S+)/.exec(line)
      if (lst?.[1])
        fail(`syntaxe Catala invalide : « liste ${lst[1]} » doit s’écrire « liste de ${lst[1]} ».`)
      const memberDecl =
        /^\s+(?:entrée|résultat|interne|donnée)\s+([^\s:]+):?\s+(?:contenu|condition|champ d'application)\b/.exec(
          line,
        )
      if (memberDecl?.[1]) {
        const varName = memberDecl[1]
        if (!lowerIdent.test(varName) && !varName.includes('\uFFFD') && !/appr\?\?ciation/i.test(varName))
          fail(
            `identifiant Catala invalide « ${varName} » : seuls les lettres, chiffres, « _ » et « ' » sont admis, en commençant par une minuscule ou « _ ».`,
          )
        if (currentDeclKind === 'scope') {
          if (scopeVars.has(varName))
            fail(`variable « ${varName} » déclarée deux fois dans le même champ d'application.`)
          scopeVars.add(varName)
        }
      }
      if (currentDeclKind === 'enum') {
        const varMatch = /^\s*--\s+([^\s:]+)/.exec(line)
        if (varMatch?.[1] && !upperIdent.test(varMatch[1]))
          fail(
            `variante Catala invalide « ${varMatch[1]} » : seuls les lettres, chiffres, « _ » et « ' » sont admis, en commençant par une majuscule.`,
          )
      }
      if ((currentDeclKind === 'enum' || currentDeclKind === 'structure') && currentDeclName) {
        const contentPart = /\bcontenu\s+(.+)$/.exec(line)?.[1]
        if (
          contentPart &&
          new RegExp(`(?<![\\p{L}\\p{N}_'.])${currentDeclName}(?![\\p{L}\\p{N}_'.])`, 'u').test(contentPart)
        )
          fail(
            `type récursif « ${currentDeclName} » interdit par Catala : un type ne peut pas se référencer lui-même.`,
          )
      }
    }
    const seenVariants = new Map<string, string>()
    let currentEnum: string | null = null
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/#.*/, '').trimEnd()
      const enumHead = /^\s*déclaration\s+énumération\s+([^\s:]+)\s*(?::|$)/.exec(line)
      if (enumHead?.[1]) {
        currentEnum = enumHead[1]
        continue
      }
      if (/^\s*déclaration\s/.test(line)) {
        currentEnum = null
        continue
      }
      if (currentEnum) {
        const variant = /^\s*--\s+([^\s:]+)/.exec(line)?.[1]
        if (variant) {
          const prev = seenVariants.get(variant)
          if (prev && prev !== currentEnum) {
            fail(`variante d'énumération « ${variant} » dupliquée entre « ${prev} » et « ${currentEnum} ».`)
          } else if (prev === currentEnum) {
            fail(`variante « ${variant} » déclarée deux fois dans l'énumération « ${currentEnum} ».`)
          }
          seenVariants.set(variant, currentEnum)
        }
      }
    }
    // Catala refuse deux déclarations du même nom, par exemple une énumération nommée comme le champ
    // d'application : le contrôle de types de la CI échoue alors sans dire quelle fiche corriger.
    const declared = new Map<string, string>()
    const kinds: Record<string, string> = {
      énumération: "l'énumération",
      structure: 'la structure',
      "champ d'application": "le champ d'application",
    }
    for (const match of block.matchAll(
      /^\s*déclaration\s+(énumération|structure|champ d'application)\s+([\p{L}_][\p{L}\p{N}_']*)/gmu,
    )) {
      const [, kind = '', name = ''] = match
      const prev = declared.get(name)
      if (prev)
        fail(
          `« ${name} » nomme à la fois ${prev} et ${kinds[kind]} : Catala refuse deux déclarations du même nom ; renomme l'une d'elles.`,
        )
      else declared.set(name, kinds[kind] ?? kind)
    }
    const unknownTypes = new Set<string>()
    for (const line of blockLines) {
      const contentPart = /\bcontenu\s+(.+)$/.exec(line)?.[1]
      if (!contentPart) continue
      const typeMatch = /^(?:(?:optionnel|liste)\s+de\s+)*([^\s.,()]+)/.exec(contentPart.trim())
      const typeName = typeMatch?.[1]
      if (
        typeName &&
        upperIdent.test(typeName) &&
        !declared.has(typeName) &&
        !unknownTypes.has(typeName) &&
        !contentPart.includes(`${typeName}.`)
      ) {
        unknownTypes.add(typeName)
        fail(`type « ${typeName} » non déclaré dans ce bloc d’interface.`)
      }
    }
    const englishOption = /\bSome\s+(?:true|false|\()/.exec(sheet)
    if (englishOption) {
      fail(
        `syntaxe anglaise « ${englishOption[0]} » : en Catala français, écris « Présent contenu vrai », « Présent contenu faux » ou « Présent contenu … ».`,
      )
    }
    const interfaceSection =
      markdown
        .replace(/\r\n/g, '\n')
        .split(/^##\s+Interface[^\n]*\n/im)[1]
        ?.split(/^##\s+/m)[0] ?? ''
    const announcedName = /`(\p{Lu}[\p{L}\p{N}_']*)@v\d+`/u.exec(
      interfaceSection.split('```catala')[0] ?? '',
    )?.[1]
    const declaredScopes = [...declared.entries()]
      .filter(([, kind]) => kind === "le champ d'application")
      .map(([name]) => name)
    if (announcedName && declaredScopes.length === 1 && declaredScopes[0] !== announcedName) {
      fail(
        `le nom d'interface « ${announcedName}@v… » ne correspond pas au champ d'application déclaré « ${declaredScopes[0]} ».`,
      )
    }
  }
  for (const message of sheetConsistencyErrors(sheet, versionNum)) fail(message)
  return errors
}

/** Sortie de « git diff --name-status -z » : état et chemin de chaque fiche `.md` touchée. */
export function changedSheets(output: string): { status: string; path: string }[] {
  const fields = output.split('\0')
  const changes: { status: string; path: string }[] = []
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [status = '', path = ''] = fields.slice(i, i + 2)
    if (path.endsWith('.md')) changes.push({ status, path })
  }
  return changes
}

class Unreachable extends Error {}

/** Enregistrement LEGI publié par le site, en respectant sa limite de débit. */
export async function fetchRecord(
  origin: string,
  legiarti: string,
  request: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = Bun.sleep,
): Promise<LegiRecord | null> {
  let failure = ''
  for (let attempt = 0; attempt < 8; attempt++) {
    let pause = 2000 * (attempt + 1)
    try {
      const response = await request(`${origin}/api/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'get_article', arguments: { legiarti } },
        }),
        signal: AbortSignal.timeout(20_000),
      })
      if (response.ok) {
        const body = (await response.json()) as {
          result?: { isError?: boolean; content?: { text?: string }[] }
        }
        const text = body.result?.content?.[0]?.text
        if (text === undefined) throw new Error('réponse sans contenu')
        if (body.result?.isError) throw new Error(text.slice(0, 200))
        const record = JSON.parse(text) as Partial<LegiRecord> & { article?: null }
        // Le site répond « { article: null } » pour un article qu'il ne connaît pas : un refus, pas une panne.
        if (record.article === null) return null
        if (typeof record.textSha256 !== 'string' || typeof record.dateDebut !== 'string')
          throw new Error('enregistrement incomplet')
        return { textSha256: record.textSha256, dateDebut: record.dateDebut }
      }
      failure = `HTTP ${response.status}`
      const retryAfter = Number(response.headers.get('retry-after'))
      if (retryAfter > 0) pause = Math.min(retryAfter, 60) * 1000
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
    await wait(pause)
  }
  throw new Unreachable(`${legiarti} : ${failure}`)
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function listArguments(name: string): string[] {
  const index = process.argv.indexOf(name)
  if (index < 0) return []
  const values: string[] = []
  for (let i = index + 1; i < process.argv.length; i++) {
    const arg = process.argv[i]
    if (!arg || arg.startsWith('--')) break
    values.push(arg)
  }
  return values
}

/** Résout une référence Git explicite (erreur si introuvable) ou la première référence de repli existante. */
export function resolveBaseRef(base?: string, cwd: string = process.cwd()): string | null {
  if (base) {
    const verify = Bun.spawnSync(['git', 'rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd })
    if (verify.exitCode !== 0) throw new Error(`Référence --base introuvable dans Git : ${base}.`)
    return base
  }
  for (const ref of ['upstream/main', 'origin/main', 'HEAD']) {
    const verify = Bun.spawnSync(['git', 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd })
    if (verify.exitCode === 0) return ref
  }
  return null
}

/** Détermine si une fiche sélectionnée par `--files` est nouvelle (`A`) ou déjà présente (`M`) dans Git. */
export function explicitSheetStatus(filePath: string, base?: string, cwd: string = process.cwd()): 'A' | 'M' {
  const ref = resolveBaseRef(base, cwd)
  const rel = relative(cwd, resolve(cwd, filePath)).replaceAll('\\', '/')
  if (!ref || rel.startsWith('..') || rel.startsWith('/')) return 'A'
  const exists = Bun.spawnSync(['git', 'cat-file', '-e', `${ref}:${rel}`], { cwd })
  return exists.exitCode === 0 ? 'M' : 'A'
}

// Un identifiant peut avoir plusieurs fiches. Ne mutualiser que dans cette exécution.
export async function fetchRecords(
  origin: string,
  ids: string[],
  request: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = Bun.sleep,
) {
  const records = new Map<string, LegiRecord | null>()
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100)
    for (let attempt = 0; attempt < 8; attempt++) {
      let delay = 2000 * (attempt + 1)
      try {
        const response = await request(`${origin}/api/legi?ids=${batch.join(',')}`, {
          signal: AbortSignal.timeout(20_000),
          cache: 'no-store',
        })
        if (response.status === 404 || response.status === 405) {
          // Compatibilité avec les instances qui ne proposent encore que MCP.
          for (const id of batch) records.set(id, await fetchRecord(origin, id, request, wait))
          break
        }
        if (!response.ok) {
          const retry = Number(response.headers.get('retry-after'))
          if (retry > 0) delay = retry * 1000
          throw new Error(`HTTP ${response.status}`)
        }
        const data = (await response.json()) as Record<string, (LegiRecord & { id: string }) | null>
        for (const id of batch) {
          const row = data[id]
          if (
            row !== null &&
            (row?.id !== id || typeof row.textSha256 !== 'string' || typeof row.dateDebut !== 'string')
          )
            throw new Error(`${id} : réponse incomplète`)
          records.set(id, row)
        }
        break
      } catch (error) {
        if (error instanceof Unreachable) throw error
        if (attempt === 7) throw new Unreachable(error instanceof Error ? error.message : String(error))
        await wait(delay)
      }
    }
  }
  return records
}

if (import.meta.main) {
  const base = argument('--base')
  const explicitFiles = listArguments('--files')
  const offline = process.argv.includes('--offline')
  const validBase = Boolean(base && /^[0-9a-f]{7,40}$|^[\w./-]+$/.test(base) && !base.startsWith('-'))
  if (explicitFiles.length === 0 && !validBase) {
    console.error(
      'Usage : bun scripts/check-sheets.ts --base <commit> | --files <fiche.md>... [--emit-dir <dossier>] [--offline]',
    )
    process.exit(1)
  }
  if (base && !validBase) {
    console.error('Référence --base invalide.')
    process.exit(1)
  }
  let baseRef: string | null = null
  try {
    baseRef = resolveBaseRef(base)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
  const emitDir = argument('--emit-dir')
  const origin = (process.env.BDL_ORIGIN ?? 'https://bugdeloi.theonaciri.fr').replace(/\/$/, '')
  let changes: { status: string; path: string }[]
  if (explicitFiles.length > 0) {
    changes = explicitFiles.map((path) => ({ status: explicitSheetStatus(path, base), path }))
  } else {
    const diff = Bun.spawnSync([
      'git',
      'diff',
      '--name-status',
      '-z',
      '--no-renames',
      '--diff-filter=AMT',
      base as string,
      'HEAD',
      '--',
      'corpus/analyses',
    ])
    if (diff.exitCode !== 0) {
      console.error(diff.stderr.toString())
      process.exit(2)
    }
    changes = changedSheets(diff.stdout.toString())
  }
  const errors: string[] = []
  const hints: string[] = []
  const readable = []
  for (const { status, path } of changes) {
    // Un lien symbolique ferait contrôler un autre fichier que celui que la PR ajoute.
    let sheet: string
    try {
      if (!lstatSync(path).isFile()) throw new Error('pas un fichier ordinaire')
      sheet = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
    } catch (error) {
      console.error(
        `[N1 ECHEC] ${path} : fiche illisible (${error instanceof Error ? error.message : String(error)}).`,
      )
      continue
    }
    const legiarti = sheetName.exec(basename(path))?.[1]
    readable.push({ status, path, sheet, legiarti })
  }
  const ids = readable.flatMap(({ legiarti }) => legiarti ?? [])
  let records: Map<string, LegiRecord | null>
  try {
    records = await fetchRecords(origin, offline ? [] : ids)
  } catch (error) {
    if (!(error instanceof Unreachable)) throw error
    console.error(`[N1 PANNE] Texte LEGI injoignable : ${error.message}`)
    process.exit(2)
  }
  for (const { status, path, sheet, legiarti } of readable) {
    const record = offline ? undefined : (records.get(legiarti ?? '') ?? null)
    // Une fiche reclassée sur place de « hors périmètre » vers calculable/mixte doit aussi déclarer son bloc Catala.
    let requiresBlock = status === 'A'
    if (!requiresBlock && baseRef) {
      const rel = relative(process.cwd(), resolve(path)).replaceAll('\\', '/')
      if (!rel.startsWith('..') && !rel.startsWith('/')) {
        const prev = Bun.spawnSync(['git', 'show', `${baseRef}:${rel}`])
        if (prev.exitCode === 0 && !sheetNeedsInterface(prev.stdout.toString())) {
          requiresBlock = true
        }
      }
    }
    errors.push(...sheetErrors(path, sheet, record, requiresBlock))
    for (const hint of sheetHints(sheet)) hints.push(`${path} : ${hint}`)
    const block = interfaceBlock(sheet)
    if (emitDir && block) {
      const name = `${basename(path, '.md').replace('.', '_')}.catala_fr`
      writeFileSync(join(emitDir, name), `## Interface\n\n\`\`\`catala\n${block.trimEnd()}\n\`\`\`\n`)
    }
  }
  for (const hint of hints) console.error(`[À RELIRE] ${hint}`)
  if (hints.length)
    console.error(
      'Ces points sont des indices, pas des refus : corrige la fiche, ou écris-y pourquoi elle est juste.',
    )
  if (errors.length || readable.length !== changes.length) {
    for (const error of errors) console.error(`[N1 ECHEC] ${error}`)
    process.exit(1)
  }
  console.error(
    `[OK] ${changes.length} fiche(s) vérifiée(s)${offline ? ' (hors ligne)' : ', conformes à LEGI'}.`,
  )
}
