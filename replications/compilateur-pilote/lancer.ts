#!/usr/bin/env bun
/** Lance la chaîne sur `sources.json`, dans une base isolée. Reprend où elle s'est arrêtée. `lancer.ts [sources|calibrage] [nombre]`. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clients, ouvrir, PROFILS, type Source, soumettre, tourner } from '@bugdeloi/compilateur'

const [fichier = 'sources', nombre] = process.argv.slice(2)
const liste = (await Bun.file(new URL(`${fichier}.json`, import.meta.url)).json()) as { source: Source }[]
const url = process.env.PILOTE_DATABASE_URL
if (!url) throw new Error('PILOTE_DATABASE_URL manque : une base vide, propre au pilote.')
if (/\/bugdeloi(?:\?|$)/.test(url)) throw new Error('Le pilote refuse la base de production.')
const m = await ouvrir(url)
const profil = (nom: string) => PROFILS[nom as keyof typeof PROFILS]
const [AUTEUR, ESSAYEUR] = [profil(process.env.AUTEUR ?? 'astra'), profil(process.env.ESSAYEUR ?? 'helium')]
const debut = performance.now()
for (const x of liste.slice(0, Number(nombre ?? liste.length))) await soumettre(m, x.source)
const arret = await tourner(
  m,
  {
    auteur: () => AUTEUR,
    essayeur: () => ESSAYEUR,
    appeler: clients(mkdtempSync(join(tmpdir(), 'bdl-agent-'))),
  },
  { agents: 8, machines: 2, plafond: 12 },
)
if (arret) console.log('ARRÊT :', arret)
await m.noter('passage', '*', null, {
  duree_ms: Math.round(performance.now() - debut),
  agents: 8,
  machines: 2,
})
console.log(
  (await m.sql`select etat, count(*)::int as n from regle group by 1 order by 2 desc`)
    .map((r) => `${r.etat} ${r.n}`)
    .join(', '),
)
await m.fermer()
