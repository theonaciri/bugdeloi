# Le noyau : de LEGI au certificat

Le noyau transforme un article en programme Catala **sans qu'aucune IA n'écrive de règle**, et n'émet un certificat que si
toutes ses preuves tiennent. Sinon il s'abstient et dit pourquoi. Code : `packages/noyau`. Résultats : `certificats/`.

```
LEGI ─→ grammaire ─→ primitives ─→ obligations (Z3) ─→ Catala engendré ─→ essais Catala ─→ certificat
          │                              │
          └─ mot non compris             └─ contre-exemple, ou réponse « unknown »
                          ↓
              abstention, avec son motif
```

## Ce qu'un certificat garantit

1. **Le texte** est celui de LEGI. La CI compare chaque texte épinglé (empreinte, alinéas, dates, note) à ce que le site lit dans
   LEGI, et non à ce que la PR affirme.
2. **Chaque mot est couvert.** Une phrase n'est reconnue que si une forme de la grammaire la couvre en entier. Dans un groupe
   nominal, chaque mot doit figurer dans `lexique.json`, et seul « de » relie les noms : « en », « à » ou « pour » ne passent que
   dans une locution relue. Deux contraintes sur la même grandeur, ou
   dont les renvois mènent au même passage de LEGI, entraînent une abstention.
3. **Chaque constante** est lue par le serveur, puis réécrite par un code indépendant qui doit redonner les mots du texte. Le
   nombre imprimé dans le Catala est relu lui aussi.
4. **Chaque renvoi** mène à une seule version applicable ; la CI demande à LEGI s'il en existe une autre sous le même numéro. La subdivision citée y existe, n'est pas abrogée, et emploie l'un des
   mots attendus (sauf pour les faits punis, où le noyau vérifie seulement que le passage existe). La validité du certificat est la période où toutes ces versions coexistent.
5. **Les règles** donnent une réponse exactement quand tous les mondes compatibles avec les données connues la donnent :

| Obligation      | Ce que Z3 établit                                                         |
| --------------- | ------------------------------------------------------------------------- |
| `couverture`    | toute donnée admise reçoit une réponse                                    |
| `exclusivité`   | jamais deux réponses                                                      |
| `monde`         | les preuves ne portent pas sur du vide                                    |
| `solidité`      | une réponse ferme reste vraie quelles que soient les données inconnues    |
| `abstention`    | « donnée manquante » n'est dite que si une donnée peut changer la réponse |
| `qualification` | « à qualifier » n'est dit que si seules les lectures du texte divergent   |
| `atteinte`      | chaque réponse se produit                                                 |
| `borne`         | la valeur exacte, la veille et le lendemain donnent la réponse attendue   |

6. **Le programme publié** est celui que le noyau régénère, octet pour octet. Catala exécute les bornes et les cas inconnus.

Un article qui ne fait que fixer des valeurs n'a pas de règle à prouver. Son certificat porte alors `"portee": "transcription"` : le
point 5 ne s'applique pas. Avec au moins une règle, il porte `"règles"`.

La règle de départage d'une élection est prouvée sur deux ou trois candidats quelconques, donc pour une liste de toute longueur. Son
programme Catala est un gabarit : des essais le contrôlent, aucune preuve ne le relie à la règle.

Une peine (« Le fait de … est puni de … ») est une transcription. Les faits restent mot pour mot, conditions comprises, et leurs
renvois sont résolus. Chaque mot des faits figure dans `lexique-faits.json`, et chaque verbe conjugué suit de près son propre « qui » ou
« que » : sinon la phrase pose peut-être une seconde règle. Un groupe singulier que rien ne gouverne (« … et le professionnel est puni ») entraîne
un refus, quel que soit le verbe. Seuls l'emprisonnement, l'amende ou la classe de contravention sont lus, et la phrase doit finir avec eux.

## Ce qu'il ne garantit pas

- **Le sens des mots.** « Le montant mentionné à l'article L. 213-1 » reste une désignation : le certificat dit que ce montant
  vaut 120 €, pas à qui il s'applique.
- **Les faits punis.** Le certificat ne dit ni s'ils sont réunis, ni ce qu'un autre texte ajoute (récidive, personnes morales).
- **La justesse d'une forme.** Le lien entre une phrase et sa primitive tient à une forme écrite une fois, relue une fois et
  testée. C'est la partie la plus sensible du noyau, et la seule où une erreur de lecture du droit peut entrer.
- **Ce que l'article ne dit pas** : jurisprudence, usages, prorogation d'un délai au jour ouvrable. Le champ `perimetre` du
  certificat l'écrit.
- Un certificat ne change pas les niveaux N0 à N4 et n'atteste rien sur les anciennes fiches ou traductions.

**À quoi il faut faire confiance** : `grammaire.ts`, `semantique.ts` (le contrat de chaque primitive), `catala.ts`, Z3 et
Catala. Les règles, elles, sont prouvées contre le contrat.

## Commandes

```bash
bun scripts/noyau.ts examiner LEGIARTI000006748695   # certificat, ou motif d'abstention
bun scripts/noyau.ts generer                         # tous les articles en vigueur (6 s, base LEGI requise)
bun scripts/noyau.ts verifier                        # recalcule tout, sans base ni réseau (1 s)
bun scripts/noyau.ts confronter                      # compare les textes épinglés à LEGI, par le site (1 min)
bun scripts/noyau.ts etat                            # certificats que LEGI a périmés
NOYAU_MUTATIONS=toutes bun test packages/noyau       # altère chaque règle : une preuve doit échouer
```

La CI (`corpus-check`) lance `verifier`, `confronter` sur les certificats modifiés, puis Catala sur les programmes. Changer une ligne du noyau change son empreinte : tous les
certificats doivent alors être régénérés dans la même PR.

## Comparer aux anciennes traductions

`bun scripts/noyau-comparer.ts` écrit `replications/noyau/comparaison.json` (`--verifier` : à jour ou non). Il compare les
constantes et la version du texte, jamais les règles : **des valeurs identiques ne disent rien de leur équivalence**. La
comparaison porte sur un **ensemble** de constantes : deux valeurs interverties ou répétées ne sont pas vues. Et
« non comparable » n'est pas un accord. Toutes les constantes du certificat sont lues, peines, exceptions aux délais et tours
d'élection compris ; une primitive ou un champ inconnu, à tout niveau, donne « non comparable ». Catala n'a pas de littéral de classe : une
classe de contravention sans nombre dans l'ancienne n'est jamais dite absente. L'ancien n'est ni modifié ni supprimé. La CI n'exige pas que ce fichier soit à jour :
le suivi automatique ne change que `certificats/`, et sa PR échouerait.

## Suivi automatique de LEGI

La minuterie `bugdeloi-noyau` lance `scripts/noyau-auto.ts` toutes les vingt minutes. Il régénère les certificats avec le noyau de
`main`. Si l'un d'eux change, il ouvre une PR limitée à `certificats/`, puis la fusionne quand `corpus-check` l'a recalculée.

- Il signe son commit par le statut `bugdeloi/noyau-auto`. La garde n'exempte de relecture que ce commit, et lui ne fusionne que lui. Une remarque, un échec, un autre auteur ou une PR mise en brouillon l'arrêtent, et le service échoue
  visiblement (`systemctl --user status bugdeloi-noyau`).
- Un certificat qui ne vaut plus est retiré ; Git garde son historique. Entre-temps, le site l'annonce périmé.
- Si plus d'un certificat sur cinq disparaît d'un coup, rien n'est publié : la base LEGI est à vérifier.

Installation, une fois par serveur (le déploiement ne pose pas cette minuterie). Il faut la base LEGI, `unzip`, et `gh` connecté au
compte d'un mainteneur :

```bash
cp ~/.local/share/bugdeloi/current/infra/systemd/bugdeloi-noyau.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now bugdeloi-noyau.timer
systemctl --user list-timers bugdeloi-noyau.timer
```

## Étendre la grammaire

`certificats/bilan.json` liste les articles presque reconnus (`presque`), avec leur motif : c'est la file de travail.

1. Choisir une construction fréquente et la lire dans plusieurs articles réels.
2. Ajouter une forme dans `grammaire.ts`. Elle couvre toute la phrase et ne laisse aucun groupe libre sans `designation()`.
   Un mot n'entre dans `lexique.json` que s'il nomme ou qualifie : jamais un adverbe, un nombre ou une condition.
3. Si le sens est nouveau, ajouter la primitive : son contrat dans un monde complet, puis ses règles sur données partielles.
4. Ajouter à `noyau.test.ts` des phrases voisines qui doivent rester **refusées**.
5. Régénérer. Tous les certificats existants doivent rester identiques, empreinte du noyau mise à part.

Un défaut trouvé après coup devient un test avant d'être corrigé. S'il touche un certificat déjà publié sur `main`, il est aussi
noté, dès sa découverte, dans [`noyau-defauts.json`](noyau-defauts.json), que `/certificats` affiche. Champs : `id`, `date`,
`legiarti`, `programme_sha256` (`empreintes.programme` du certificat fautif), `constat`, `temoin` (`entree`, `resultat` faux) et
`etat` (`ouvert` ou `corrigé`). `correctif` (numéro de PR) et `test` sont obligatoires une fois le défaut corrigé. Les défauts trouvés en relecture avant fusion n'y vont pas. Une forme qu'on ne sait pas justifier reste dehors : le noyau
s'abstient, et le taux de reconnaissance baisse. Ce taux n'est jamais une raison d'assouplir un contrôle.

## Contre-exemples historiques

| Défaut relevé en revue                                                         | Ce qui l'empêche                                                           |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| #1204, R221-3 : deux élus au même poste, âge en années révolues                | `unicité.relative`, date de naissance comparée à tous les ex æquo          |
| #1204, R221-3 : élu sans aucun suffrage au troisième tour                      | essai Catala « sans suffrage exprimé »                                     |
| #1205, R224-5 : visa autorisé par une entente ou un envoi postérieur           | primitive `autorisation` : chaque préalable daté précède l'acte            |
| #1205, R224-5 : une seule date pour deux destinataires                         | un délai par destinataire                                                  |
| R200-3, R224-5 : « non respecté » alors que le délai court encore              | réponse `EnCours`, distincte de `Dépassé`                                  |
| Bornes incluses ou exclues par erreur                                          | obligations `borne` et altérations refusées                                |
| Renvoi à une version abrogée ou à une subdivision disparue                     | `renvoi_non_resolu` (R731-19 et D6322-79 citent un article disparu)        |
| D2135-34 (revue de #1214) : le « II » visé est abrogé                          | `localiser` lit la subdivision dans la version visée                       |
| L224-70 (revue de #1214) : alinéa général après le « 4° » final                | `localiser` refuse un dernier numéro suivi d'un alinéa sans titre          |
| R3243-1 (revue de #1664) : le « b) » qui suit un « 2° » du « a) »              | `localiser` exige des sous-titres qui se suivent, sans liste ouverte avant |
| D331-41 (revue de #1666) : alinéa commun aux 1° et 2° placé avant le 3°        | `localiser` refuse tout numéro suivi d'un alinéa sans titre                |
| L311-3 CSS (revue de #1214) : deux versions en vigueur à la date d'examen      | `confronter` compare les versions de l'article à cette date                |
| Revue de #1214 : « uniquement sur demande », « tous les deux jours »           | lexique fermé                                                              |
| Revue de #1214 : acte le jour même du départ                                   | réponse `OrdreDuJourÀÉtablir`                                              |
| Revue de #1222 : « entraîne le retrait de l'agrément et son auteur… »          | vocabulaire fermé des faits, verbes conjugués comptés                      |
| Revue de #1222 : « L. 1 undecies », « et suivants », « au I bis des articles » | vocabulaire fermé des faits                                                |
| Revue de #1214 : texte et empreinte falsifiés ensemble                         | `confronter`                                                               |
