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

1. **Le texte** est celui de LEGI : son empreinte et celle de chaque article visé sont épinglées.
2. **Chaque mot est couvert.** Une phrase n'est reconnue que si une forme de la grammaire la couvre en entier. Une condition
   cachée dans un groupe nominal (« sauf », « en cas de », « ou »…) arrête tout.
3. **Chaque constante** est lue par le serveur, puis réécrite par un code indépendant qui doit redonner les mots du texte.
4. **Chaque renvoi** mène à une seule version applicable, qui contient la subdivision citée et, quand il suit directement la grandeur, le nom de la
   grandeur. La validité du certificat est la période où toutes ces versions coexistent.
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

Une élection est prouvée sur deux ou trois candidats quelconques, donc pour une liste de toute longueur.

## Ce qu'il ne garantit pas

- **Le sens des mots.** « Le montant mentionné à l'article L. 213-1 » reste une désignation : le certificat dit que ce montant
  vaut 120 €, pas à qui il s'applique.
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
bun scripts/noyau.ts etat                            # certificats que LEGI a périmés
NOYAU_MUTATIONS=toutes bun test packages/noyau       # altère chaque règle : une preuve doit échouer
```

La CI (`corpus-check`) lance `verifier`, puis Catala sur les programmes. Changer une ligne du noyau change son empreinte : tous les
certificats doivent alors être régénérés dans la même PR.

## Étendre la grammaire

`certificats/bilan.json` liste les articles presque reconnus (`presque`), avec leur motif : c'est la file de travail.

1. Choisir une construction fréquente et la lire dans plusieurs articles réels.
2. Ajouter une forme dans `grammaire.ts`. Elle couvre toute la phrase et ne laisse aucun groupe libre sans `designation()`.
3. Si le sens est nouveau, ajouter la primitive : son contrat dans un monde complet, puis ses règles sur données partielles.
4. Ajouter à `noyau.test.ts` des phrases voisines qui doivent rester **refusées**.
5. Régénérer. Tous les certificats existants doivent rester identiques, empreinte du noyau mise à part.

Un défaut trouvé après coup devient un test avant d'être corrigé. Une forme qu'on ne sait pas justifier reste dehors : le noyau
s'abstient, et le taux de reconnaissance baisse. Ce taux n'est jamais une raison d'assouplir un contrôle.

## Contre-exemples historiques

| Défaut relevé en revue                                               | Ce qui l'empêche                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| #1204, R221-3 : deux élus au même poste, âge en années révolues      | `unicité.relative`, date de naissance comparée à tous les ex æquo   |
| #1204, R221-3 : élu sans aucun suffrage au troisième tour            | essai Catala « sans suffrage exprimé »                              |
| #1205, R224-5 : visa autorisé par une entente ou un envoi postérieur | primitive `autorisation` : chaque préalable daté précède l'acte     |
| #1205, R224-5 : une seule date pour deux destinataires               | un délai par destinataire                                           |
| R200-3, R224-5 : « non respecté » alors que le délai court encore    | réponse `EnCours`, distincte de `Dépassé`                           |
| Bornes incluses ou exclues par erreur                                | obligations `borne` et altérations refusées                         |
| Renvoi à une version abrogée ou à une subdivision disparue           | `renvoi_non_resolu` (R731-19 et D6322-79 citent un article disparu) |
