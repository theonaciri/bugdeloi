import { expect, test } from 'bun:test'
import { indicesContrat, lireAlerteContrat } from './fiche-alerte.ts'

const segments = [
  {
    id: 'A1',
    texte: 'L’inscription se fait dans les quarante-huit heures, sauf les dimanches et jours fériés.',
  },
  { id: 'A2', texte: 'Le demandeur peut recevoir une aide.' },
]
const source = { legiarti: 'LEGIARTI000006737001', sha256: 'a'.repeat(64) }
const hash = 'b'.repeat(64)
const base = {
  genre: 'cas_non_representable',
  segment: 'A1',
  citation: 'dans les quarante-huit heures',
  cas: 'Vendredi 14 h, inscription lundi 14 h.',
  fiche: 'Les deux cas ont les mêmes dates civiles.',
  texte: 'Dans le délai.',
  cas2: 'Vendredi 14 h, inscription lundi 15 h.',
  texte2: 'Hors délai.',
}
const lire = (alerte_fiche: unknown) => lireAlerteContrat({ alerte_fiche }, segments, source, hash)
test('alerte structurée sur le contrat : citation, deux cas et empreintes', () => {
  const a = lire(base)
  expect(a.etat).toBe('valide')
  if (a.etat !== 'valide') throw new Error('Alerte refusée')
  expect(a.constat).toContain(source.sha256)
  expect(a.constat).toContain(hash)
  expect(a.constat).toContain(base.cas2)
  expect(lire({ ...base, cas: ' Vendredi 14 h,\n inscription lundi 14 h. ' })).toEqual(a)
  expect(lireAlerteContrat({ alerte_fiche: base }, segments, source, 'c'.repeat(64))).not.toEqual(a)
})
test('alerte non prouvée : interdire source inventée, cas identiques, mélange avec code et anciennes chaînes', () => {
  expect(lire('Sept jours sans source !')).toMatchObject({
    etat: 'invalide',
    erreur: { code: 'ALERTE_IMPRECISE' },
  })
  expect(lire({ ...base, citation: 'dans les sept jours' })).toMatchObject({
    etat: 'invalide',
    erreur: { code: 'ALERTE_SOURCE' },
  })
  expect(lire({ ...base, citation: 'peut' })).toMatchObject({
    etat: 'invalide',
    erreur: { code: 'ALERTE_SOURCE' },
  })
  expect(lire({ ...base, cas2: undefined })).toMatchObject({ etat: 'invalide' })
  expect(lire({ ...base, texte2: base.texte })).toMatchObject({ etat: 'invalide' })
  expect(
    lireAlerteContrat({ alerte_fiche: base, regles: [{ code: 'remplacement' }] }, segments, source, hash),
  ).toMatchObject({
    etat: 'invalide',
    erreur: { code: 'ALERTE_MELANGEE' },
  })
  expect(lireAlerteContrat({}, segments, source, hash)).toEqual({ etat: 'absente' })
})
test('un cas N1 contraire au texte et une anomalie juridique ne sont pas le même signalement', () => {
  const contr = {
    genre: 'conclusion_contraire',
    segment: 'A1',
    citation: base.citation,
    cas: 'Durée nette 49 heures',
    fiche: 'Dans le délai',
    texte: 'Hors délai',
  }
  expect(lire(contr)).toMatchObject({ etat: 'valide' })
  expect(lire({ ...contr, fiche: contr.texte })).toMatchObject({ etat: 'invalide' })
  expect(lire({ ...contr, genre: 'contradiction_loi' })).toMatchObject({ etat: 'invalide' })
})
test('indices de lecture : cardinalité, concession, qualification et effet, sans refus ni preuve', () => {
  const indices = indicesContrat([
    { id: 'A1', texte: 'Les exemplaires sont établis en double exemplaire.' },
    { id: 'A2', texte: 'Les ayants droit peuvent en bénéficier alors même qu’ils résident à l’étranger.' },
    { id: 'A3', texte: 'Le siège est à Paris.' },
  ])
  expect(indices).toHaveLength(2)
  expect(indices[0]).toContain('cardinalité')
  expect(indices[1]).toContain('concession')
  expect(indices[1]).toContain('qualité')
  expect(indices[1]).toContain('permission')
})

test('amendement concret : noms et citations ancrés au contrat et au texte, jamais application', () => {
  const declaration = {
    scope: 'Inscription',
    types: 'déclaration énumération Délai:\n  -- Conforme\n  -- NonConforme',
    entrees: [
      { nom: 'date_d_application', type: 'date' },
      { nom: 'date_inscription', type: 'date' },
    ],
    resultats: [{ nom: 'conforme', type: 'Délai' }],
    champ: [],
  }
  const proposition = {
    cible: 'entree',
    action: 'ajouter',
    nom: 'heures_net',
    type: 'décimal',
    sens: 'Durée qualifiée, hors dimanche et jours fériés, en heures.',
    segment: 'A1',
    citation: base.citation,
    exemple: '49 heures nettes : hors délai.',
  }
  const lire = (amendement: unknown) =>
    lireAlerteContrat({ alerte_fiche: { ...base, amendement } }, segments, source, hash, declaration)
  const a = lire([proposition])
  expect(a).toMatchObject({ etat: 'valide', alerte: { amendement: [proposition] } })
  if (a.etat !== 'valide') throw new Error('Alerte invalide')
  expect(a.constat).toContain('propositions d’amendement (non appliquées)')
  expect(a.constat.endsWith(' ; motif déclaré : NON_RENSEIGNE')).toBeTrue()
  const b = lireAlerteContrat(
    { alerte_fiche: { ...base, motif: 'QUALITE_ABSENTE', amendement: [proposition] } },
    segments,
    source,
    hash,
    declaration,
  )
  expect(b.etat).toBe('valide')
  if (b.etat !== 'valide') throw new Error('Alerte invalide')
  expect(b.constat).toContain('propositions d’amendement (non appliquées)')
  expect(b.constat.endsWith(' ; motif déclaré : QUALITE_ABSENTE')).toBeTrue()
  expect(declaration.entrees).toHaveLength(2)
  expect(lire([{ ...proposition, nom: 'date_inscription' }])).toMatchObject({
    etat: 'invalide',
    erreur: { code: 'ALERTE_AMENDEMENT' },
  })
  expect(lire([{ ...proposition, action: 'remplacer' }])).toMatchObject({ etat: 'invalide' })
  expect(lire([{ ...proposition, action: 'remplacer', nom: 'date_inscription' }])).toMatchObject({
    etat: 'valide',
  })
  expect(
    lire([{ ...proposition, cible: 'type', nom: 'Délai', action: 'remplacer', type: 'énumération' }]),
  ).toMatchObject({ etat: 'valide' })
  expect(
    lire([{ ...proposition, action: 'retirer', nom: 'date_d_application', type: undefined }]),
  ).toMatchObject({ etat: 'invalide' })
  expect(lire([{ ...proposition, citation: 'sept jours sans source' }])).toMatchObject({ etat: 'invalide' })
})

test('motif déclaré optionnel : jamais inféré rétroactivement, ancré dans la déduplication', () => {
  const a = lire(base)
  const b = lire({ ...base, motif: 'DATE_CHARNIERE_ABSENTE' })
  expect(a.etat).toBe('valide')
  expect(b.etat).toBe('valide')
  if (a.etat !== 'valide' || b.etat !== 'valide') throw new Error('Alerte invalide')
  expect(a.constat.endsWith(' ; motif déclaré : NON_RENSEIGNE')).toBeTrue()
  expect(b.constat.endsWith(' ; motif déclaré : DATE_CHARNIERE_ABSENTE')).toBeTrue()
  expect(a.constat.split(']')[0]).not.toEqual(b.constat.split(']')[0])
  expect(lire({ ...base, motif: 'inventé' })).toMatchObject({ etat: 'invalide' })
})

test('le texte libre ne peut pas produire le suffixe canonique d’un motif déclaré', () => {
  const a = lire({ ...base, texte2: 'Hors délai ; motif déclaré : QUALITE_ABSENTE' })
  expect(a.etat).toBe('valide')
  if (a.etat !== 'valide') throw new Error('Alerte invalide')
  expect(a.constat).toContain('motif déclaré : QUALITE_ABSENTE')
  expect(a.constat.endsWith(' ; motif déclaré : NON_RENSEIGNE')).toBeTrue()
  expect(/ ; motif déclaré : (QUALITE_ABSENTE|DATE_CHARNIERE_ABSENTE)$/.test(a.constat)).toBeFalse()
})
