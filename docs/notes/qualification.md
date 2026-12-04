# Notes — verdicts, retraits et mises en avant

Pour documenter un verdict ou une correction, le mainteneur peut générer un dossier de travail dans `qualifications/dossiers/`, ignoré par Git. Sans filtre, il prend au plus
25 constats reproduits, tous types confondus. Pour un statut donné, les fiches sans indice textuel de
légitimité passent en premier. `--seed` départage les fiches d’une même priorité dans un ordre
reproductible à jeu de certificats inchangé. Les extraits proviennent du certificat. Pour les renvois,
le passage est repéré par la position du segment dans le texte normalisé.

```sh
bun packages/sweep/src/cli.ts dossier
bun packages/sweep/src/cli.ts dossier --status candidate --type REF_MORTE --limit 25 --seed 20261125
bun packages/sweep/src/cli.ts qualify qualifications/verdicts/AAAA-MM-JJ-handle.yaml --dry-run
bun packages/sweep/src/cli.ts qualify qualifications/verdicts/AAAA-MM-JJ-handle.yaml
bun packages/sweep/src/cli.ts publish F-AAAA-NNNN
```

Le mainteneur crée et commite son fichier en suivant `qualifications/verdicts/EXEMPLE.yaml.sample`.
Chaque entrée comporte un identifiant unique, un verdict, une note motivée et le handle du mainteneur,
identique à celui du nom du fichier. Le CLI lit le blob Git, compare l’index et le fichier local et
enregistre le dernier commit ayant touché le fichier. Le rapprochement entre le commit et le mainteneur
relève de la revue du dépôt. Un lot est appliqué dans une transaction avec ses événements. Le même
lot peut être rejoué sans effet, y compris après mise en avant.

Le registre est public dès la détection. Les compteurs lisent la table `finding` aux statuts
`candidate`, `reproduced`, `qualified` et `published`. Le type `REF_MORTE` donne la catégorie « Renvois
vers des textes abrogés ». Les autres types comptent dans « Anomalies ». Chaque compteur et chaque
étape mène à une liste paginée. Les statuts `withdrawn` et `rejected` ont leurs propres compteurs et
leurs listes au cimetière. Le motif provient du certificat.

La commande facultative `publish` consigne la mise en avant dès `candidate`. La commande `qualify`
permet de consigner un verdict favorable pour un constat reproduit ou déjà mis en avant. Elle permet
aussi d’écarter un constat actif dès sa détection. Une correction qui change le résultat donne lieu
à un nouveau certificat.

Le flux Atom, l’API et MCP acceptent les catégories `anomalies` et `renvois`. L’API et MCP acceptent
aussi `stage`, dont `removed` pour regrouper les retraits et les constats écartés. Le flux Atom conserve
les entrées historiques par lot et rattache aux fiches les détections et retraits antérieurs à leur
enregistrement individuel.

Dépendance `yaml@2.8.3` dans le CLI sweep (ISC, sans dépendance transitive, maintenue). Le parseur
détecte les clés répétées et les documents multiples. Le schéma métier rejette les entrées ambiguës.
Les alias sont désactivés.
