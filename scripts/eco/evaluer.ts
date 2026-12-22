/** Rejeu hors ligne. Les fichiers d'entrée ne sont jamais exécutés ou déposés. */
import { resolve } from 'node:path'
import { analyserCourt } from '../../apps/web/src/lib/server/eco.ts'
import {
  type ArticleSource,
  controler,
  decouper,
  lireFormulaire,
  relever,
  rendre,
} from '../../packages/core/src/fiche.ts'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { sheetErrors } from '../check-sheets.ts'

const [dir, ...selection] = process.argv.slice(2)
if (!dir) throw Error('Indiquer le répertoire préparé et les numéros des dossiers.')
const lecture = async (path: string) => {
  const file = Bun.file(path)
  if (!(await file.exists())) return undefined
  if (file.size > 500000) return { size: file.size, json: null }
  const txt = await file.text()
  try {
    return { size: txt.length, json: JSON.parse(txt) }
  } catch {
    return { size: txt.length, json: null }
  }
}
const lignes = (await Bun.file(resolve(import.meta.dir, 'calibration.csv')).text())
  .trim()
  .split('\n')
  .slice(1)
const ids = selection.length ? selection : lignes.map((_, i) => String(i + 1).padStart(2, '0'))
const resultats = []
for (const id of ids) {
  if (!/^\d{2}$/.test(id)) throw Error('Numéro de cas invalide')
  const s: ArticleSource = await Bun.file(resolve(dir, 'sources', `${id}.json`)).json()
  const [node, hash, date, strate] = lignes[Number(id) - 1]?.split(',') ?? []
  if (node !== s.legiarti || hash !== s.sha256 || hash !== sha256Hex(s.text) || date !== s.dateDebut)
    throw Error('Source différente du lot')
  const segments = decouper(s.html)
  for (const modele of ['subq', 'ember', 'iceman']) {
    for (const format of ['court', 'temoin']) {
      const dossier = resolve(dir, modele, format === 'court' ? '.' : 'temoin')
      const brut = await lecture(resolve(dossier, `${id}.json`))
      const entree = (await Bun.file(resolve(dir, format, `${id}.txt`)).text()).length
      const commun = { modele, id, strate, format, entree }
      if (!brut) {
        resultats.push({ ...commun, etat: 'absent' })
        continue
      }
      const evaluer = (data: unknown) => {
        if (format === 'court') return analyserCourt(s, data)
        const form = lireFormulaire(data)
        return {
          form,
          erreurs: controler(form, segments, relever(segments)),
          revision: undefined,
          brouillon: undefined,
        }
      }
      const premier = evaluer(brut.json)
      const correction = premier.erreurs.length
        ? await lecture(resolve(dossier, `${id}.correction.json`))
        : undefined
      const final = correction
        ? premier.revision && premier.brouillon
          ? analyserCourt(s, correction.json, { revision: premier.revision, ...premier.brouillon })
          : evaluer(correction.json)
        : premier
      const erreurs = final.erreurs.map((e) => e.code)
      if (final.form && !erreurs.length) {
        const fiche = rendre(s, final.form, {
          pris: () => false,
          provenance: 'Simulation isolée sans publication.',
        })
        erreurs.push(
          ...sheetErrors(fiche.path, fiche.content, { textSha256: s.sha256, dateDebut: s.dateDebut }, true),
        )
      }
      resultats.push({
        ...commun,
        sortie: brut.size,
        correction: correction?.size ?? 0,
        etat: erreurs.length ? 'refus' : correction ? 'corrigé' : 'conforme',
        erreurs,
        revision: premier.revision,
        diagnostic: premier.erreurs.slice(0, 20),
      })
    }
  }
}
console.log(JSON.stringify(resultats, null, 2))
