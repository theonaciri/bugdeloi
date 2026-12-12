import { FAMILIES } from './check-n4.ts'

export function provenanceYaml(translation: unknown, reference: unknown): string {
  if (translation == null && reference == null) return ''
  if (
    typeof translation !== 'string' ||
    typeof reference !== 'string' ||
    !FAMILIES.has(translation) ||
    !FAMILIES.has(reference)
  ) {
    throw new Error('N4 : déclarer ensemble deux familles reconnues ou omettre les deux.')
  }
  return `translation_family: ${translation}\nreference_family: ${reference}\n`
}
