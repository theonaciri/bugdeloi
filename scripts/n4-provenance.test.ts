import { expect, test } from 'bun:test'
import { provenanceYaml } from './n4-provenance.ts'

test('N4 conserve la provenance déclarée sans la déduire du modèle', () => {
  expect(provenanceYaml(null, null)).toBe('')
  expect(provenanceYaml('anthropic', 'openai')).toBe(
    'translation_family: anthropic\nreference_family: openai\n',
  )
  expect(provenanceYaml('openai', 'openai')).toContain('translation_family: openai')
  expect(() => provenanceYaml(undefined, 'openai')).toThrow()
  expect(() => provenanceYaml('anthropic', 'openai\nid: autre')).toThrow()
})
