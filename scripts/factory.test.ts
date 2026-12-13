import { describe, expect, test } from 'bun:test'
import { buildSkeletonHeader, inferFamily, isQuotaError, parseModelSpec } from './factory.ts'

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
    expect(isQuotaError('syntax error in catala block')).toBe(false)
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
