/**
 * Éditeur de loi en ligne (`/editeur`) : préréglages, modifications rapides et comparaison
 * avant / après. Module pur, partagé entre le serveur et le navigateur (aucun import Node).
 *
 * Une modification rapide remplace un extrait exact de la traduction officielle. Chaque extrait
 * doit apparaître une seule fois dans le fichier du corpus : `editor-presets.test.ts` le contrôle,
 * ce qui garantit qu'un préréglage ne s'applique jamais à moitié après une évolution du corpus.
 */

/** Remplacement exact d'un extrait du fichier officiel. */
export interface EditReplacement {
  find: string
  replace: string
}

/** Modification rapide proposée sur un préréglage. */
export interface QuickEdit {
  id: string
  /** Libellé du bouton (verbe d'action). */
  label: string
  /** Ce que la modification change, en une phrase. */
  description: string
  /** Ce que l'éditeur doit montrer après l'essai. */
  watch: string
  replacements: EditReplacement[]
  /** Valeurs de scénario conseillées pour voir l'effet (fusionnées dans le formulaire). */
  scenario?: Record<string, string>
}

export interface EditorPreset {
  id: string
  /** Chemin relatif au dossier `corpus/`. */
  file: string
  title: string
  summary: string
  /** Champ d'application exécuté par le scénario. */
  scenarioScope: string
  /** Valeurs initiales du scénario (forme saisie dans le formulaire). */
  scenario: Record<string, string>
  edits: QuickEdit[]
}

const NOYAU_IR = 'cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'

export const EDITOR_PRESETS: readonly EditorPreset[] = [
  {
    id: 'noyau-ir-2026',
    file: NOYAU_IR,
    title: 'Noyau IR 2026 (CGI 193, 194, 197 et 1657)',
    summary:
      'Nombre de parts, barème, plafonnement du quotient familial, réfaction outre-mer, décote, arrondi et seuil de recouvrement.',
    scenarioScope: 'CalculImpôtRevenu',
    scenario: {
      revenu_net_imposable: '17624',
      situation_familiale: 'Célibataire',
      enfants_à_charge_exclusive_ou_principale: '0',
      appréciation_vit_seul: 'faux',
      domicile_fiscal: 'Métropole',
    },
    edits: [
      {
        id: 'seuil-recouvrement-100',
        label: 'Porter le seuil de recouvrement à 100 €',
        description: 'CGI 1657, 1 bis : l’impôt n’est pas mis en recouvrement sous 100 € au lieu de 61 €.',
        watch: 'Le scénario à 66 € d’impôt n’est plus recouvré ; les tests du seuil de 61 € échouent.',
        replacements: [
          {
            find: '    si impôt_arrondi_euro < 61€ alors 0€\n',
            replace: '    si impôt_arrondi_euro < 100€ alors 0€\n',
          },
        ],
      },
      {
        id: 'tranche-49',
        label: 'Ajouter une tranche à 49 %',
        description:
          'CGI 197, I.1 : la fraction de chaque part supérieure à 250 000 € est taxée à 49 % au lieu de 45 %.',
        watch:
          'Le scénario à 400 000 € change de cotisation ; les tests sous 250 000 € par part restent réussis.',
        replacements: [
          {
            find: [
              '    soit t4 égal à',
              '      si r <= 181917,0 alors 0,0',
              '      sinon (r - 181917,0) * 45%',
              '    dans',
              '',
            ].join('\n'),
            replace: [
              '    soit t4 égal à',
              '      si r <= 181917,0 alors 0,0',
              '      sinon si r <= 250000,0 alors (r - 181917,0) * 45%',
              '      sinon (250000,0 - 181917,0) * 45%',
              '    dans',
              '    # Essai de l’éditeur : tranche hypothétique à 49 % au-delà de 250 000 € par part.',
              '    soit t5 égal à',
              '      si r <= 250000,0 alors 0,0',
              '      sinon (r - 250000,0) * 49%',
              '    dans',
              '',
            ].join('\n'),
          },
          {
            find: '    (t1 + t2 + t3 + t4) * nombre_de_parts\n',
            replace: '    (t1 + t2 + t3 + t4 + t5) * nombre_de_parts\n',
          },
        ],
        scenario: { revenu_net_imposable: '400000' },
      },
      {
        id: 'exception-outre-mer',
        label: 'Ajouter une exception pour la Guyane et Mayotte',
        description:
          'CGI 1657, 1 bis : une exception porte le seuil de recouvrement à 120 € pour les foyers domiciliés en Guyane ou à Mayotte.',
        watch: 'Le scénario en Guyane n’est plus recouvré ; les foyers de métropole ne changent pas.',
        replacements: [
          {
            find: '  définition impôt_mis_en_recouvrement égal à\n',
            replace: '  étiquette recouvrement_général\n  définition impôt_mis_en_recouvrement égal à\n',
          },
          {
            find: '    sinon impôt_arrondi_euro\n```\n',
            replace: [
              '    sinon impôt_arrondi_euro',
              '',
              '  # Essai de l’éditeur : exception hypothétique, seuil de 120 € en Guyane et à Mayotte.',
              '  exception recouvrement_général',
              '  définition impôt_mis_en_recouvrement',
              '    sous condition domicile_fiscal sous forme GuyaneMayotte',
              '    conséquence égal à',
              '    si impôt_arrondi_euro < 120€ alors 0€',
              '    sinon impôt_arrondi_euro',
              '```',
              '',
            ].join('\n'),
          },
        ],
        scenario: { revenu_net_imposable: '22000', domicile_fiscal: 'GuyaneMayotte' },
      },
      {
        id: 'conflit-decote',
        label: 'Faire se chevaucher deux règles de la décote',
        description:
          'CGI 197, I.4.a : la première règle couvre désormais une décote arrondie de 1 €, déjà couverte par la troisième.',
        watch: 'Catala signale un conflit entre deux règles (CONFLIT) dans le test qui atteint ce cas.',
        replacements: [
          {
            find: '  définition décote sous condition décote_arrondie <= 0€ conséquence égal à 0€\n',
            replace: '  définition décote sous condition décote_arrondie <= 1€ conséquence égal à 0€\n',
          },
        ],
      },
      {
        id: 'vide-decote',
        label: 'Laisser un cas de la décote sans règle',
        description: 'CGI 197, I.4.a : la première règle ne couvre plus une décote arrondie nulle.',
        watch: 'Catala signale un cas sans règle applicable (VIDE) dans le test qui atteint ce cas.',
        replacements: [
          {
            find: '  définition décote sous condition décote_arrondie <= 0€ conséquence égal à 0€\n',
            replace: '  définition décote sous condition décote_arrondie < 0€ conséquence égal à 0€\n',
          },
        ],
      },
    ],
  },
  {
    id: 'cgi-278-tva',
    file: 'cgi/livre1/partie1/titre2/chapitre1/section5/i/a/article_278.catala_fr',
    title: 'Taux normal de TVA (CGI 278)',
    summary: 'Un taux unique, un test et deux cas d’oracle tirés du BOFiP.',
    scenarioScope: 'TauxNormalTva',
    scenario: { date_d_application: '2026-01-01', exigible_avant_le_début_de_version: 'faux' },
    edits: [
      {
        id: 'taux-21',
        label: 'Passer le taux normal à 21 %',
        description: 'CGI 278 : le taux normal passe de 20 % à 21 %.',
        watch: 'Le test de l’article et les deux cas d’oracle du BOFiP échouent.',
        replacements: [
          { find: '  définition taux_normal égal à 20%\n', replace: '  définition taux_normal égal à 21%\n' },
        ],
      },
    ],
  },
  {
    id: 'css-d231-8',
    file: 'css/decrets-simples/livre2/titre3/chapitre1/section1/sous-section3/article_d231-8.catala_fr',
    title: 'Éligibilité des représentants du personnel (CSS D231-8)',
    summary: 'Âge minimal, ancienneté de six mois et une lecture à qualifier exposée en entrée.',
    scenarioScope: 'ÉligibilitéReprésentantsPersonnel',
    scenario: {
      date_d_application: '2026-01-01',
      électeur: 'vrai',
      âge_en_années_révolues_au_jour_du_scrutin: '17',
      mois_sans_interruption_dans_l_organisme_actuel: '6',
      mois_sans_interruption_dans_des_organismes: '6',
      lecture_cumulant_les_organismes: '',
      nommé_dans_le_cadre_des_articles_r224_6_et_r225_6: 'faux',
      direction_ou_comptable_au_titre_de_l_article_r121_1: 'faux',
    },
    edits: [
      {
        id: 'age-16',
        label: 'Abaisser l’âge minimal à 16 ans',
        description: 'CSS D231-8 : l’âge minimal passe de 18 ans à 16 ans accomplis.',
        watch: 'Le scénario à 17 ans devient éligible ; le test du mineur de 17 ans échoue.',
        replacements: [
          {
            find: '      ou âge_en_années_révolues_au_jour_du_scrutin < 18\n',
            replace: '      ou âge_en_années_révolues_au_jour_du_scrutin < 16\n',
          },
        ],
      },
    ],
  },
]

export function findPreset(file: string): EditorPreset | undefined {
  return EDITOR_PRESETS.find((preset) => preset.file === file)
}

function countOccurrences(text: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let index = text.indexOf(needle)
  while (index !== -1) {
    count++
    index = text.indexOf(needle, index + needle.length)
  }
  return count
}

/**
 * Applique une modification rapide. Renvoie `null` si un extrait n'apparaît pas exactement une
 * fois : la modification n'est alors pas appliquée du tout.
 */
export function applyQuickEdit(source: string, edit: QuickEdit): string | null {
  let result = source
  for (const { find, replace } of edit.replacements) {
    if (countOccurrences(result, find) !== 1) return null
    result = result.replace(find, () => replace)
  }
  return result
}

/** Bloc de lignes modifiées entre deux versions (préfixe et suffixe communs retirés). */
export interface ChangedHunk {
  /** Première ligne modifiée, numérotée à partir de 1. */
  startLine: number
  removed: string[]
  added: string[]
}

/**
 * Résume l'écart entre deux textes par un seul bloc : lignes communes retirées au début et à la fin.
 * Suffisant pour montrer une modification locale ; plusieurs modifications éloignées forment un
 * seul bloc qui les englobe.
 */
export function changedHunk(before: string, after: string): ChangedHunk | null {
  if (before === after) return null
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--
    endB--
  }
  return { startLine: start + 1, removed: a.slice(start, endA + 1), added: b.slice(start, endB + 1) }
}

/** Nature d'un diagnostic Catala. */
export type DiagnosticKind = 'syntaxe' | 'typage' | 'conflit' | 'vide' | 'assertion' | 'autre'

export interface EditorDiagnostic {
  kind: DiagnosticKind
  /** Message de Catala, tel quel (en anglais). */
  message: string
  /** Ligne du fichier soumis, numérotée à partir de 1 ; `null` si hors du fichier ou inconnue. */
  line: number | null
  /** Ligne de code visée, pour l'affichage. */
  excerpt: string | null
  /** Pour une assertion : valeur calculée puis valeur écrite dans le test. */
  obtained?: string
  expected?: string
}

export const DIAGNOSTIC_LABELS: Record<DiagnosticKind, string> = {
  syntaxe: 'Erreur de syntaxe',
  typage: 'Erreur de typage',
  conflit: 'CONFLIT : deux règles s’appliquent',
  vide: 'VIDE : aucune règle ne s’applique',
  assertion: 'Assertion non satisfaite',
  autre: 'Autre erreur',
}

/** Classe un message de Catala 1.3.2. `compilation` vaut vrai pour les erreurs avant exécution. */
export function classifyCatalaMessage(message: string, compilation: boolean): DiagnosticKind {
  if (/conflict between multiple valid consequences/i.test(message)) return 'conflit'
  if (/no applicable rule to define/i.test(message)) return 'vide'
  if (/^\s*Assertion failed/i.test(message)) return 'assertion'
  if (/syntax error|unexpected token|lexing error|invalid token/i.test(message)) return 'syntaxe'
  return compilation ? 'typage' : 'autre'
}

/** « Assertion failed: 0,00 € ≠ 62,00 € » → valeur calculée puis valeur attendue. */
export function parseAssertion(message: string): { obtained: string; expected: string } | null {
  const match = /Assertion failed:\s*([\s\S]+?)\s+≠\s+([\s\S]+?)\s*$/u.exec(message)
  if (!match?.[1] || !match[2]) return null
  return { obtained: match[1], expected: match[2] }
}

export type TestOrigin = 'test' | 'oracle'

export interface EditorTest {
  name: string
  origin: TestOrigin
  passed: boolean
  diagnostics: EditorDiagnostic[]
}

export interface ScenarioOutput {
  name: string
  value: string
}

export interface ScenarioResult {
  outputs: ScenarioOutput[]
  diagnostics: EditorDiagnostic[]
}

/** Résultat d'une exécution (version officielle ou modifiée). */
export interface EditorRun {
  compiled: boolean
  compileErrors: EditorDiagnostic[]
  tests: EditorTest[]
  scenario: ScenarioResult | null
  /** Cas d'oracle et scénario retirés parce qu'ils ne compilent plus avec la version modifiée. */
  appendedSkipped: boolean
  durationMs: number
  cached: boolean
}

export type TestChange = 'inchangé' | 'échec_inchangé' | 'cassé' | 'réparé' | 'nouveau' | 'retiré'

export interface TestComparison {
  name: string
  origin: TestOrigin
  before: boolean | null
  after: boolean | null
  change: TestChange
  diagnostics: EditorDiagnostic[]
}

export type OutputStatus = 'identique' | 'modifiée' | 'non_calculée'

export interface OutputComparison {
  name: string
  before: string | null
  after: string | null
  changed: boolean
  status: OutputStatus
}

export interface EditorComparison {
  tests: TestComparison[]
  outputs: OutputComparison[]
  counts: Record<TestChange, number>
}

const CHANGE_ORDER: TestChange[] = ['cassé', 'nouveau', 'réparé', 'retiré', 'échec_inchangé', 'inchangé']

/** Compare les tests et le scénario de la version officielle et de la version modifiée. */
export function compareRuns(official: EditorRun, modified: EditorRun): EditorComparison {
  const key = (test: EditorTest) => `${test.origin}:${test.name}`
  const before = new Map(official.tests.map((test) => [key(test), test]))
  const after = new Map(modified.tests.map((test) => [key(test), test]))
  const tests: TestComparison[] = []
  for (const [k, test] of after) {
    const old = before.get(k)
    const change: TestChange = !old
      ? 'nouveau'
      : old.passed && !test.passed
        ? 'cassé'
        : !old.passed && test.passed
          ? 'réparé'
          : test.passed
            ? 'inchangé'
            : 'échec_inchangé'
    tests.push({
      name: test.name,
      origin: test.origin,
      before: old ? old.passed : null,
      after: test.passed,
      change,
      diagnostics: test.diagnostics,
    })
  }
  // Sans compilation, l'absence d'un test ne signifie pas qu'il a été retiré.
  if (modified.compiled) {
    for (const [k, test] of before) {
      if (after.has(k)) continue
      if (test.origin === 'oracle' && modified.appendedSkipped) continue
      tests.push({
        name: test.name,
        origin: test.origin,
        before: test.passed,
        after: null,
        change: 'retiré',
        diagnostics: [],
      })
    }
  }
  tests.sort((x, y) => CHANGE_ORDER.indexOf(x.change) - CHANGE_ORDER.indexOf(y.change))

  const outputs: OutputComparison[] = []
  const hasAfterScenario = modified.scenario !== null && modified.scenario.diagnostics.length === 0
  const officialFailed = official.scenario === null || official.scenario.diagnostics.length > 0
  const afterOutputs = new Map((modified.scenario?.outputs ?? []).map((o) => [o.name, o.value]))
  const seen = new Set<string>()
  for (const output of official.scenario?.outputs ?? []) {
    seen.add(output.name)
    const value = hasAfterScenario ? (afterOutputs.get(output.name) ?? null) : null
    const status: OutputStatus = !hasAfterScenario
      ? 'non_calculée'
      : value !== output.value
        ? 'modifiée'
        : 'identique'
    outputs.push({
      name: output.name,
      before: output.value,
      after: value,
      changed: status === 'modifiée',
      status,
    })
  }
  for (const output of modified.scenario?.outputs ?? []) {
    if (seen.has(output.name)) continue
    outputs.push({
      name: output.name,
      before: null,
      after: output.value,
      changed: !officialFailed,
      status: officialFailed ? 'non_calculée' : 'modifiée',
    })
  }

  const counts = Object.fromEntries(CHANGE_ORDER.map((c) => [c, 0])) as Record<TestChange, number>
  for (const test of tests) counts[test.change]++
  return { tests, outputs, counts }
}

/**
 * Lit la sortie texte de `clerk run` (Catala 1.3.2) :
 *   │     -- impôt_net_avant_crédits: 66,00 €
 * Les champs imbriqués sont nommés par leur chemin (`parent.champ`).
 */
export function parseRunOutputs(text: string): ScenarioOutput[] {
  const outputs: ScenarioOutput[] = []
  const stack: { indent: number; name: string }[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[│|]/u, '')
    const match = /^(\s*)-- ([^:]+):\s?(.*)$/u.exec(line)
    if (!match) continue
    const indent = match[1]?.length ?? 0
    const name = (match[2] ?? '').trim()
    const value = (match[3] ?? '').trim()
    while (stack.length && (stack.at(-1)?.indent ?? 0) >= indent) stack.pop()
    const path = [...stack.map((s) => s.name), name].join('.')
    if (value === '' || /\{\s*$/u.test(value)) {
      stack.push({ indent, name })
      continue
    }
    outputs.push({ name: path, value })
  }
  return outputs
}

/** Réponse de l'API `/editeur/api` une fois l'essai terminé ou refusé. */
export type EditorResponse =
  | {
      ok: true
      official: EditorRun
      modified: EditorRun
      comparison: EditorComparison
      identical: boolean
    }
  | {
      ok: false
      error: 'rejected' | 'invalid' | 'unavailable' | 'busy' | 'rate_limited' | 'timeout' | 'failed'
      messages: string[]
    }

/** Réponse intermédiaire tant que l'essai tourne hors de la requête HTTP (`202` ou `GET ?job=…`). */
export interface EditorPendingResponse {
  ok: true
  status: 'pending'
  jobId?: string
}

/** Réponse renvoyée par `POST /editeur/api` et `GET /editeur/api?job=…`. */
export type EditorApiResponse = EditorPendingResponse | EditorResponse
