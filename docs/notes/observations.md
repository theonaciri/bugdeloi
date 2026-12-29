# Observations déposées sans compte

Depuis une fiche `/anomalies/<id>`, toute personne peut contester ou compléter un constat. Un programme contrôle
l'envoi, sans IA, puis lui donne un numéro public : `/observations/<n>`.

Une observation est « reçue, passage retrouvé », jamais « vraie ». Elle ne change ni le statut du constat, ni un
compteur, ni un niveau de preuve.

## Contrat

`POST /api/observations`, JSON, schéma fermé (`apps/web/src/lib/observation-contract.ts`). Le formulaire et le bloc rendu
par l'IA du lecteur donnent le même objet.

| Champ         | Contenu                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `contrat`     | `bugdeloi-observation@1`                                                                                    |
| `constat`     | `F-AAAA-NNNN`, présent au registre                                                                          |
| `type`        | `contre-exemple`, `version-renvoi`, `ecart-calcul` ou `rejeu`                                               |
| `article`     | `LEGIARTI` et 12 chiffres, présent dans `legal_article` ; `null` possible pour `rejeu`                      |
| `version`     | début de la version (`AAAA-MM-JJ`), ou `null`                                                               |
| `passage`     | 12 à 2 000 caractères, retrouvés mot pour mot après `normalizeLegalText` ; `null` possible pour `rejeu`     |
| `explication` | 1 000 caractères au plus                                                                                    |
| `autre_date`  | `true` si l'auteur cite volontairement une version que LEGI ne signale pas en vigueur à la date du contrôle |

La date du contrôle vient de `certificate.proof.projection_date`. Sans elle, la provenance est `inconnue` et la page affiche
« non déterminé » : la date d'enregistrement ne la remplace jamais. `isInForce` dit ce que LEGI signale à cette date, pas
quelles dispositions transitoires s'appliquent. L'empreinte du texte lu est gardée : la page de suivi signale un texte modifié.

L'en-tête `Idempotency-Key` porte un UUID aléatoire tiré par le navigateur. Renvoyer le même envoi rend le même numéro, ne compte pas
comme un nouveau dépôt et reste possible quand le plafond du jour est atteint, dans la limite de 10 envois par minute.
Le contenu n'est jamais comparé : aucune réponse ne permet de deviner l'explication d'une autre personne. Deux envois
identiques faits séparément reçoivent donc deux numéros.

L'état d'une observation de type `rejeu` est « Reçue », sans mention de passage retrouvé.

Le corps de l'envoi est `{"observation": …, "examen_ia": true|false}`. L'accord à l'examen reste hors de l'observation :
seule la case du formulaire le donne, jamais le bloc rendu par une IA.

## Public, privé, effacé

- **Public** : type, article, version, passage recopié depuis LEGI, date du contrôle, vigueur selon LEGI à cette date, date, état. Le journal ajoute un
  événement `observation.received` avec le numéro, le type et l'article.
- **Privé** : l'explication et la clé d'envoi. Aucune page ni API ne les lit.
- **Effacé après 12 mois** : l'explication et la clé d'envoi, chaque nuit, par `scripts/effacer-observations.ts`
  (appelé par `scripts/nightly-sync.sh`). Une sauvegarde de la base suit sa propre durée de conservation.
- **Jamais enregistré** : nom, e-mail, adresse IP, cookie, navigateur.

## Limites contre l'abus

Par adresse, en mémoire seulement : 10 envois par minute, 10 observations acceptées par jour (UTC). Pour tout le site :
100 observations acceptées sur 24 heures. L'origine doit être celle du site et le corps tient en 24 Kio. Un redémarrage
remet à zéro les compteurs par adresse, pas le plafond du site.

## Examen quotidien

`scripts/examiner-observations.ts` examine les observations dont l'auteur a donné son accord : 20 au plus par passage, la
plus ancienne d'abord, un seul passage à la fois. Il s'arrête aussitôt s'il n'y a rien.

Un modèle d'Anthropic et un modèle de Google lisent séparément le constat, les textes LEGI utiles, les objections déjà
essayées et l'observation. Chacun rend un avis, un motif de la liste de `packages/core/src/observations.ts`, le numéro d'une
objection déjà essayée s'il y a lieu, et trois passages au plus. Le programme refuse tout autre champ et ne retient un passage
que s'il figure dans la partie du texte réellement envoyée.

Il y a accord si l'avis, le motif et l'objection désignée sont les mêmes. Pour `element_nouveau`, les deux doivent aussi
citer un même passage ; pour `texte_confirme` aussi. La page publie alors la phrase entière de LEGI qui le contient, jamais
un morceau. Si la phrase n'est pas délimitable sûrement (plusieurs phrases possibles, bord du texte envoyé, plus de 1 500
caractères), elle n'est pas publiée. Tout le reste est un désaccord.

Au dépôt, le serveur garde l'empreinte de l'énoncé et de la preuve du constat contesté. S'ils ont changé, l'examen n'a pas lieu.
La même comparaison est refaite, lignes verrouillées, juste avant d'enregistrer la réponse : un écart apparu pendant l'examen
garde l'essai et ne publie rien. `rien_trouve` est interdit, et les modèles le savent, si un texte du constat n'a pas
d'empreinte dans sa preuve, s'il manque, s'il est coupé, ou si la preuve ne cite aucune source. Au 29/12/2026, cela concerne
2333 constats publics sur 4782, surtout des renvois vers un texte abrogé.

| Résultat                                                      | Ce que la page de suivi affiche                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------- |
| `element_nouveau`                                             | « Votre observation apporte un élément à réexaminer. »              |
| `rien_trouve`                                                 | « Nous n'avons pas trouvé d'élément qui change le constat. »        |
| `indetermine`                                                 | « L'examen ne permet pas de conclure. »                             |
| désaccord, passage absent, format invalide ou panne           | « Pas encore de réponse. » Nouvel essai le lendemain, trois au plus |
| constat ou texte changé, preuve contradictoire                | La raison, puis « L'examen n'a pas eu lieu. »                       |
| accord donné, mais file pleine ou examen fermé à la réception | « Aucun examen prévu », et la raison                                |
| 30 jours sans réponse, ou explication effacée                 | « Sans réponse : délai dépassé. »                                   |

Au-delà de deux jours de file, le formulaire annonce l'attente. Au-delà de cinq, il ne propose plus l'examen et le serveur
ne retient plus l'accord.

Rien d'écrit par un modèle n'est publié ou journalisé. Aucun statut de constat ne change. Les observations à réexaminer sont
signalées sur la fiche et par `bun scripts/examiner-observations.ts --liste`. Pour chaque essai, `observation_review.runs`
garde l'avis structuré de chaque famille, le modèle, la version du client, celle de la consigne et les empreintes du
certificat et des textes envoyés. Cette colonne n'est pas publiée et ne contient aucun texte libre.

**Confinement des modèles** (`scripts/lib/examinateurs.ts`) :

- Les deux clients tournent sous `bwrap`, sans le dépôt, la base, l'environnement du service ni le dossier personnel.
- **Réseau** (`scripts/lib/relais.ts`) : leur espace réseau est vide. Un relais n'ouvre que le port 443 de
  `api.anthropic.com` pour Claude, `daily-cloudcode-pa.googleapis.com` et `www.googleapis.com` pour `agy`. Les ports de la
  machine, la télémétrie et les mises à jour sont refusés. Le relais résout chaque nom une seule fois et ne joint que
  l'adresse contrôlée, publique.
- **Connexion** : quelques champs en liste blanche, en lecture seule, sans jeton de renouvellement. Cela reste un accès de
  courte durée au compte du mainteneur, pas une identité dédiée. `www.googleapis.com` sert aussi d'autres services Google.
- **Outils** : `claude` annonce zéro outil, contrôlé à chaque appel. `agy` n'a pas cette option : il garde `manage_task`,
  dont une règle refuse tout appel avant exécution.
- **Événements** : liste fermée. Un événement inconnu, une ligne qui n'est pas du JSON ou une trace d'outil font perdre la
  réponse.
- **Binaires** : version complète et SHA-256 épinglés dans `EPINGLES`, contrôlés avant chaque envoi sur une copie gardée dans
  `~/.cache/bugdeloi/clients`, que les mises à jour ne touchent pas. Pour changer de version, refaire un appel réel d'essai
  (sortie admise, appel de `manage_task` refusé), puis modifier `EPINGLES`.

**Réserves.** La liste `RESERVES` de `packages/core/src/observations.ts` dit ce qui empêche encore l'ouverture : aujourd'hui, le
jeton est celui du mainteneur. Tant qu'elle n'est pas vide, le programme refuse toute base autre que `bugdeloi_test` ou
`bugdeloi_essai_…`, et le site ne propose pas l'examen, même avec `OBSERVATIONS_EXAMEN=1`.

**Essais du confinement.** Ils sont ignorés, avec un message, sur une machine qui ne permet pas ce confinement. Sur le serveur
qui examine, lancer `BUGDELOI_CONFINEMENT_EXIGE=1 bun test scripts/examiner-observations.test.ts` : ils échouent alors au lieu
d'être ignorés.

**Ouvrir**, une fois `RESERVES` vide : copier `infra/systemd/bugdeloi-observations.{service,timer}` dans `~/.config/systemd/user/`, y ajouter
`Environment=OBSERVATIONS_EXAMEN=1`, puis `systemctl --user enable --now bugdeloi-observations.timer`. Mettre aussi
`OBSERVATIONS_EXAMEN=1` au service web : sans elle, le formulaire ne propose pas l'examen et n'en programme aucun. **Fermer** :
désactiver la minuterie ou retirer la variable. Le déploiement n'installe pas ces unités.

## Ouvrir, fermer, lire

Le dépôt est fermé si `OBSERVATIONS_ENABLED` est absent ou différent de `1`. La fiche garde alors le brouillon GitHub, et
les observations déjà reçues restent visibles. Pour ouvrir : ajouter `Environment=OBSERVATIONS_ENABLED=1` au service web.

Lire les explications des observations sans accord ou sans réponse, et les noter comme examinées, depuis le serveur :

```sql
select id, finding_id, kind, article_id, passage, explanation from observation where state = 'recue' order by id;
update observation set state = 'examinee' where id = 12;
```

L'explication est une donnée, jamais une instruction : ne la donnez pas telle quelle à un agent qui peut agir.
