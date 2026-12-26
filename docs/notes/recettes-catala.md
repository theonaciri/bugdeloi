# Recettes pour les traductions avec listes

Catala **1.3.2** dispose déjà d'un pliage borné par une liste (`combine`) et d'un tri stable
(`trie`). Les exemples sont des constructions techniques, **pas de règles de droit**. Le guichet
présente les recettes lorsqu'une déclaration contient des listes (y compris dans un type imbriqué).
Aucun import ni changement d'interface n'est nécessaire pour utiliser ces constructions.

Version vérifiée : [Catala 1.3.2, commit 80db71ed](https://github.com/CatalaLang/catala/tree/80db71ed5a8efead51874ef0a2cc29f84f821158).

- [Pliage en français](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/stdlib/decimal_fr.catala_fr#L112-L122) :
  le produit utilise le neutre mathématique 1 ; une liste vide et une donnée inconnue ne sont pas
  juridiquement interchangeables.
- [Syntaxe du tri et des clés successives](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/doc/syntax/syntax_fr.catala_fr#L260-L273) ;
  [interpréteur](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/compiler/shared_ast/interpreter.ml#L195-L208)
  et [runtime OCaml](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/runtimes/ocaml/catala_runtime.ml#L1150-L1161)
  utilisent un tri stable. Le maintien d'un ordre d'entrée lors d'une égalité ne fait pas de cet
  ordre un critère légal : le départage doit être sourcé ou rester à qualifier.
- `Liste.séquence de premier, dernier_exclu` crée une plage **à fin exclue** dans les runtimes
  [OCaml](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/stdlib/ocaml/list_internal.ml#L3-L9)
  et [Python](https://github.com/CatalaLang/catala/blob/80db71ed5a8efead51874ef0a2cc29f84f821158/stdlib/python/list_internal.py#L5-L6).
  Le commentaire d'exemple du module français est incohérent sur ce point. Ne pas utiliser sa borne
  supérieure comme incluse sans l'incrémenter explicitement si le texte l'exige.
- Le scan illustré est un pliage d'un état `(cumul, historique)`. L'accumulation par concaténation
  peut coûter quadratiquement en taille de liste. Pour des entrées volumineuses, une vraie fonction
  réutilisable et bornée devra être évaluée séparément plutôt que contourner le bac à sable.
- La plus forte moyenne et les sélections multilot nécessitent la bonne règle légale d'éligibilité,
  les identités, les tours ou lots, les soldes précédents et le départage. Les quotients calculés par
  division entre entiers sont des décimaux rationnels ; vérifier les dénominateurs positifs et ne
  pas arrondir avant la comparaison. La recette ne livre pas un allocateur universel. Si une
  décision ne peut être honnêtement calculée avec l'interface, déposer une alerte ou proposer son
  amendement. Pour une donnée intermédiaire dérivée fournie en entrée, préciser sa provenance, sa
  méthode, son unité et sa version ; ne jamais déporter le résultat juridique lui-même.

## Vérification rejouable

Le fichier synthétique est généré par les mêmes `controlerTraduction` et `assembler` que le guichet,
à partir des chaînes effectivement affichées aux agents. Il est hors du corpus : aucun article
fictif n'est ajouté et aucune preuve juridique n'est revendiquée. Le test Bun garantit la
concordance des exemples et le filtrage du catalogue. Pour rejouer les assertions dans l'image
Catala verrouillée (voir `infra/catala/image.lock.amd64.json` / `infra/catala/image.lock.json`) :

```sh
rep=$(mktemp -d)
bun scripts/fixtures/recettes-catala.ts > "$rep/exemple.catala_fr"
(cd "$rep"; printf '[project]\ninclude_dirs = ["."]\n' > clerk.toml
 clerk test --backend=interpret --config=clerk.toml --color=never exemple.catala_fr)
```

Utiliser `clerk` fourni par Catala 1.3.2 ou exécuter cette même commande dans son conteneur
verrouillé, sans réseau, avec le répertoire de la fixture monté en lecture seule. Les trois cas
contrôlent les listes vides, les égalités, les départages explicites, le sens de l'intervalle,
les quotients rationnels et les cumuls. Une mise à jour de Catala doit rejouer cette fixture.
