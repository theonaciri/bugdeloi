import { isInForce } from '@bugdeloi/core/legi'
import type { Version } from '../types.ts'
import { organismes, REGISTRY_VERSION } from './organismes.ts'

export const VERSION = '1.0.0'
type Source = Pick<Version, 'id' | 'num' | 'textSha256' | 'dateDebut' | 'dateFin' | 'etat' | 'contentText'>

// Exiger un prédicat adjacent. En cas de contexte temporel incertain, s’abstenir.
const contexte =
  /dissou|dissol|transf[ée]r|transfert|substitu|ancien|auparavant|antérieur|jusqu|avant le|à l'époque|était|avait|a été|ont été|historiqu|liquidation|succède|\b(?:18|19|20)\d{2}\b/u
const passif =
  /(?:est|sont|doit être|doivent être) (?:versé|payé|accordé|attribué|assuré|géré|financé|délivré|pris en charge|effectué|fixé)e?s? par (?:l'|la |le )$/u
const actif =
  /^ (?:vérifie|tient un registre|verse|paie|accorde|attribue|assure|gère|finance|délivre|doit|peut|est tenue? de|est chargée? de|est compétente? pour)(?![\p{L}-])/u
function normaliser(s: string) {
  return s.normalize('NFC').toLowerCase().replaceAll('’', "'").replace(/\s+/gu, ' ')
}
const liste = organismes.map((org) => ({ org, nom: normaliser(org.nom) }))

export function detect(source: Source, asOf: string) {
  if (!isInForce(source, asOf)) return []
  const texte = normaliser(source.contentText)
  return liste.flatMap(({ org, nom }) => {
    if (asOf < org.date || !texte.includes(nom)) return []
    for (const phrase of source.contentText.split(/(?<!\b[LRDA]\.)(?<=[.!?;])\s+/u)) {
      const s = normaliser(phrase)
      const i = s.indexOf(nom)
      if (i < 0 || contexte.test(s)) continue
      const avant = s.slice(0, i),
        apres = s.slice(i + nom.length)
      if (/[\p{L}\p{N}-]$/u.test(avant) || /^[\p{L}\p{N}-]/u.test(apres)) continue
      if (
        !/ouvre droit à un financement de l'$/u.test(avant) &&
        !passif.test(avant) &&
        !activeSubject(avant, apres)
      )
        continue
      const { id, num, textSha256, dateDebut, dateFin, etat } = source
      const article = { id, num, textSha256, dateDebut, dateFin, etat }
      return [
        {
          status: 'candidate',
          subtype: 'organisme_dissous',
          version: VERSION,
          registry: REGISTRY_VERSION,
          asOf,
          article,
          phrase,
          org,
          url:
            org.version === 'initiale'
              ? `https://www.legifrance.gouv.fr/jorf/id/${org.source}`
              : `https://www.legifrance.gouv.fr/loda/article_lc/${org.source}/${org.version}`,
        },
      ]
    }
    return []
  })
}
function activeSubject(before: string, after: string) {
  return /^(?:l'|la |le )?$/u.test(before.trimStart()) && actif.test(after)
}
