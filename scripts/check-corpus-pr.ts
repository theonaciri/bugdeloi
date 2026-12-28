#!/usr/bin/env bun
/**
 * Contrôle léger du corpus Catala (sans PostgreSQL requis), conçu pour les contributeurs externes
 * et la CI GitHub Actions sur les Pull Requests touchant `corpus/`.
 *
 * Vérifie :
 * - Présence d'un en-tête `#### Article …|LEGIARTI…` pour chaque fichier hors `interfaces/`
 * - Présence d'au moins un bloc ```catala avec une déclaration/définition/règle
 * - Unicité de chaque `LEGIARTI` dans tout `corpus/`
 * - Unicité de chaque déclaration Catala (structure, énumération, champ d'application hors Test*)
 * - Toute traduction a une fiche d'analyse (`corpus/analyses/<LEGIARTI>.md`) dont la citation en `>`
 *   a l'empreinte annoncée : sinon le contrôle échoue (il ne saute jamais une vérification en silence).
 *   Le texte cité figure à l'identique dans le fichier, le champ d'application de l'interface figée est
 *   déclaré, et la borne de `date_d_application` est la date de version de la fiche. Sans base LEGI :
 *   `check-sheets.ts` compare les fiches nouvelles à LEGI en CI, `promote-corpus` recontrôle après fusion.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  assertionsPrincipales,
  extraireInvariants,
  invariantsManquants,
  messageInvariant,
} from '../packages/core/src/invariants.ts'
import { normalizeLegalText } from '../packages/core/src/legi.ts'
import {
  extractModuleTypes,
  extractScopeSchema,
  generateOracleCatalaFile,
  interfaceScopeName,
  isIndependentOracle,
  type ModuleTypes,
  mergeImportedTypes,
  type ScopeSchema,
  validateOracleCases,
} from '../packages/core/src/oracles.ts'
import { lireDeclaration } from '../packages/core/src/traduction.ts'
import { testsWithoutAssertion } from './catala-test-assertions.ts'
import { cached, corpusSnapshot, remember } from './check-corpus-cache.ts'
import { inputProblems } from './check-inputs.ts'
import { runN4Checks } from './check-n4.ts'
import { indexSheets, interfaceTarget, readCorpusBase } from './corpus-interface-migration.ts'
import { checkOracleRebinding, type OracleMigration } from './corpus-oracle-rebinding.ts'
import {
  boundsVersion,
  citedText,
  interfaceBlock,
  RESERVED,
  sheetNeedsInterface,
  sheetVersion,
} from './corpus-sheet.ts'

// Même lecture pour les fiches, les traductions et les déclarations utilisées par les oracles.
function readCorpusText(path: string): string {
  return readRaw(path).replaceAll('\r\n', '\n')
}

/**
 * Déclarations Catala d'un texte, par en-tête (`déclaration structure X:`) : lignes sans commentaire ni
 * espaces de tête. Pour un champ d'application, seules ses entrées et ses sorties comptent (l'interface) ;
 * ses variables `interne` relèvent de la traduction.
 */
function declarations(code: string): Map<string, string> {
  const found = new Map<string, string>()
  let head: string | null = null
  let body: string[] = []
  let internal = false
  const flush = () => {
    if (head) found.set(head, body.join('\n'))
    head = null
    body = []
  }
  for (const rawLine of code.split('\n')) {
    const line = rawLine.replace(/#.*/, '').trimEnd()
    if (/^déclaration\s/.test(line)) {
      flush()
      head = line.trim()
    } else if (head && /^\s+\S/.test(line)) {
      const content = line.trim()
      // Une variable interne peut se poursuivre sur la ligne suivante (« dépend de … ») : elle en fait partie.
      internal = /^interne\s/.test(content) || (internal && /^dépend de\s/.test(content))
      if (!internal) body.push(content.replace(/\s+/g, ' '))
    } else if (head && line.trim() !== '') {
      flush()
    }
  }
  flush()
  return found
}

/** Texte officiel et interface figée d'une fiche d'analyse, si sa citation a l'empreinte annoncée. */
function frozenAnalysis(path: string): {
  text: string
  date: string | null
  scope: string | null
  version: string | null
  file: string
  declared: Map<string, string> | null
} | null {
  const fiche = readCorpusText(path)
  const text = citedText(fiche)
  if (text === null) return null
  const section = fiche.split(/^##\s+Interface[^\n]*\n/im)[1]?.split(/^##\s+/m)[0] ?? ''
  const block = interfaceBlock(fiche)
  const prose = section.replace(/```catala[ \t]*\n[\s\S]*?```/g, ' ')
  const named = /`(\p{Lu}[\p{L}\p{N}_]*)@(v\d+)`/u.exec(prose)
  return {
    text,
    date: sheetVersion(fiche),
    scope: named?.[1] ?? null,
    version: named ? `${named[1]}@${named[2]}` : null,
    file: path,
    declared: block ? declarations(block) : null,
  }
}

// Traductions antérieures aux fiches d'analyse. Liste fermée : une nouvelle traduction exige une fiche.
// Faute de fiche, l'empreinte épingle tout le texte hors blocs Catala (normalisé), relevé le 2026-12-11
// après comparaison de chaque article cité à la projection LEGI. La changer exige de recomparer à LEGI.
const WITHOUT_SHEET = new Map([
  [
    'cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr',
    '2e80bd298cab18ccda83c6c13723e43e2da47515339948298e943ebf0d379128',
  ],
  [
    'cgi/livre1/partie1/titre2/chapitre1/section5/i/a/article_278.catala_fr',
    'ec6570e3db29c75bfaa3bab4b15c6b9aeb19a651fe274713fea1b7bbddfcf074',
  ],
  [
    'cgi/livre1/partie1/titre2/chapitre1/section5/i/article_278-0.catala_fr',
    '7b9665c40501279eb5e83a34ba6a9b8508f80489ea3dd9511562e62edd7499dc',
  ],
  [
    'cgi/livre1/partie1/titre4/chapitre1/section2/vi/a/6/article_757-c.catala_fr',
    'c7c2a659c10fc0ff12e98750a7fc595d6e49d1baf706360b2f33a37112c09f27',
  ],
  [
    'cgi/livre1/partie1/titre4/chapitre1/section2/vi/b/2/b/3/article_775.catala_fr',
    'c30518ec325e00cef4a792ebfd0199ae7883c717cf4a7bc0659f5dff3517a809',
  ],
  [
    'css/decrets-en-conseil-detat/livre1/titre6/chapitre-preliminaire/section3/sous-section1/article_r160-19.catala_fr',
    '07fe5ba3efb1f0b131e109838ab98be21704aff3dfcb0e91f16901d82483f387',
  ],
  [
    'css/decrets-en-conseil-detat/livre1/titre6/chapitre-preliminaire/section3/sous-section1/article_r160-20.catala_fr',
    '3397b912fd86bd9ef14ba13f4362c5c5f093b7d794caccaa0431639b7af4c03e',
  ],
  [
    'css/decrets-en-conseil-detat/livre1/titre6/chapitre1/section1/sous-section3/article_r161-9.catala_fr',
    '6b50b7ccfbef0c537ccf9382fe9624409897171a570ad6aca0498828e949c5f0',
  ],
  [
    'css/decrets-simples/livre8/titre4/chapitre6/article_d846-1.catala_fr',
    'e6e919136533fc290d0759bb7ad21d550b8699b10cac979d59b20cee9f57dd9a',
  ],
  [
    'css/decrets-simples/livre8/titre4/chapitre6/article_d846-2.catala_fr',
    'b68c768a10301a51afa070f2bc46853aaa47d82c5fb19faf3de62cbe50a7e028',
  ],
  [
    'css/decrets-simples/livre8/titre4/chapitre6/article_d846-3.catala_fr',
    '462fdb69d4a698473bc68096440bf2f74d10dc9bec2fb028a9b1e98dce4f09f2',
  ],
])

const workdir = 'corpus'
function checkN4() {
  const n4Res = runN4Checks(workdir)
  if (!n4Res.ok) {
    for (const err of n4Res.errors) console.error(`[N4 MANIFEST] ${err}`)
    process.exit(1)
  }
}
const base = (() => {
  try {
    return readCorpusBase(process.argv.slice(2))
  } catch (error) {
    console.error(`[BASE ECHEC] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
})()
const snapshot = process.argv.includes('--local-cache') && !process.env.CI ? corpusSnapshot() : null
const readRaw = snapshot?.read ?? ((path: string) => readFileSync(path, 'utf8'))
const scan =
  snapshot?.scan ?? ((pattern: string) => Array.from(new Bun.Glob(pattern).scanSync({ cwd: workdir })))
const cacheKey = snapshot ? `${snapshot.key}:${base.sha}` : null
if (cacheKey && cached(cacheKey)) {
  checkN4()
  console.log('[OK] Corpus inchangé (cache local), contrôle N4 rejoué.')
  process.exit(0)
}
const analyses = indexSheets(
  (snapshot
    ? snapshot.scan('analyses/*')
    : existsSync(join(workdir, 'analyses'))
      ? readdirSync(join(workdir, 'analyses')).map((name) => `analyses/${name}`)
      : []
  ).map((path) => `corpus/${path}`),
)
const pending = new Map<string, { from: string; to: string }>()
const migrations: OracleMigration[] = []
const files = scan('**/*.catala_fr')
  .map((f) => f.replaceAll('\\', '/'))
  .sort()

const currentFiles = new Set(files.map((file) => `corpus/${file}`))
let translationChanged = base.translationPaths.some((path) => !currentFiles.has(path))

if (files.length === 0) {
  console.error('[ECHEC] Aucun fichier .catala_fr trouvé dans corpus/.')
  process.exit(1)
}

const seenLegiarti = new Map<string, string>()
const seenModules = new Map<string, string>()
const seenSymbols = new Map<string, Map<string | null, string>>()
const declRe = /^\s*déclaration\s+(structure|énumération|champ d'application)\s+([^\s:]+)\s*:/gm
// Champ de structure, entrée, sortie ou variable interne : `donnée <nom> contenu`, `entrée <nom> contenu`…
const fieldRe =
  /^\s*(donnée|entrée|résultat|interne|contexte)\s+(?:(?:entrée|résultat)\s+)?([^\s]+)\s+contenu\b/gm

// Catala compile aussi les blocs `catala-metadata` : un module y déclare son interface. Ils sont contrôlés comme les autres.
const CODE_BLOCK = /```(catala(?:-metadata)?)[ \t]*\n([\s\S]*?)```/g

// AGENTS.md §8 : une constante de la règle (montant, taux, seuil, durée, date, rang) est précédée, dans
// les trois lignes au-dessus (ou sur sa ligne), d'un commentaire qui cite sa source. Les champs
// d'application de test en sont dispensés : leurs valeurs sont annoncées comme synthétiques.
const numberRe = /(?<![\p{L}\p{N}_])\d/u
const citationRe = /#.*(CGI|CSS|CCH|LEGIARTI|[Aa]rticle|Source|interface)/
function uncitedConstants(raw: string): { line: number; text: string }[] {
  const found: { line: number; text: string }[] = []
  for (const block of raw.matchAll(CODE_BLOCK)) {
    const first = raw.slice(0, block.index).split('\n').length + 1
    const lines = (block[2] ?? '').split('\n')
    let inTest = false
    let nextIsTest = false
    lines.forEach((line, i) => {
      if (/^#\[test\]/.test(line)) {
        nextIsTest = true
        return
      }
      const head = /^(?:déclaration\s+)?(?:champ d'application|structure|énumération)\s+(\S+?):?\s*$/.exec(
        line,
      )
      if (head) {
        inTest = nextIsTest || (head[1] ?? '').startsWith('Test')
        nextIsTest = false
        return
      }
      const code = line.replace(/#.*/, '')
      if (inTest || !numberRe.test(code) || /^\s*(entrée|résultat|interne|contexte|donnée)\b/.test(code))
        return
      if (!lines.slice(Math.max(0, i - 3), i + 1).some((l) => citationRe.test(l))) {
        found.push({ line: first + i, text: line.trim() })
      }
    })
  }
  return found
}

// Regrouper les diagnostics indépendants du lot, puis refuser avant les étapes suivantes.
let errors = 0
function report(message: string) {
  errors++
  console.error(message)
}

for (const file of files) {
  const raw = readCorpusText(join(workdir, file))
  const isInterface = file.startsWith('interfaces/')
  const headings = [...raw.matchAll(/^#{1,6}\s+.*\|(LEGIARTI\d+)\s*$/gm)]
    .map((m) => m[1])
    .filter((id) => id !== undefined)
  if (!isInterface && headings.length === 0) {
    report(`[N1 ECHEC] En-tête LEGIARTI introuvable dans ${file}`)
  }

  const blocks = [...raw.matchAll(CODE_BLOCK)]
  const codeBlocks = blocks.map((m) => m[2] ?? '')
  // Les traductions déjà en place ne sont pas rejugées : seules les nouvelles doivent répondre à ces deux questions.
  if (!isInterface && !base.has(join(workdir, file))) {
    for (const probleme of inputProblems(codeBlocks)) report(`[ENTRÉE] corpus/${file} : ${probleme}`)
  }
  const moduleName = extractModuleTypes(raw).moduleName
  if (moduleName) {
    const previous = seenModules.get(moduleName)
    if (previous && previous !== file) {
      report(`[N1 DOUBLON] Module "${moduleName}" déjà défini dans ${previous}, redéfini dans ${file}.`)
    } else {
      seenModules.set(moduleName, file)
    }
  }
  const hasCatalaCode = codeBlocks.some((b) =>
    /\b(déclaration|champ d'application|définition|règle|assertion)\b/.test(b),
  )
  if (!hasCatalaCode) {
    report(`[N1 ECHEC] Aucun bloc Catala formalisé dans ${file}`)
  }

  // AGENTS.md §8 : toute traduction hors interfaces/ inclut au moins un bloc #[test] avec assertion.
  if (!isInterface) {
    const joinedCode = codeBlocks.join('\n')
    const hasTestAttr = /^\s*#\[test\]/m.test(joinedCode)
    const hasAssertion = /^\s*assertion\s+/m.test(joinedCode)
    if (!hasTestAttr || !hasAssertion) {
      report(
        `[N2 ECHEC] ${file} : au moins un champ d'application #[test] avec une « assertion » est requis (AGENTS.md §8).`,
      )
    }
  }

  // Chaque champ d'application #[test] porte sa propre assertion : sans elle, il réussit toujours.
  if (!isInterface) {
    const empty = testsWithoutAssertion(codeBlocks.join('\n'))
    if (empty.length) {
      report(
        `[N2 ECHEC] ${file} : champ d'application #[test] sans « assertion » : ${empty.join(', ')} (AGENTS.md §8).`,
      )
    }
  }

  const uncited = uncitedConstants(raw)
  if (!isInterface && uncited.length) {
    report(
      `[N2 ECHEC] ${file} : constante sans citation dans les trois lignes au-dessus (AGENTS.md §8). Place un commentaire « # CGI, article …, alinéa … : … » juste avant :\n${uncited.map((u) => `  ligne ${u.line} : ${u.text}`).join('\n')}`,
    )
  }

  for (const block of codeBlocks) {
    for (const match of block.matchAll(fieldRe)) {
      const name = match[2]
      if (name && RESERVED.has(name)) {
        report(
          `[N2 ECHEC] ${file} : « ${name} » est un mot réservé de Catala et ne peut pas servir de nom (ligne « ${match[1]} ${name} contenu … » ; préfère « ${name}_du_… »). Voir corpus/CATALA.md, « Mots réservés ».`,
        )
      }
    }
    for (const match of block.matchAll(declRe)) {
      const kind = match[1]
      const name = match[2]
      if (!kind || !name || name.startsWith('Test')) continue
      const key = `${kind} ${name}`
      const previous = seenSymbols.get(key) ?? new Map<string | null, string>()
      // Une identité de module distincte permet l'homonymie, pas une directive dans un bloc de prose.
      // Conserver tous les espaces de noms : un module intermédiaire ne masque pas un fichier ordinaire.
      for (const [namespace, prev] of previous) {
        if (prev !== file && (!namespace || !moduleName || namespace === moduleName)) {
          report(`[N1 DOUBLON] "${key}" est déjà défini dans ${prev} et redéfini dans ${file}.`)
        }
      }
      previous.set(moduleName, file)
      seenSymbols.set(key, previous)
    }
  }

  const prose = normalizeLegalText(raw.replace(/```catala[\s\S]*?```/g, ' '))
  const pinned = WITHOUT_SHEET.get(file)
  if (pinned && new Bun.CryptoHasher('sha256').update(prose).digest('hex') !== pinned) {
    report(
      `[N2 ECHEC] ${file} : le texte hors blocs Catala diffère de l'empreinte épinglée (traduction sans fiche).`,
    )
  }
  const declaredScopes = new Set(
    codeBlocks.flatMap((b) =>
      [...b.matchAll(/^\s*déclaration\s+champ d'application\s+([^\s:]+)\s*:/gm)].map((m) => m[1]),
    ),
  )
  const cited = /Interface `([^`]+@v(\d+))`/.exec(prose)
  const translationUnchanged = isInterface || base.matches(join(workdir, file))
  translationChanged ||= !translationUnchanged
  for (const legiarti of headings) {
    const result = !isInterface
      ? interfaceTarget({
          current: analyses.get(legiarti),
          base: base.sheets.get(legiarti),
          cites: cited?.[2] ? Number(cited[2]) : null,
          translationUnchanged,
          sameSheet: base.matches,
        })
      : {}
    if (result.failure) {
      report(`[N2 MIGRATION] ${file} (${legiarti}) : ${result.failure}`)
      continue
    }
    const sheet = result.target?.path ?? null
    if (result.pending && sheet) pending.set(legiarti, { from: sheet, to: result.pending.path })
    if (!translationUnchanged && result.target && result.target.version > 1) {
      const oldRaw = base.read(join(workdir, file))
      const oldInterface =
        oldRaw && /Interface `([^`]+@v\d+)`/.exec(oldRaw.replace(/```catala[\s\S]*?```/g, ' '))?.[1]
      const newInterface = cited?.[1]
      if (oldRaw && oldInterface && newInterface && oldInterface !== newInterface) {
        migrations.push({
          from: { interface: oldInterface, module: extractModuleTypes(oldRaw).moduleName },
          to: { interface: newInterface, module: extractModuleTypes(raw).moduleName },
        })
      }
    }
    if (legiarti && !isInterface && !sheet && !WITHOUT_SHEET.has(file)) {
      report(
        `[N2 ECHEC] ${file} : aucune fiche d'analyse corpus/analyses/${legiarti}.md. Une traduction suit une fiche fusionnée.`,
      )
    }
    if (sheet && !translationUnchanged) {
      const fiche = readCorpusText(sheet)
      const d = lireDeclaration(interfaceBlock(fiche) ?? '')
      if (d)
        for (const i of invariantsManquants(
          extraireInvariants(fiche, d),
          assertionsPrincipales(codeBlocks, d.scope),
        ))
          report(`[N2 ECHEC] ${file} : ${messageInvariant(i)}`)
    }
    const frozen = sheet ? frozenAnalysis(sheet) : null
    if (sheet && !frozen) {
      report(
        `[N2 ECHEC] ${file} : ${sheet} n'a pas de citation en \`>\` dont l'empreinte égale son SHA-256 (sans bloc de code autour du texte). Le texte et l'interface ne peuvent pas être contrôlés.`,
      )
    }
    if (result.pending && (!frozen?.declared || !frozen.version || frozen.version !== cited?.[1])) {
      report(
        `[N2 MIGRATION] ${file} : l’interface historique ${cited?.[1] ?? '(absente)'} doit être déclarée à l’identique dans ${sheet}.`,
      )
    }
    const joined = codeBlocks.join('\n')
    if (frozen && /^\s*entrée\s+date_d_application\s/m.test(joined)) {
      if (!frozen.date) {
        report(
          `[N2 ECHEC] ${file} : l'en-tête de ${frozen.file} ne dit pas « version du AAAA-MM-JJ », la borne de date ne peut pas être contrôlée.`,
        )
      } else if (!boundsVersion(joined, frozen.date)) {
        report(
          `[N2 ECHEC] ${file} : « assertion date_d_application >= |${frozen.date}| » attendue, date de version de ${frozen.file}.`,
        )
      }
    }
    if (frozen && !prose.includes(normalizeLegalText(frozen.text))) {
      report(
        `[N2 ECHEC] ${file} : le texte de ${legiarti} diffère de celui de corpus/analyses/${legiarti}.md (texte LEGI). Recopie-le à l'identique.`,
      )
    }
    if (frozen?.declared) {
      // Interface figée par un bloc de déclaration (fiche v2 et suivantes) : la traduction la déclare à
      // l'identique et cite la même version ; les oracles, écrits contre ce bloc, se branchent sans adaptation.
      const own = declarations(codeBlocks.join('\n'))
      const publicDeclarations = moduleName
        ? declarations(
            blocks
              .filter((m) => m[1] === 'catala-metadata')
              .map((m) => m[2] ?? '')
              .join('\n'),
          )
        : own
      for (const [head, body] of frozen.declared) {
        const mine = own.get(head)
        if (moduleName && mine === body && publicDeclarations.get(head) !== body) {
          report(
            `[N2 ECHEC] ${file} : « ${head} » appartient à l'interface figée publique de ${moduleName} et doit être dans un bloc catala-metadata.`,
          )
        }
        if (mine === undefined || mine !== body) {
          report(
            `[N2 ECHEC] ${file} : « ${head} » ${mine === undefined ? 'manque' : 'diffère de la déclaration figée'} (${frozen.file}). Recopie la déclaration de la fiche à l'identique ; seules les variables interne s'y ajoutent.`,
          )
        }
      }
      const reference = cited?.[1] ?? null
      if (frozen.version && reference !== frozen.version) {
        report(
          `[N2 ECHEC] ${file} : le fichier cite l'interface ${reference ?? '(aucune)'} alors que l'interface figée est ${frozen.version} (${frozen.file}). Cite Interface \`Nom@vN\` dans la prose hors bloc Catala.`,
        )
      }
    }
    if (frozen?.scope && !declaredScopes.has(frozen.scope)) {
      report(
        `[N2 ECHEC] ${file} : aucun « déclaration champ d'application ${frozen.scope} » alors que l'interface figée de ${legiarti} est ${frozen.scope}.`,
      )
    }
    const prev = seenLegiarti.get(legiarti)
    if (prev && prev !== file) {
      report(`[N1 DOUBLON] ${legiarti} est déjà formalisé dans ${prev} et redéfini dans ${file}.`)
    }
    seenLegiarti.set(legiarti, file)
  }
}

if (errors) {
  console.error(`[ECHEC] ${errors} diagnostic(s) sur ${files.length} fichiers Catala examinés.`)
  process.exit(1)
}

// Contrôle liste blanche §8 : aucun script exécutable imprévu dans corpus/ (hors outils corpus/doctrine/*.ts)
const forbiddenScripts = scan('**/*.{sh,py,js,mjs,cjs,ts}')
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => !f.startsWith('doctrine/'))
if (forbiddenScripts.length > 0) {
  console.error(
    `[§8 ECHEC] Fichiers exécutables/scripts interdits dans corpus/ : ${forbiddenScripts.join(', ')}`,
  )
  process.exit(1)
}

// Contrôle des fiches d'analyse v2+ : empreinte LEGI, bloc Catala figé et absence de mots réservés
const v2Analyses = scan('analyses/LEGIARTI*.v*.md')
  .map((f) => f.replaceAll('\\', '/'))
  .sort()
for (const file of v2Analyses) {
  const fiche = readCorpusText(join(workdir, file))
  if (citedText(fiche) === null) {
    console.error(
      `[N1 ECHEC] ${file} : empreinte SHA-256 absente ou incohérente avec le texte cité en \`>\`.`,
    )
    process.exit(1)
  }
  const version = /\.v([1-9]\d*)\.md$/.exec(file)?.[1]
  if (!version || Number(version) < 2) {
    console.error(`[N1 ECHEC] ${file} : une nouvelle version de fiche se nomme \`.v2.md\`, \`.v3.md\`…`)
    process.exit(1)
  }
  const block = interfaceBlock(fiche)
  const article = /LEGIARTI\d{12}/.exec(file)?.[0] ?? ''
  // Une réécriture peut conclure que l'article ne calcule rien. Une traduction exige une interface dans la dernière
  // fiche seulement : une version antérieure hors périmètre reste telle quelle.
  const suivante = file.replace(/\.v\d+\.md$/, `.v${Number(version) + 1}.md`)
  if (
    !block &&
    !sheetNeedsInterface(fiche) &&
    (!seenLegiarti.has(article) || existsSync(join(workdir, suivante)))
  )
    continue
  if (!block) {
    console.error(`[N1 ECHEC] ${file} : une fiche v2+ doit déclarer son interface dans un bloc \`\`\`catala.`)
    process.exit(1)
  }
  if (!frozenAnalysis(join(workdir, file))?.version?.endsWith(`@v${version}`)) {
    console.error(`[N1 ECHEC] ${file} : la version déclarée dans la fiche doit correspondre à son nom.`)
    process.exit(1)
  }
  for (const match of block.matchAll(fieldRe)) {
    const name = match[2]
    if (name && RESERVED.has(name)) {
      console.error(
        `[N1 ECHEC] ${file} : « ${name} » est un mot réservé Catala dans la déclaration d'interface.`,
      )
      process.exit(1)
    }
  }
}

const oracleFiles = scan('oracles/**/*.yaml')
  .map((f) => f.replaceAll('\\', '/'))
  .sort()
let oracleCasesCount = 0
if (translationChanged) {
  const kept = new Set(oracleFiles.map((file) => `corpus/${file}`))
  const deleted = base.oraclePaths.filter((path) => !kept.has(path))
  if (deleted.length) {
    console.error(
      `[N3 ECHEC] Pas de suppression d’oracle dans un lot de traduction N2 : ${deleted.join(', ')}.`,
    )
    process.exit(1)
  }
}
const byModuleScope = new Map<string, ScopeSchema>()
const byScope = new Map<string, ScopeSchema[]>()
if (oracleFiles.length > 0) {
  const rawByFile = new Map<string, string>()
  const moduleTypes = new Map<string, ModuleTypes>()
  for (const file of files) {
    const raw = readCorpusText(join(workdir, file))
    rawByFile.set(file, raw)
    const types = extractModuleTypes(raw)
    if (types.moduleName) moduleTypes.set(types.moduleName, types)
  }
  for (const [file, raw] of rawByFile) {
    for (const m of raw.matchAll(/déclaration\s+champ d'application\s+([^\s:]+)\s*:/g)) {
      const scopeName = m[1]
      if (!scopeName || scopeName.startsWith('Test')) continue
      const extracted = extractScopeSchema(raw, scopeName, file)
      if (!extracted) continue
      const schema = mergeImportedTypes(extracted, moduleTypes)
      if (schema.moduleName) byModuleScope.set(`${schema.moduleName}.${schema.scopeName}`, schema)
      const list = byScope.get(schema.scopeName) ?? []
      if (!list.some((s) => s.moduleName === schema.moduleName && s.sourcePath === schema.sourcePath)) {
        list.push(schema)
      }
      byScope.set(schema.scopeName, list)
    }
  }
}
for (const file of oracleFiles) {
  let parsed: unknown
  try {
    parsed = Bun.YAML.parse(readRaw(join(workdir, file)))
  } catch (err) {
    console.error(`[N3 ORACLE YAML] ${file} : ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }
  const res = validateOracleCases(parsed, `corpus/${file}`)
  if (res.errors.length > 0) {
    for (const err of res.errors) console.error(`[N3 ORACLE SCHEMA] ${err}`)
    process.exit(1)
  }
  if (translationChanged && !base.matches(join(workdir, file))) {
    try {
      const previous = base.read(join(workdir, file))
      if (previous === null) throw new Error('nouveau fichier : le déposer en PR N3 indépendante')
      const originals = validateOracleCases(Bun.YAML.parse(previous), file)
      if (originals.errors.length) throw new Error(originals.errors.join('; '))
      const failures = checkOracleRebinding(originals.cases, res.cases, migrations)
      if (failures.length) throw new Error(failures.join('; '))
    } catch (error) {
      console.error(`[N3 REBRANCHEMENT] ${file} : ${error instanceof Error ? error.message : String(error)}.`)
      process.exit(1)
    }
  }
  for (const entry of res.cases) {
    if (!isIndependentOracle(entry)) continue
    const scopeName = interfaceScopeName(entry.interface)
    if (!scopeName) {
      console.error(`[N3 ORACLE TYPE] ${file} (${entry.id}) : interface invalide (${entry.interface}).`)
      process.exit(1)
    }
    const candidates = byScope.get(scopeName) ?? []
    const schema = entry.module
      ? byModuleScope.get(`${entry.module}.${scopeName}`)
      : candidates.length === 1
        ? candidates[0]
        : undefined
    if (!schema) {
      console.error(
        `[N3 ORACLE TYPE] ${file} (${entry.id}) : champ d'application ${entry.module ? `${entry.module}.` : ''}${scopeName} introuvable ou ambigu dans corpus/.`,
      )
      process.exit(1)
    }
    if (schema.interfaceId && schema.interfaceId !== entry.interface) {
      console.error(
        `[N3 ORACLE INTERFACE] ${file} (${entry.id}) : interface "${entry.interface}" incompatible avec la version déclarée dans corpus/ ("${schema.interfaceId}").`,
      )
      process.exit(1)
    }
    try {
      generateOracleCatalaFile(schema, [entry])
    } catch (err) {
      console.error(
        `[N3 ORACLE TYPE] ${file} (${entry.id}) : ${err instanceof Error ? err.message : String(err)}`,
      )
      process.exit(1)
    }
  }
  oracleCasesCount += res.cases.length
}

checkN4()
for (const [id, migration] of pending) {
  console.log(`[N1 EN ATTENTE DE N2] ${id} : ${migration.to} déclarée, N2/N3 restent sur ${migration.from}.`)
}
if (cacheKey && pending.size === 0) remember(cacheKey)

console.log(
  `[OK] Corpus PR check : ${files.length} fichiers, ${seenLegiarti.size} LEGIARTI uniques, ${seenSymbols.size} déclarations Catala uniques, ${v2Analyses.length} fiches v2, ${oracleFiles.length} fichiers d'oracles (${oracleCasesCount} cas).`,
)
