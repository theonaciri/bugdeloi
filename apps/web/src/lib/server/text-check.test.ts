import { describe, expect, spyOn, test } from 'bun:test'
import { checkDraft, type DraftResult, MAX_TEXT_LENGTH, readDraft } from '@bugdeloi/sweep/text-check'
import { EXAMPLES } from '../../routes/controle/examples.ts'
import { createDeskRateLimiter } from './desk-http.ts'
import { createTextCheck, parseTextCheckForm } from './text-check.ts'

const REPORT: DraftResult = {
  ok: true,
  report: { asOf: '2026-12-09', findings: [], omitted: 0, stats: { paragraphs: 1, citations: 0, unread: 0 } },
}

function form(entries: Record<string, string | Blob>) {
  const body = new FormData()
  for (const [key, value] of Object.entries(entries)) body.set(key, value)
  return body
}

const post = (entries: Record<string, string | Blob>) =>
  new Request('http://test/controle', { method: 'POST', body: form(entries) })

const from = (address: string) => () => address

describe('parseTextCheckForm', () => {
  test('un texte et un code connu ; les retours Windows comptent pour un', () => {
    expect(parseTextCheckForm(form({ texte: 'a\r\nb\rc', code: 'CSS' }))).toEqual({
      text: 'a\nb\nc',
      code: 'CSS',
    })
    expect(parseTextCheckForm(form({ texte: 'a' }))).toEqual({ text: 'a', code: null })
    expect(parseTextCheckForm(form({ texte: 'a', code: '' }))).toEqual({ text: 'a', code: null })
  })

  test('refuse un champ absent, un fichier ou un code inconnu', () => {
    expect(parseTextCheckForm(form({ code: 'CSS' }))).toBeNull()
    expect(parseTextCheckForm(form({ texte: new Blob(['a']) }))).toBeNull()
    expect(parseTextCheckForm(form({ texte: 'a', code: 'CPP' }))).toBeNull()
  })
})

describe('createTextCheck', () => {
  test('transmet le texte et le code aux détecteurs', async () => {
    const seen: unknown[] = []
    const run = createTextCheck(async (text, code) => {
      seen.push([text, code])
      return REPORT
    })
    const outcome = await run(post({ texte: 'Article.', code: 'CGI' }), from('203.0.113.1'))
    expect(outcome).toMatchObject({ ok: true, text: 'Article.', code: 'CGI' })
    expect(seen).toEqual([['Article.', 'CGI']])
  })

  test('refuse un texte trop long avant les détecteurs et le renvoie à la zone de saisie', async () => {
    let calls = 0
    const run = createTextCheck(async () => {
      calls++
      return { ok: false, error: 'too_long' }
    })
    const text = 'a'.repeat(MAX_TEXT_LENGTH + 1)
    const outcome = await run(post({ texte: text }), from('203.0.113.1'))
    expect(outcome).toMatchObject({ ok: false, status: 413, text })
    expect(calls).toBe(1)
  })

  test('limite le débit par adresse sans lire le corps', async () => {
    const run = createTextCheck(async () => REPORT, createDeskRateLimiter())
    for (let i = 0; i < 30; i++) {
      expect((await run(post({ texte: 'a' }), from('203.0.113.2'))).ok).toBe(true)
    }
    const request = post({ texte: 'a' })
    const outcome = await run(request, from('203.0.113.2'))
    expect(outcome).toMatchObject({ ok: false, status: 429, text: '' })
    expect(outcome.ok === false && outcome.retryAfter).toBeGreaterThan(0)
    expect(request.bodyUsed).toBe(false)
    expect((await run(post({ texte: 'a' }), from('203.0.113.3'))).ok).toBe(true)
  })

  test('une panne ne journalise ni le texte ni le message de l’erreur', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const run = createTextCheck(async (text) => {
        throw Object.assign(new Error(`échec sur ${text}`), { code: '57014' })
      })
      const outcome = await run(post({ texte: 'amendement confidentiel' }), from('203.0.113.4'))
      expect(outcome).toMatchObject({ ok: false, status: 503 })
      expect(warn.mock.calls).toEqual([['[controle] échec :', 'Error', '57014']])
    } finally {
      warn.mockRestore()
    }
  })
})

describe('exemples de la page', () => {
  test('respectent les bornes et citent une version LEGI datée', () => {
    for (const example of EXAMPLES) {
      expect(readDraft(example.text)).toHaveProperty('numbers')
      expect(example.legiarti).toMatch(/^LEGIARTI\d{12}$/)
      expect(example.versionStart).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length)
  })

  test('l’extrait à période échue montre ses deux indices sans la base', () => {
    const example = EXAMPLES.find((e) => e.id === 'periode')
    const codes = [
      {
        textId: 'LEGITEXT000006073189',
        code: 'CSS',
        title: '',
        asOf: '2026-12-09',
        archive: '',
        archiveSha256: '',
      },
    ]
    const report = checkDraft(example?.text ?? '', 'CSS', { codes, articles: [], contents: [] })
    expect(report.findings.map((f) => f.kind)).toEqual(['periode_echue', 'decret'])
  })
})
