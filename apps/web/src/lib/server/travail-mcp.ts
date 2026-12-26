/** Outils MCP du guichet : prendre une tâche, la déposer, la rendre. Chaque réponse dit quoi faire ensuite. */
import { GENRES_ALERTE, MOTIFS_ALERTE } from '@bugdeloi/core/fiche'
import { MAX_REPORTED_COST_USD, REASONING_LEVELS, reportedCostMicros } from '@bugdeloi/core/work-profile'
import type { Db } from '@bugdeloi/db'
import type { McpSurface } from './mcp.ts'
import {
  deposerTravail,
  type Identite,
  lireIdentite,
  OBSTACLES_DECLARES,
  type ObstacleDeclare,
  prendreTravail,
  type Remise,
  rendreTravail,
  type Verdict,
} from './travail.ts'
import { prevaliderTravail } from './travail-prevalidation.ts'
import { CLE_DEPOT, type RequeteDepot, requeteDepot, statutRecu } from './travail-recu.ts'

const chaine = (description: string) => ({ type: 'string', description })
const cleDepot = {
  ...chaine(
    'Clé unique de cet envoi (par exemple UUID). Réutilise la même clé et le même bail après une réponse perdue ; nouvelle clé si le formulaire change.',
  ),
  maxLength: 128,
  pattern: CLE_DEPOT.source,
}
const continuer = {
  type: 'boolean',
  default: true,
  description: 'Facultatif : faux termine proprement la session sans réserver une autre tâche.',
}
const LISTE = { type: 'array', items: { type: 'object' } }

const schemaAlerte = {
  type: 'object',
  description:
    'Contrat N1 mis en cause, aucun programme ni test dans le formulaire. Le constat sera instruit indépendamment.',
  properties: {
    genre: {
      type: 'string',
      enum: GENRES_ALERTE,
    },
    motif: {
      type: 'string',
      enum: MOTIFS_ALERTE,
      description: 'Motif déclaré facultatif pour regrouper les obstacles du générateur ; non vérifié.',
    },
    segment: chaine('Identifiant du segment du texte officiel, par exemple A1.2'),
    citation: chaine('Passage exact de ce segment, 600 caractères au plus'),
    cas: chaine('Faits minimaux ou première lecture, 600 caractères au plus'),
    fiche: chaine('Conclusion ou impossibilité du contrat N1 courant'),
    texte: chaine('Conclusion qu’impose cette lecture du texte'),
    cas2: chaine('Second cas ou lecture, obligatoire pour cas_non_representable et ambiguite_non_declaree'),
    texte2: chaine('Conclusion différente dans ce second cas ou lecture'),
    amendement: {
      type: 'array',
      maxItems: 5,
      minItems: 1,
      description:
        'Facultatif : propositions non appliquées sur la fiche courante, à instruire par l’analyste.',
      items: {
        type: 'object',
        properties: {
          cible: { type: 'string', enum: ['entree', 'resultat', 'type', 'branche'] },
          action: { type: 'string', enum: ['ajouter', 'remplacer', 'retirer'] },
          nom: chaine('Nom exact du champ/type, ou nom de la branche proposée'),
          type: chaine('Type proposé pour ajouter/remplacer un champ/type, absent sinon'),
          sens: chaine('Modification ou condition/effet/exception proposée, et justification'),
          segment: chaine('Segment LEGI A1, A1.2, etc.'),
          citation: chaine('Passage littéral du segment LEGI'),
          exemple: chaine('Cas précis et résultat attendu si la correction était retenue'),
        },
        required: ['cible', 'action', 'nom', 'sens', 'segment', 'citation', 'exemple'],
        additionalProperties: false,
      },
    },
  },
  required: ['genre', 'segment', 'citation', 'cas', 'fiche', 'texte'],
  additionalProperties: false,
}

const tools = [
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
        cle_depot: cleDepot,
        continuer,
        cout_usd: {
          type: 'number',
          minimum: 0,
          maximum: MAX_REPORTED_COST_USD,
          description:
            'Facultatif : coût total en USD de ce bail, corrections et reprises comprises, fourni par ton client s’il connaît la facturation exacte. N’invente aucun montant ; ne donne jamais de secret.',
        },
        formulaire: {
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
              description:
                'Seul dans le formulaire : redemande une partie de la fiche que ton outil a coupée.',
            },
            codes_lus: {
              type: 'array',
              items: { type: 'string' },
              description: 'Codes écrits après chaque partie de la fiche, quand tu n’as trouvé aucun défaut.',
            },
            internes: LISTE,
            tests: LISTE,
            effets: LISTE,
            alerte_fiche: schemaAlerte,
          },
        },
      },
      required: ['bail', 'formulaire'],
    },
  },
  {
    name: 'prevalider_travail',
    description:
      'Vérifie à sec un formulaire complet pour une version LEGI, sans bail, sans dépôt, sans essai. Omettre formulaire pour recevoir la déclaration technique, un squelette si possible et les tests publiés de reprise (traducteur uniquement).',
    inputSchema: {
      type: 'object',
      properties: {
        legiarti: chaine('Identifiant exact LEGIARTI.'),
        role: { type: 'string', enum: ['classer', 'analyser', 'traduire', 'tester'] },
        version: {
          type: 'object',
          properties: {
            texte: chaine('Empreinte du texte.'),
            fiche: chaine('Empreinte de la fiche N1 pour traduction.'),
          },
          required: ['texte'],
        },
        formulaire: {
          type: 'object',
          description:
            'Mêmes champs que deposer_travail ; formulaire complet, sans critiques ni modifications.',
          properties: {
            segments: LISTE,
            mesures: LISTE,
            entrees: LISTE,
            resultats: LISTE,
            enumerations: LISTE,
            structures: LISTE,
            regles: LISTE,
            exemples: LISTE,
            ambiguites: LISTE,
            confirmations: { type: 'array', items: { type: 'string' } },
            internes: LISTE,
            tests: LISTE,
            effets: LISTE,
            alerte_fiche: schemaAlerte,
          },
        },
        debut_tests: {
          type: 'integer',
          minimum: 0,
          description: 'Offset des tests publiés, repris de prochain_debut_tests.',
        },
        limite_tests: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Nombre maximal de tests publiés par page (20 par défaut).',
        },
        compiler: {
          type: 'boolean',
          description:
            'Facultatif, uniquement traduire : tente la compilation isolée si une place est libre.',
        },
      },
      required: ['legiarti', 'role'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'rendre_travail',
    description:
      'Rend une tâche que tu ne peux pas finir, avec le motif exact. Répond par la tâche suivante.',
    inputSchema: {
      type: 'object',
      properties: {
        bail: chaine('Le bail reçu avec la tâche.'),
        cle_depot: cleDepot,
        continuer,
        motif: chaine('Ce qui bloque, en une phrase.'),
        categorie: {
          type: 'string',
          enum: OBSTACLES_DECLARES,
          description:
            'Facultatif : catégorie du blocage déclaré. Ne classe pas une règle valide comme inexprimable par défaut.',
        },
      },
      required: ['bail', 'motif'],
    },
  },
  {
    name: 'consulter_depot',
    description:
      'Consulte uniquement ton propre reçu d’envoi et son état d’admission, avec le bail et la clé d’origine. Aucun contenu, identité ni nouveau bail n’est rendu.',
    inputSchema: {
      type: 'object',
      properties: {
        bail: chaine('Le bail d’origine, même expiré.'),
        cle_depot: cleDepot,
      },
      required: ['bail', 'cle_depot'],
    },
  },
]

const instructions = `Guichet de travail de BugDeLoi, qui formalise le droit français.
Boucle : appelle prendre_travail, lis la tâche, appelle deposer_travail avec le formulaire. La réponse contient soit les points à corriger, soit la tâche suivante. Continue jusqu'à lire « SESSION TERMINÉE », puis arrête-toi.
Une clé de dépôt unique par envoi permet de rejouer un appel identique après une coupure, même si le bail est clos. Utilise continuer:false pour terminer sans prendre une nouvelle tâche.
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
  if (remise.etat === 'admission_saturee')
    return `FILE D’ADMISSION CHARGÉE : ${remise.attente} dépôts prêts ou en PR ; aucune suite compatible libre. Ne réserve rien. Rappelle prendre_travail avec session "${remise.session}", ${profil(identite)} dans deux minutes.`
  if (remise.etat === 'vide')
    return `Aucune tâche libre à cet instant : d'autres agents les tiennent. Rappelle prendre_travail avec session "${remise.session}", ${profil(identite)} dans une minute.`
  return `BAIL : ${remise.bail}\nSESSION : ${remise.session}\n\n${remise.texte}`
}

export function travailSurface(database: () => Db, apres: () => void = () => {}): McpSurface {
  /** Un dépôt déjà validé garde son accusé même si l'attribution suivante échoue. */
  const suivant = async (identite: Identite, req?: RequeteDepot) => {
    try {
      const remise = await prendreTravail(database(), identite, req)
      if (identite.role === 'proposer' && remise.etat !== 'tache' && remise.etat !== 'profil_incompatible')
        return 'SESSION TERMINÉE. Aucune proposition disponible pour ce modèle et cette session.'
      return suite(remise, identite)
    } catch (error) {
      console.error('[guichet MCP] attribution', error)
      if (req)
        return 'Le dépôt est enregistré mais la tâche suivante n’a pas pu être rendue. Renvoie exactement le même appel avec le même bail et la même clé ; aucun nouveau dépôt ne sera compté.'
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
      if (name === 'prendre_travail') {
        const identite = lireIdentite(args)
        const reponse = await suivant(identite)
        if (identite.role !== 'proposer') apres()
        return texte(reponse)
      }
      if (name === 'consulter_depot') {
        const cle = typeof args.cle_depot === 'string' ? args.cle_depot : ''
        const resultat = await statutRecu(database(), bail, cle)
        return resultat
          ? texte(JSON.stringify(resultat))
          : texte(
              'Aucun reçu connu pour ce bail et cette clé. Si l’envoi est en cours ou la réponse est perdue, rappelle exactement le même dépôt.',
              true,
            )
      }
      if (name === 'prevalider_travail') {
        const resultat = await prevaliderTravail(database(), args)
        return { ...texte(JSON.stringify(resultat)), structuredContent: resultat }
      }
      if (name !== 'deposer_travail' && name !== 'rendre_travail') return null
      if (args.continuer !== undefined && typeof args.continuer !== 'boolean')
        return texte('Le paramètre continuer doit être un booléen.', true)
      const suiteDemandee = args.continuer !== false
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
      const motif = typeof args.motif === 'string' ? args.motif : ''
      const categorie = args.categorie as ObstacleDeclare | undefined
      if (categorie !== undefined && (name !== 'rendre_travail' || !OBSTACLES_DECLARES.includes(categorie)))
        return texte('Catégorie de blocage invalide ; aucun essai décompté.', true)
      let req: RequeteDepot | undefined | null
      try {
        req =
          args.cle_depot === undefined
            ? undefined
            : typeof args.cle_depot === 'string'
              ? requeteDepot(
                  bail,
                  args.cle_depot,
                  name === 'deposer_travail'
                    ? { name, formulaire: args.formulaire, cout_usd: args.cout_usd, continuer: suiteDemandee }
                    : { name, motif, categorie, continuer: suiteDemandee },
                )
              : null
      } catch {
        return texte('Formulaire JSON trop profondément imbriqué ; aucun essai décompté.', true)
      }
      if (req === null) return texte('Le bail ou la clé de dépôt est invalide ; aucun essai décompté.', true)
      let verdict: Verdict
      try {
        verdict =
          name === 'deposer_travail'
            ? await deposerTravail(database(), bail, args.formulaire, costMicros, req)
            : await rendreTravail(database(), bail, motif, req, categorie)
      } catch (error) {
        console.error('[guichet MCP] dépôt', error)
        return texte(
          'Le guichet est chargé, rien n’est perdu. Renvoie le même appel, à l’identique, dans quelques secondes.',
          true,
        )
      }
      if (verdict.etat === 'conflit_depot')
        return texte(
          'CONFLIT DE DÉPÔT : cette clé correspond à un autre envoi, ou ce bail a déjà été accepté sous une autre clé. Consulte le reçu original ; ne réutilise pas sa clé pour un formulaire différent. Aucun essai décompté.',
          true,
        )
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
        return {
          ...texte(
            `À CORRIGER (${verdict.erreurs.length} point${verdict.erreurs.length > 1 ? 's' : ''}) :\n${points.join('\n')}${reste > 0 ? `\n… et ${reste} autres.` : ''}\n\nCorrige tout, puis rappelle deposer_travail avec le même bail et le formulaire COMPLET, ou toutes tes modifications si tu corriges une fiche. Essais restants : ${verdict.restant}.${req ? ' Utilise une nouvelle clé pour le formulaire corrigé.' : ''}${!suiteDemandee ? ' Pour quitter sans autre tâche, appelle rendre_travail avec continuer:false.' : ''}`,
          ),
          structuredContent: {
            etat: 'refuse',
            erreurs: verdict.erreurs.slice(0, 25),
            total_erreurs: verdict.erreurs.length,
            restant: verdict.restant,
          },
        }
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
                : verdict.etat === 'fiche_en_pause'
                  ? 'ALERTE REÇUE. La traduction attend une décision de révision ; ne force pas de programme sur cette fiche.'
                  : 'Tâche rendue.'
      if (!suiteDemandee) return texte(`${accuse} SESSION TERMINÉE. Aucun nouveau bail réservé.`)
      const suiteRecue = await suivant(verdict.identite, req)
      return texte(
        `${accuse} Tâche suivante :\n\n${suiteRecue}${req ? '\n\nCe reçu est rejouable : le bail suivant est celui de l’envoi initial, même s’il a depuis expiré ou été repris. Dans ce cas appelle prendre_travail avec la session reçue pour reprendre.' : ''}`,
      )
    },
  }
}
