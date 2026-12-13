import { describe, expect, test } from 'bun:test'
import {
  buildSkeletonHeader,
  effectiveConcurrency,
  extractSections,
  groupByFamilyModel,
  inferFamily,
  isQuotaError,
  parseModelSpec,
} from './factory.ts'

describe('scripts/factory.ts', () => {
  test('infère correctement la famille de chaque fournisseur/modèle', () => {
    expect(inferFamily('opencode', 'opencode/deepseek-v4.1-flash-free')).toBe('deepseek')
    expect(inferFamily('opencode', 'opencode/subq-savant-1.4-free')).toBe('local-autre')
    expect(inferFamily('opencode', 'opencode/muse-ember-1.1-free')).toBe('meta')
    expect(inferFamily('claude', 'claude-haiku-5-5')).toBe('anthropic')
    expect(inferFamily('codex', 'gpt-6.3-astra')).toBe('openai')
    expect(inferFamily('gemini', 'gemini-4-neon')).toBe('google')
  })

  test('parse les spécifications fournisseur:modèle et refuse les formats invalides', () => {
    expect(parseModelSpec('opencode:opencode/subq-savant-1.4-free')).toEqual({
      raw: 'opencode:opencode/subq-savant-1.4-free',
      provider: 'opencode',
      model: 'opencode/subq-savant-1.4-free',
      family: 'local-autre',
    })
    expect(() => parseModelSpec('invalide')).toThrow()
    expect(() => parseModelSpec('inconnu:modele')).toThrow()
  })

  test('détecte les erreurs de plafond / quota pour la bascule automatique', () => {
    expect(isQuotaError('Free usage limit reached. Connect a provider')).toBe(true)
    expect(isQuotaError("You've hit your weekly limit · resets 5pm")).toBe(true)
    expect(isQuotaError('Claude API rate limit reached.')).toBe(true)
    expect(isQuotaError('Error: Upstream request failed: Model is unavailable.')).toBe(true)
    expect(isQuotaError('Réservation refusée (HTTP 429).')).toBe(true)
    expect(isQuotaError('Article L. 429-1 : montant de 429 €.')).toBe(false)
    expect(isQuotaError('syntax error in catala block')).toBe(false)
  })

  test('nettoie les codes ANSI et le pied de page opencode dans extractSections', () => {
    const raw =
      '\x1b[32mIntro\x1b[0m\n## Interface proposée\n\nHors périmètre.\n\n## Classement des alinéas\n\n- Alinéa 1 : hors périmètre.\n> build · muse-ember-1.1-free\n'
    expect(extractSections(raw)).toBe(
      '## Interface proposée\n\nHors périmètre.\n\n## Classement des alinéas\n\n- Alinéa 1 : hors périmètre.',
    )
  })

  test('regroupe les fiches par (famille, modèle) pour garantir 1 seul BugDeLoi-Family par commit', () => {
    const m1 = parseModelSpec('opencode:opencode/muse-ember-1.1-free')
    const m2 = parseModelSpec('opencode:opencode/subq-savant-1.4-free')
    const grouped = groupByFamilyModel([
      { id: 1, writer: m1 },
      { id: 2, writer: m2 },
      { id: 3, writer: m1 },
    ])
    expect(grouped.size).toBe(2)
    expect(grouped.get('meta\0opencode/muse-ember-1.1-free')?.map((x) => x.id)).toEqual([1, 3])
    expect(grouped.get('local-autre\0opencode/subq-savant-1.4-free')?.map((x) => x.id)).toEqual([2])
  })

  test('plafonne la concurrence quand la RAM libre est faible', () => {
    const GiB = 1024 ** 3
    expect(effectiveConcurrency(6, 1.5 * GiB)).toBe(1)
    expect(effectiveConcurrency(6, 4.5 * GiB)).toBe(2)
    expect(effectiveConcurrency(6, 12 * GiB)).toBe(6)
  })

  test('génère un en-tête LEGI LF propre conforme au format des fiches', () => {
    const header = buildSkeletonHeader({
      id: 'analyst-LEGIARTI000000000001',
      role: 'analyst',
      allowed_paths: ['analyses/LEGIARTI000000000001.md'],
      legal_units: [
        {
          legiarti: 'LEGIARTI000000000001',
          text: 'Ligne 1.\r\n\r\nLigne 2.\n',
          text_sha256: 'a'.repeat(64),
          date_debut: '2026-01-01',
          date_fin: '2999-01-01',
        },
      ],
      context_pack: {
        article_number: 'L123-4',
        code_title: 'Code de test',
        section_path: ['Livre I', 'Titre I'],
      },
    })
    expect(header).not.toContain('\r')
    expect(header).toContain('# Article L123-4 (Code de test)')
    expect(header).toContain('version applicable du 2026-01-01 (sans date de fin connue).')
    expect(header).toContain('Hiérarchie LEGI : Livre I > Titre I.')
    expect(header).toContain('> Ligne 1.\n>\n> Ligne 2.')
  })
})
