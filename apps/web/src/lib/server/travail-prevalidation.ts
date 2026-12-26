/** Aucun accès aux tâches, dépôts ou tests conservés. Seuls le texte et la fiche publique comptent. */
import { controler, decouper, type Erreur, lireFormulaire, relever } from '@bugdeloi/core/fiche'
import { LEGIARTI_RE, sha256Hex } from '@bugdeloi/core/legi'
import { accorder, controlerTraduction, lireTraduction } from '@bugdeloi/core/traduction'
import type { Db } from '@bugdeloi/db'
import { frozenInterfaces } from './interfaces.ts'
import { controlerTri, lireArticle } from './travail.ts'
import { contratDe } from './travail-traduction.ts'

const erreur = (code: string, message: string, etat = 'a_corriger') => ({
  etat,
  erreurs: [{ code, message }],
})

// Par processus, sans file d'attente ni identifiant fourni par l'appelant.
let validations = 0
let fenetre = 0
let simultanees = 0
export async function prevaliderTravail(database: Db, args: Record<string, unknown>) {
  const now = Date.now()
  if (now >= fenetre) {
    fenetre = now + 1000
    validations = 0
  }
  if (simultanees >= 2 || validations >= 8)
    return erreur('PREVALIDATION_OCCUPEE', 'Réessaie plus tard ou dépose normalement.', 'occupe')
  validations++
  const { legiarti: id, role, formulaire: form } = args
  if (
    typeof id !== 'string' ||
    !LEGIARTI_RE.test(id) ||
    (role !== 'classer' && role !== 'analyser' && role !== 'traduire' && role !== 'tester') ||
    Object.keys(args).some((k) => !['legiarti', 'role', 'formulaire'].includes(k))
  )
    return erreur('PREVALIDATION_PARAMETRES', 'Indique seulement legiarti, role et formulaire.')
  if (
    !form ||
    typeof form !== 'object' ||
    Array.isArray(form) ||
    ['modifications', 'codes_lus', 'critiques', 'lire_partie', 'alerte_fiche'].some((k) => k in form)
  )
    return erreur(
      'PREVALIDATION_FORMULAIRE',
      'Fournis un formulaire complet sans critique, alerte ni lecture par parties.',
    )
  if (Buffer.byteLength(JSON.stringify(form)) > 300 * 1024)
    return erreur('PREVALIDATION_TAILLE', 'Le formulaire dépasse 300 Kio.')
  simultanees++
  try {
    const source = await database.transaction((tx) => lireArticle(tx, id), { accessMode: 'read only' })
    if (sha256Hex(source.text) !== source.sha256)
      return erreur('TEXTE_INCOHERENT', 'Empreinte du texte incohérente.', 'indisponible')
    let erreurs: Erreur[]
    if (role === 'classer') erreurs = controlerTri(source, form).erreurs
    else {
      const segments = decouper(source.html)
      const mesures = relever(segments)
      if (role === 'analyser') erreurs = controler(lireFormulaire(form), segments, mesures)
      else {
        const contrat = contratDe(id)
        if (!contrat || frozenInterfaces().get(id)?.hash !== source.sha256)
          return erreur('FICHE_INDISPONIBLE', 'Aucune interface figée concordante.', 'indisponible')
        erreurs = controlerTraduction(
          accorder(lireTraduction(form), contrat.declaration),
          contrat.declaration,
          segments,
          mesures,
          role === 'tester',
          source,
          contrat.analyse,
          source.text,
        )
      }
    }
    return {
      etat: erreurs.length ? 'a_corriger' : 'valide_statique',
      total_erreurs: erreurs.length,
      erreurs: erreurs.slice(0, 25),
    }
  } catch (e) {
    if (e instanceof Error && e.message === `Article ${id} absent ou sans date`)
      return erreur('ARTICLE_ABSENT', 'Article absent ou sans date.', 'indisponible')
    throw e
  } finally {
    simultanees--
  }
}
