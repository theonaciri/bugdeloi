/**
 * Contrôles indépendants consignés dans le certificat. Tous les champs sauf le verdict sont facultatifs :
 * les contrôles anciens n'en ont que quelques-uns. Une valeur mal formée n'est pas affichée.
 */
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const string = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null)
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

export interface Objection {
  hypothese: string
  verification: string
  resultat: string
}

/** Lien vers le dossier au commit consigné ; un chemin hors du dépôt n'en produit aucun. */
function dossierUrl(dossier: string | null, commit: string | null) {
  if (!dossier || !commit || !/^[0-9a-f]{7,40}$/.test(commit)) return null
  const canonical = dossier.split('/').every((part) => part && part !== '.' && part !== '..')
  if (!canonical || !/^[\w./-]+$/.test(dossier)) return null
  return `https://github.com/theonaciri/bugdeloi/blob/${commit}/${dossier}`
}

function control(value: unknown) {
  const data = object(value)
  const verdict = string(data.verdict)
  if (!verdict) return []
  const dossier = string(data.dossier)
  return [
    {
      verdict,
      source: string(data.source),
      checker: string(data.checker),
      agent: string(data.agent),
      reason: string(data.reason),
      checkedAt: string(data.checked_at),
      referenceDate: string(data.reference_date),
      dossier,
      dossierUrl: dossierUrl(dossier, string(data.commit)),
      replay: string(data.replay),
      portee: string(data.portee),
      effet: string(data.effet),
      objections: array(data.objections).flatMap((value): Objection[] => {
        const o = object(value)
        const [hypothese, verification, resultat] = [o.hypothese, o.verification, o.resultat].map(string)
        return hypothese && verification && resultat ? [{ hypothese, verification, resultat }] : []
      }),
      limites: array(data.limites).flatMap((value) => string(value) ?? []),
    },
  ]
}

export function independentControls(certificate: string | undefined) {
  if (!certificate) return []
  const data = object(JSON.parse(certificate))
  return [data.independent_reproduction, data.independent_reproduction_dila_xml].flatMap(control)
}
