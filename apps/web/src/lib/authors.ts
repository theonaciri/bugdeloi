/**
 * Identité visuelle des auteurs, contributeurs citoyens, familles de modèles IA et sources
 * institutionnelles. Toutes les palettes sont déterministes et conformes WCAG 2.2 AA.
 */

export interface FamilyMeta {
  id: string
  label: string
  short: string
  tone: 'emerald' | 'sky' | 'amber' | 'coral' | 'indigo' | 'gold' | 'neutral'
  glyph: 'spark' | 'orbit' | 'prism' | 'wind' | 'cube' | 'human'
}

export const FAMILY_META: Record<string, FamilyMeta> = {
  anthropic: { id: 'anthropic', label: 'Anthropic · Claude', short: 'Claude', tone: 'amber', glyph: 'spark' },
  openai: { id: 'openai', label: 'OpenAI · GPT', short: 'OpenAI', tone: 'emerald', glyph: 'orbit' },
  google: { id: 'google', label: 'Google · Gemini', short: 'Gemini', tone: 'sky', glyph: 'prism' },
  mistral: { id: 'mistral', label: 'Mistral AI', short: 'Mistral', tone: 'coral', glyph: 'wind' },
  meta: { id: 'meta', label: 'Meta · Llama', short: 'Llama', tone: 'indigo', glyph: 'cube' },
  deepseek: { id: 'deepseek', label: 'DeepSeek', short: 'DeepSeek', tone: 'sky', glyph: 'orbit' },
  qwen: { id: 'qwen', label: 'Qwen', short: 'Qwen', tone: 'indigo', glyph: 'prism' },
  'local-autre': { id: 'local-autre', label: 'Modèle local', short: 'Local', tone: 'neutral', glyph: 'cube' },
  humain: { id: 'humain', label: 'Relecture humaine', short: 'Humain', tone: 'emerald', glyph: 'human' },
}

export function familyMeta(family: string | null | undefined): FamilyMeta | null {
  if (!family) return null
  const key = family.toLowerCase().trim()
  // Object.hasOwn : une clé comme « constructor » ne doit pas renvoyer une propriété héritée.
  return (
    (Object.hasOwn(FAMILY_META, key) ? FAMILY_META[key] : undefined) ?? {
      id: key,
      label: family,
      short: family,
      tone: 'neutral',
      glyph: 'cube',
    }
  )
}

export interface InstitutionalActor {
  id: string
  name: string
  role: string
  tone: 'emerald' | 'sky' | 'amber' | 'coral' | 'indigo' | 'gold' | 'neutral'
  initials: string
}

export const INSTITUTIONAL_ACTORS = {
  legi: { id: 'legi', name: 'LEGI · DILA', role: 'Texte officiel', tone: 'neutral', initials: 'LG' },
  inria: { id: 'inria', name: 'Inria · Catala', role: 'Recherche publique ★', tone: 'gold', initials: 'IN' },
  dgfip: { id: 'dgfip', name: 'DGFiP · BOFiP', role: 'Doctrine fiscale', tone: 'sky', initials: 'DG' },
  openfisca: {
    id: 'openfisca',
    name: 'OpenFisca-France',
    role: 'Oracle indépendant',
    tone: 'indigo',
    initials: 'OF',
  },
  catala: {
    id: 'catala',
    name: 'Compilateur Catala 1.3.2',
    role: 'Contrôle mécanique',
    tone: 'emerald',
    initials: 'C1',
  },
  sweep: {
    id: 'sweep',
    name: 'Balayage mécanique',
    role: 'Détecteurs déterministes',
    tone: 'amber',
    initials: 'BM',
  },
  juriste: {
    id: 'juriste',
    name: 'Juriste relecteur',
    role: 'Revue signée N5',
    tone: 'emerald',
    initials: 'JR',
  },
} satisfies Record<string, InstitutionalActor>

const AVATAR_TONES = ['emerald', 'sky', 'indigo', 'amber', 'coral', 'gold'] as const
export type AvatarTone = (typeof AVATAR_TONES)[number]

/** Couleur déterministe et harmonieuse à partir du pseudo GitHub d'un contributeur. */
export function handleTone(handle: string): AvatarTone {
  let h = 0
  for (let i = 0; i < handle.length; i++) h = (h * 31 + handle.charCodeAt(i)) >>> 0
  return AVATAR_TONES[h % AVATAR_TONES.length] ?? 'emerald'
}

/** Initiales propres pour l'avatar d'un contributeur (2 caractères max). */
export function handleInitials(handle: string): string {
  const clean = handle.replace(/^@/, '').trim()
  if (!clean) return '?'
  const parts = clean.split(/[-_.\s]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}
