/** Écriture CSV (RFC 4180, séparateur virgule, fins de ligne LF). */
const cellule = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)

export const csv = (entetes: string[], lignes: string[][]) =>
  `${[entetes, ...lignes].map((l) => l.map(cellule).join(',')).join('\n')}\n`
