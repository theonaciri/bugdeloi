import { error } from '@sveltejs/kit'
import { EDITOR_PRESETS, findPreset } from '#lib/editor-presets.ts'
import {
  EDITOR_LIMITS,
  listEditableFiles,
  maxSourceBytes,
  officialText,
  oraclesFor,
  readEditableFile,
  scenarioForm,
} from '#lib/server/editor-sandbox.ts'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

const CODE_LABELS = {
  cgi: 'Code général des impôts',
  css: 'Code de la sécurité sociale',
  cch: 'Code de la construction et de l’habitation',
} as const

export const load: PageServerLoad = ({ url, setHeaders }) => {
  const files = listEditableFiles()
  const fallback =
    EDITOR_PRESETS.find((preset) => files.some((f) => f.path === preset.file))?.file ?? files[0]?.path
  const requested = url.searchParams.get('fichier') ?? fallback ?? ''
  const file = files.find((f) => f.path === requested)
  if (!file) error(404, 'Fichier introuvable dans le corpus')
  const official = readEditableFile(file.path)
  if (official === null) error(404, 'Fichier introuvable dans le corpus')

  const preset = findPreset(file.path) ?? null
  const form = scenarioForm(official, preset?.scenarioScope ?? null)
  if (preset && !form.unsupported) {
    form.fields = form.fields.map((field) => ({
      ...field,
      value: preset.scenario[field.name] ?? field.value,
    }))
  }
  const oracles = oraclesFor(official)

  setHeaders({ 'cache-control': CACHE.data })
  return {
    file,
    official,
    sections: officialText(official),
    preset,
    scenario: form,
    oracleCount: oracles?.count ?? 0,
    presets: EDITOR_PRESETS.filter((p) => files.some((f) => f.path === p.file)).map((p) => ({
      id: p.id,
      file: p.file,
      title: p.title,
      summary: p.summary,
    })),
    groups: (['cgi', 'css', 'cch'] as const)
      .map((code) => ({
        code,
        label: CODE_LABELS[code],
        files: files.filter((f) => f.code === code).map((f) => ({ path: f.path, label: f.label })),
      }))
      .filter((group) => group.files.length > 0),
    fileCount: files.length,
    limits: {
      timeoutSeconds: EDITOR_LIMITS.timeoutMs / 1000,
      memoryMb: EDITOR_LIMITS.memoryMb,
      perMinute: EDITOR_LIMITS.perMinute,
      maxKio: Math.floor(maxSourceBytes(official) / 1024),
    },
  }
}
