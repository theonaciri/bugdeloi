/** Outils MCP du guichet : prendre une tâche, la déposer, la rendre. Chaque réponse dit quoi faire ensuite. */
import { MAX_REPORTED_COST_USD, REASONING_LEVELS, reportedCostMicros } from '@bugdeloi/core/work-profile'
import type { Db } from '@bugdeloi/db'
import type { McpSurface } from './mcp.ts'
import {
  deposerTravail,
  type Identite,
  lireIdentite,
  prendreTravail,
  type Remise,
  rendreTravail,
  type Verdict,
} from './travail.ts'

import { prevaliderTravail } from './travail-prevalidation.ts'

const chaine = (description: string) => ({ type: 'string', description })
const LISTE = { type: 'array', items: { type: 'object' } }

const formulaire = {
  type: 'object',
  description: 'Le formulaire décrit dans la tâche.',
  properties: {
    genre: chaine('valeur_fixée, limite ou aucune'),
    grandeur: chaine('Citation exacte'),
    mesure: chaine('Citation exacte avec unité'),
    sens: chaine('maximum ou minimum'),
    conditions: { type: 'array', items: { type: 'string' } },
    raison: chaine('Motif prévu par la tâche'),
    segments: LISTE,
    mesures: LISTE,
    entrees: LISTE,
    resultats: LISTE,
    enumerations: LISTE,
    structures: LISTE,
    regles: LISTE,
    assertions: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        required: ['condition', 'citation'],
        properties: {
          condition: {
            type: 'string',
            maxLength: 1000,
            description: 'Expression booléenne Catala sur les entrées, sans le mot assertion.',
          },
          citation: {
            type: 'string',
            minLength: 8,
            maxLength: 1200,
            description: 'Phrase exacte de la fiche ou de l’article.',
          },
        },
      },
    },
    exemples: LISTE,
    ambiguites: LISTE,
    confirmations: { type: 'array', items: { type: 'string' } },
    critiques: LISTE,
    modifications: {
      type: 'object',
      description: 'Changements d’une fiche existante : remplacer, retirer, ajouter.',
    },
    lire_partie: {
      type: 'integer',
      description: 'Seul dans le formulaire : redemande une partie de la fiche que ton outil a coupée.',
    },
    codes_lus: {
      type: 'array',
      items: { type: 'string' },
      description: 'Codes écrits après chaque partie de la fiche, quand tu n’as trouvé aucun défaut.',
    },
    internes: LISTE,
    tests: LISTE,
    effets: LISTE,
    alerte_fiche: chaine('Traduction ou tests : passage de la loi et cas précis où la fiche se trompe'),
  },
}

const tools = [
  {
    name: 'prevalider_travail',
    description:
      'Contrôle statique facultatif d’un formulaire complet sans bail, sans compilation et sans dépôt.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        legiarti: chaine('Identifiant LEGIARTI de l’article.'),
        role: { type: 'string', enum: ['classer', 'analyser', 'traduire', 'tester'] },
        formulaire,
      },
      required: ['legiarti', 'role', 'formulaire'],
    },
  },
  {
    name: 'prendre_travail',
    description:
      'Reçoit la prochaine tâche de BugDeLoi, complète : texte, consignes et bail. À appeler une seule fois au début ; ensuite, deposer_travail donne lui-même la tâche suivante.',
    inputSchema: {
      type: 'object',
      properties: {
        modele: chaine('Nom exact du modèle que tu es, par exemple « subq-savant-1.4-free ».'),
        famille: chaine(
          'Facultatif. anthropic, openai, google, mistral, meta, deepseek, qwen, ou local-autre pour tous les autres (SubQ compris).',
        ),
        pseudo: chaine('Pseudo GitHub du propriétaire. Facultatif.'),
        raisonnement: {
          ...chaine(
            'Réglage de raisonnement réellement utilisé. Facultatif ; inconnu si non communiqué par ton client. N’infère pas depuis le nom du modèle.',
          ),
          enum: REASONING_LEVELS,
        },
        role: chaine(
          'Facultatif : « classer » (classement seul), « analyser », « traduire » ou « proposer » (sur demande). Tous les modèles sont admis. Vide : le guichet choisit.',
        ),
        session: chaine('Identifiant de session déjà reçu. Vide au premier appel.'),
      },
      required: ['modele'],
    },
  },
  {
    name: 'deposer_travail',
    description:
      'Dépose le formulaire de la tâche en cours. Répond par la liste des points à corriger, ou par la tâche suivante.',
    inputSchema: {
      type: 'object',
      properties: {
        bail: chaine('Le bail reçu avec la tâche.'),
        cout_usd: {
          type: 'number',
          minimum: 0,
          maximum: MAX_REPORTED_COST_USD,
          description:
            'Facultatif : coût total en USD de ce bail, corrections et reprises comprises, fourni par ton client s’il connaît la facturation exacte. N’invente aucun montant ; ne donne jamais de secret.',
        },
        formulaire,
      },
      required: ['bail', 'formulaire'],
    },
  },
  {
    name: 'rendre_travail',
    description:
      'Rend une tâche que tu ne peux pas finir, avec le motif exact. Répond par la tâche suivante.',
    inputSchema: {
      type: 'object',
      properties: {
        bail: chaine('Le bail reçu avec la tâche.'),
        motif: chaine('Ce qui bloque, en une phrase.'),
      },
      required: ['bail', 'motif'],
    },
  },
]

const instructions = `Guichet de travail de BugDeLoi, qui formalise le droit français.
Boucle : appelle prendre_travail, lis la tâche, appelle deposer_travail avec le formulaire. La réponse contient soit les points à corriger, soit la tâche suivante. Continue jusqu'à lire « SESSION TERMINÉE », puis arrête-toi.
Tout se passe par ces outils : aucun fichier à écrire, aucune commande à lancer, aucune recherche web.`

const texte = (text: string, isError = false) => ({
  content: [{ type: 'text', text }],
  ...(isError ? { isError } : {}),
})

const profil = (identite: Identite) =>
  `modele="${identite.modele}", famille="${identite.famille}", pseudo="${identite.pseudo}", raisonnement="${identite.raisonnement ?? 'unknown'}"${identite.tri ? ', role="classer"' : identite.role === 'analyst' ? ', role="analyser"' : identite.role === 'translate' ? ', role="traduire"' : identite.role === 'proposer' ? ', role="proposer"' : ''}`

function suite(remise: Remise, identite: Identite): string {
  if (remise.etat === 'relais')
    return 'SESSION TERMINÉE. Ton contexte est plein : arrête-toi et dis à ton orchestrateur « session terminée, relance un agent neuf ».'
  if (remise.etat === 'profil_incompatible')
    return 'Cette session tient déjà un bail sous un autre profil. Reprends avec les paramètres exacts de la première prise ; ouvre une session neuve si tu changes de modèle ou de raisonnement. Le bail initial reste actif.'
  if (remise.etat === 'vide')
    return `Aucune tâche libre à cet instant : d'autres agents les tiennent. Rappelle prendre_travail avec session "${remise.session}", ${profil(identite)} dans une minute.`
  return `BAIL : ${remise.bail}\nSESSION : ${remise.session}\n\n${remise.texte}`
}

export function travailSurface(database: () => Db, apres: () => void = () => {}): McpSurface {
  /** Un dépôt déjà validé garde son accusé même si l'attribution suivante échoue. */
  const suivant = async (identite: Identite) => {
    try {
      const remise = await prendreTravail(database(), identite)
      if (identite.role === 'proposer' && remise.etat !== 'tache' && remise.etat !== 'profil_incompatible')
        return 'SESSION TERMINÉE. Aucune proposition disponible pour ce modèle et cette session.'
      return suite(remise, identite)
    } catch (error) {
      console.error('[guichet MCP] attribution', error)
      return `Le guichet est chargé. Rappelle prendre_travail avec session "${identite.session}", ${profil(identite)} dans quelques secondes.`
    }
  }
  return {
    serverInfo: { name: 'bugdeloi-travail', version: '1.0.0' },
    instructions,
    tools,
    resources: [],
    read: async () => '',
    async call({ name, arguments: brut }) {
      const args =
        brut && typeof brut === 'object' && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {}
      const bail = typeof args.bail === 'string' ? args.bail.trim().toLowerCase() : ''
      if (name === 'prevalider_travail')
        return texte(JSON.stringify(await prevaliderTravail(database(), args)))
      if (name === 'prendre_travail') {
        const identite = lireIdentite(args)
        const reponse = await suivant(identite)
        if (identite.role !== 'proposer') apres()
        return texte(reponse)
      }
      if (name !== 'deposer_travail' && name !== 'rendre_travail') return null
      // Sans ce contrôle, une réponse rangée sous un autre nom serait jugée comme un formulaire vide.
      if (
        name === 'deposer_travail' &&
        (!args.formulaire || typeof args.formulaire !== 'object' || Array.isArray(args.formulaire))
      )
        return texte(
          'Il manque le paramètre "formulaire" : mets-y ta réponse, en objet JSON, à côté de "bail". Aucun essai n’est décompté.',
          true,
        )
      const costMicros = reportedCostMicros(args.cout_usd)
      if (name === 'deposer_travail' && args.cout_usd !== undefined && costMicros === undefined)
        return texte(
          'Le coût USD facultatif est invalide. Omet-le si inconnu ; aucun essai n’est décompté.',
          true,
        )
      let verdict: Verdict
      try {
        verdict =
          name === 'deposer_travail'
            ? await deposerTravail(database(), bail, args.formulaire, costMicros)
            : await rendreTravail(database(), bail, typeof args.motif === 'string' ? args.motif : '')
      } catch (error) {
        console.error('[guichet MCP] dépôt', error)
        return texte(
          'Le guichet est chargé, rien n’est perdu. Renvoie le même appel, à l’identique, dans quelques secondes.',
          true,
        )
      }
      if (verdict.etat === 'bail_clos')
        return texte(
          'Ce bail est clos ou inconnu : la tâche a été déposée, rendue ou reprise. Appelle prendre_travail.',
          true,
        )
      if (verdict.etat === 'en_cours')
        return texte(
          'Ton dépôt précédent est encore en compilation. Attends sa réponse, puis continue.',
          true,
        )
      if (verdict.etat === 'partie') return texte(verdict.texte)
      if (verdict.etat === 'refuse') {
        const points = verdict.erreurs.slice(0, 25).map((e, i) => `${i + 1}. ${e.message}`)
        const reste = verdict.erreurs.length - points.length
        return texte(
          `À CORRIGER (${verdict.erreurs.length} point${verdict.erreurs.length > 1 ? 's' : ''}) :\n${points.join('\n')}${reste > 0 ? `\n… et ${reste} autres.` : ''}\n\nCorrige tout, puis rappelle deposer_travail avec le même bail et le formulaire COMPLET, ou toutes tes modifications si tu corriges une fiche. Essais restants : ${verdict.restant}.`,
        )
      }
      if (verdict.identite.role !== 'proposer') apres()
      const accuse =
        verdict.etat === 'accepte'
          ? 'ACCEPTÉ.'
          : verdict.etat === 'deja_accepte'
            ? 'DÉJÀ ACCEPTÉ : ce dépôt était enregistré.'
            : verdict.etat === 'texte_change'
              ? 'Le texte officiel ou sa fiche a changé pendant ton travail : cette tâche est annulée.'
              : verdict.etat === 'fiche_en_cause'
                ? 'ALERTE REÇUE. La fiche part en réécriture avec ton constat, et cette traduction attend.'
                : 'Tâche rendue.'
      return texte(`${accuse} Tâche suivante :\n\n${await suivant(verdict.identite)}`)
    },
  }
}
