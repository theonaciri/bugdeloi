# Contrôle d'un projet de texte (`/controle`)

Page publique : on colle un projet de loi, de décret ou un amendement, les détecteurs de texte le lisent et
rendent des indices. Rien n'est stocké. Code : `packages/sweep/src/text-check.ts`,
`apps/web/src/lib/server/text-check.ts`, `apps/web/src/routes/controle/`.

## Choix

- **Le texte devient un article fictif.** Un alinéa par ligne, passé par `buildContext` comme un article de
  LEGI. Chaque détecteur est lancé par son `scan` avec `only` sur cet article : aucune règle n'est recopiée,
  aucun fichier de `detectors/` n'est modifié.
- **Seule règle propre à la page** : le renvoi vers un numéro absent de la base. Le balayage le compte sans le
  publier (`couples_inconnus_de_la_base`). Ici, un numéro faux dans un projet est l'indice utile. Moyen, ou
  faible quand le texte crée lui-même l'article (« Art. L. 1-1 », « il est inséré un article … »).
- **Code de référence au choix** (CSS, CGI, CCH ou aucun). Sans lui, un renvoi qui ne nomme pas son code
  n'est pas jugé : la précision passe avant le rappel, comme dans `ref-morte-texte`.
- **Décrets** : les délégations sont lues sans aucun article réglementaire en face. Un projet n'a pas encore
  de texte d'application. La page le dit et ne cherche pas si un texte existe pour un article déjà en vigueur.
- **Forces ajoutées là où le détecteur n'en donne pas.** Renvoi à un article sans version en vigueur : fort,
  faible si `hintsAround` relève une rédaction antérieure ou une disposition transitoire. Parenthèses et
  crochets : fort ; guillemets « » : moyen (un extrait coupe souvent une citation) ; droits : faible.
  Marqueur répété : moyen.
- **Aucune écriture.** Requêtes en lecture seule sur le pool du site. Les paramètres envoyés à Postgres sont
  des identifiants LEGIARTI, jamais le texte. En cas d'erreur, seuls son nom et son code sont journalisés.
  La réponse à l'envoi est `no-store`. Le texte transite par Cloudflare, ce que la page indique.
- **Débit** : `createDeskRateLimiter` (30 par minute et par adresse, `cf-connecting-ip` via `ADDRESS_HEADER`),
  avec un compteur distinct de celui du guichet. La limite s'applique avant la lecture du corps.
- **Exemples** : trois articles de LEGI recopiés avec leur LEGIARTI et leur version (CSS D161-13, CSS
  L643-2-1, CCH R442-4). Ils sont recalculés à chaque essai : une mise à jour LEGI peut les vider.
- **Dépendance** : `apps/web` déclare `@bugdeloi/sweep` (paquet du dépôt) et n'importe que
  `@bugdeloi/sweep/text-check`, qui n'entraîne ni le lanceur Podman ni les détecteurs sur le corpus.

## Bornes

Le site exécute les détecteurs dans son unique processus. Ces bornes empêchent un texte fabriqué de
l'arrêter. Aucune ne refuse un article en vigueur au 09/12/2026.

| Borne                             | Valeur | Relevé dans LEGI |
| --------------------------------- | -----: | ---------------: |
| Caractères du texte               | 50 000 |                — |
| Caractères d'un alinéa            |  5 000 |            4 005 |
| Renvois à un article              |    400 |    120 (99,99 %) |
| Mentions « décret » ou « arrêté » |    100 |               17 |
| Niveaux de subdivision enchaînés  |      8 |                5 |

### Motif exponentiel dans `renvoi-subdivision` (à corriger dans le détecteur)

`LABEL` y propose `[IVXLCDM]+` puis `[A-Z]` : un « I » se lit de deux façons. Sur `au I du I du I … x`,
le temps double à chaque niveau : 24 niveaux (121 caractères) prennent 3,2 s, 40 niveaux ne finissent pas.
Aucun article de LEGI ne déclenche ce cas (5 niveaux au plus). La page refuse plus de 8 niveaux avant de
lancer le détecteur. Correction proposée, sans changement des chaînes reconnues : remplacer `[IVXLCDM]+`
par `[IVXLCDM]{2,}` dans `LABEL`, puisque `[A-Z]` couvre déjà la lettre seule. Elle n'est pas faite ici :
elle touche un détecteur versionné.

Les motifs de négation de `decret-attendu` ont aussi un coût au carré : un alinéa de 50 000 caractères sans
ponctuation a tourné 189 s. Les bornes d'alinéa et de mentions le ramènent sous la seconde.

## Mesures (09/12/2026, hôte de production, base `bugdeloi`, `nice`)

| Cas                                                        |       Durée |
| ---------------------------------------------------------- | ----------: |
| Premier contrôle après un démarrage ou une ingestion       | 1,2 à 1,5 s |
| Contrôles suivants (exemples de la page)                   |   6 à 45 ms |
| 390 renvois vers les plus gros articles du CSS (21 000 c.) |       0,6 s |
| Pire texte fabriqué trouvé dans les bornes (45 000 c.)     |       0,8 s |

Le premier contrôle construit l'index des numéros (72 000 versions, regroupées par `buildContext`). Pendant
ce calcul, les autres requêtes attendent jusqu'à 0,9 s. L'index est gardé en mémoire tant que
`legi_state` ne change pas : une fois par ingestion. La mémoire du processus passe d'environ 128 Mio à
160–320 Mio selon le ramasse-miettes, sous le plafond de 768 Mio du service.

## Limites

- CGI, CSS et CCH seulement. Les renvois à une loi, un décret ou un autre code ne sont pas lus.
- Les plages « X à Y » ne jugent que leurs bornes.
- Un extrait collé peut produire à tort un indice de ponctuation ou de subdivision.
- Les détecteurs `definitions`, `ref-morte-liens` (liens LEGI) et `catala-defauts` ne s'appliquent pas à un
  texte collé : pas branchés.
- Pas de comparaison entre le projet et la version en vigueur de l'article qu'il modifie.
