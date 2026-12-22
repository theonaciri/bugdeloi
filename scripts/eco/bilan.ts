/** Agrège sans inventer les coûts des modèles absents. Seuls les cas appariés comparent deux formats. */
import { resolve } from 'node:path'

type Ligne = {
  id: string
  modele: string
  format: 'court' | 'temoin'
  entree: number
  sortie?: number
  correction?: number
  etat: string
}
const [dir, ...selection] = process.argv.slice(2)
if (!dir) throw Error('Indiquer le répertoire du pilote')
const fichier = resolve(dir, 'resultats.json')
const lignes: Ligne[] = await Bun.file(fichier).json()
for (const modele of new Set(lignes.map((l) => l.modele))) {
  const lot = lignes.filter((l) => l.modele === modele && (!selection.length || selection.includes(l.id)))
  const presentes = lot.filter((l) => l.etat !== 'absent')
  const pairs = lot
    .filter(
      (l) =>
        l.format === 'court' &&
        l.etat !== 'absent' &&
        presentes.some((x) => x.id === l.id && x.format === 'temoin'),
    )
    .map((l) => l.id)
  for (const format of ['court', 'temoin']) {
    const cas = lot.filter((l) => l.format === format)
    const controle = cas.filter((l) => l.etat !== 'absent')
    const apparies = controle.filter((l) => pairs.includes(l.id))
    console.log(
      JSON.stringify({
        modele,
        format,
        prevus: cas.length,
        recus: controle.length,
        premier: controle.filter((l) => l.etat === 'conforme').length,
        corriges: controle.filter((l) => l.etat === 'corrigé').length,
        refuses: controle.filter((l) => l.etat === 'refus').length,
        apparies: apparies.length,
        caracteresDesPremiersEchangesApparies: apparies.length
          ? apparies.reduce((n, l) => n + l.entree + (l.sortie ?? 0), 0)
          : null,
      }),
    )
  }
}
