import { describe, expect, test } from 'bun:test'
import { CODES } from '@bugdeloi/core/legi'
import { CODE_TONES, isCodeTone } from './photos.ts'

describe('teintes des codes suivis', () => {
  test('chaque code suivi a une teinte, et seulement eux', () => {
    expect([...CODE_TONES].sort() as string[]).toEqual(Object.keys(CODES).sort())
    for (const key of Object.keys(CODES)) expect(isCodeTone(key)).toBe(true)
    expect(isCodeTone('INK')).toBe(false)
  })
})
