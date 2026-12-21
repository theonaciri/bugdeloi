import { normalizeLegalText } from '../../packages/core/src/legi.ts'

export interface CorpusItem {
  file: string
  legiarti: string
  prose: string
  /** Empreinte de la fiche que la traduction cite, si elle existe. */
  sheetSha256?: string | null
}

export interface SetAside {
  file: string
  legiarti: string | null
  reason: 'heading' | 'code' | 'duplicate' | 'not_in_force' | 'text_changed'
  detail: string
}

/**
 * Sépare les traductions promouvables de celles que LEGI a dépassées. Un texte modifié par la DILA met de
 * côté son seul article : il ne bloque pas la promotion des autres.
 */
export function splitByLegi<T extends CorpusItem>(
  items: T[],
  inForce: Map<string, { contentText: string; textSha256: string }>,
): { valid: T[]; aside: SetAside[] } {
  const valid: T[] = []
  const aside: SetAside[] = []
  const prose = new Map<string, string>()
  for (const item of items) {
    const row = inForce.get(item.legiarti)
    const base = { file: item.file, legiarti: item.legiarti }
    if (!row) {
      aside.push({ ...base, reason: 'not_in_force', detail: 'introuvable ou non en vigueur en base LEGI' })
      continue
    }
    let text = prose.get(item.file)
    if (text === undefined) {
      text = normalizeLegalText(item.prose)
      prose.set(item.file, text)
    }
    // L'inclusion seule accepterait un texte dont LEGI a retiré la fin : la fiche citée donne l'empreinte exacte.
    const sameSheet = !item.sheetSha256 || item.sheetSha256 === row.textSha256
    if (sameSheet && text.includes(normalizeLegalText(row.contentText))) valid.push(item)
    else aside.push({ ...base, reason: 'text_changed', detail: 'le texte cité ne correspond plus à LEGI' })
  }
  return { valid, aside }
}

/** Plus d'une mise de côté sur dix, ou plus rien à promouvoir : le lot ou la base LEGI est à examiner d'abord. */
export function suspiciousSetAside(valid: number, aside: number): boolean {
  return valid === 0 || aside > (valid + aside) / 10
}
