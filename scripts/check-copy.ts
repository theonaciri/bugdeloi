#!/usr/bin/env bun
/**
 * Contrôle anti-slop éditorial (Humanizer + Impeccable clarify) sur les pages publiques 2.0
 * et les dossiers d'enquêtes. Interdit les accroches commerciales, tics IA et titres creux.
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const FILES = [
  'apps/web/src/routes/+layout.svelte',
  'apps/web/src/routes/+page.svelte',
  'apps/web/src/routes/simuler/+page.svelte',
  'apps/web/src/routes/experiences/+page.svelte',
  'apps/web/src/routes/experiences/impot-revenu/+page.svelte',
  'apps/web/src/routes/experiences/revenu-disponible/+page.svelte',
  'apps/web/src/routes/join/+page.svelte',
  'apps/web/src/routes/taches/+page.svelte',
  'apps/web/src/routes/enquetes/+page.svelte',
  'apps/web/src/routes/enquetes/[slug]/+page.svelte',
  'apps/web/src/routes/reformes/+page.svelte',
  'apps/web/src/routes/atelier/+page.svelte',
  'apps/web/src/routes/methode/+page.svelte',
  'apps/web/src/lib/components/v2/Simulateur.svelte',
  'apps/web/src/lib/components/v2/Rejeu.svelte',
  'apps/web/src/lib/components/v2/BudgetTable.svelte',
  'apps/web/src/lib/components/v2/LawPassage.svelte',
  'packages/sociofiscal/src/enquetes.ts',
]

const BANNED: { label: string; pattern: RegExp }[] = [
  { label: 'accroche « 1 € de plus »', pattern: /1[\s\u00a0]*€\s*de\s+plus/iu },
  {
    label: 'accroche « un euro de plus »',
    pattern: /un\s+euro\s+(?:de\s+revenu\s+)?en\s+plus|un\s+euro\s+de\s+plus/iu,
  },
  { label: 'accroche commerciale « Gagnez … perdez »', pattern: /gagnez\s+\d|perdez\s+\d/iu },
  { label: 'formule générique « étape par étape »', pattern: /étape\s+par\s+étape/iu },
  { label: 'jargon produit « Boîte de Verre »', pattern: /boîte\s+de\s+verre/iu },
  { label: 'jargon produit « Banc d’essai »', pattern: /banc\s+d['’]essai/iu },
  { label: 'emphase « Oracle »', pattern: /\boracle\s+(?:juridique\s+)?mcp\b/iu },
  { label: 'emphase « fantôme »', pattern: /\bfantôme\b/iu },
  {
    label: 'accroche CTA « Découvrez / Explorez »',
    pattern: /\b(?:découvrez|explorez|discover|explore)\b/iu,
  },
  {
    label: 'cliché IA (emphase creuse)',
    pattern: /\b(?:véritable|incontournable|redoutable|crucial|pivotal|au\s+cœur\s+de|sans\s+friction)\b/iu,
  },
  {
    label: 'annonce artificielle « En bref : »',
    pattern: /\b(?:en\s+bref|in\s+short|voici\s+ce\s+que)\s*:/iu,
  },
  { label: 'contraste rhétorique « pas seulement … mais »', pattern: /\bpas\s+seulement\b.{1,60}\bmais\b/iu },
]

const issues: string[] = []

for (const rel of FILES) {
  const content = readFileSync(resolve(rel), 'utf8')
  const visible = rel.endsWith('.svelte')
    ? content.replace(/<style[\s\S]*?<\/style>/gu, '').replace(/<!--[\s\S]*?-->/gu, '')
    : content

  for (const { label, pattern } of BANNED) {
    const match = pattern.exec(visible)
    if (match) {
      const line = visible.slice(0, match.index).split('\n').length
      issues.push(`${rel}:${line} · ${label} (${match[0].trim()})`)
    }
  }

  if (rel.endsWith('.svelte')) {
    for (const m of visible.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/giu)) {
      const tag = m[1]
      const raw = (m[2] ?? '')
        .replace(/<[^>]+>/gu, '')
        .replace(/\{[^}]*\}/gu, '')
        .replace(/\s+/gu, ' ')
        .trim()
      if (!raw) continue
      const line = visible.slice(0, m.index).split('\n').length
      if (raw.includes('—')) issues.push(`${rel}:${line} · tiret cadratin dans <${tag}> (${raw})`)
      if (/\.$/.test(raw)) issues.push(`${rel}:${line} · point final dans <${tag}> (${raw})`)
      if (/^\d+\.\s+/.test(raw)) issues.push(`${rel}:${line} · numéro dans <${tag}> (${raw})`)
    }
  }
}

if (issues.length > 0) {
  console.error(`check-copy : ${issues.length} défaut(s) éditorial(aux) relevé(s) :`)
  for (const issue of issues) console.error(`  - ${issue}`)
  process.exit(1)
}

console.log(`check-copy : OK (${FILES.length} fichiers vérifiés, 0 formulation bannie).`)
