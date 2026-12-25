# Banc du corpus : cas historiques et évaluation à contexte borné

Il complète [C0.4](../c0.4/README.md) et les oracles Catala : ici on évalue la lecture
de cas précis, pas le rappel d'annotations Inria ni l'exécution complète d'une traduction.
Le banc n'appelle ni réseau ni LLM : aucun nouvel oracle et aucune conclusion automatique sur le droit.

## Consulter, sans charger le corpus

    python3 replications/audit-corpus/bench.py find --legi LEGIARTI000031688888
    python3 replications/audit-corpus/bench.py find --pr 872 --limit 3

Le résultat indique les références historiques et les éventuels identifiants de cas. L'index est
exhaustif **pour l'export détaillé v12** : 1 942 enregistrements, 370 PR, même ordre, y compris pistes,
doublons, lignes sans identifiant LEGI et périmètres de revue. Un enregistrement n'est ni un défaut
unique ni la preuve qu'un défaut reste sur main. Le champ record est le numéro d'enregistrement CSV
hors en-tête (pas le numéro de ligne physique, car le CSV contient des retours à la ligne).
Retrouver le texte de preuve dans le CSV d'origine à cet emplacement, ou dans la PR indiquée.
L'index ne contient aucun texte libre du CSV ; les identifiants de constat sont validés (lettres, chiffres, `_` et `-`).

Pour contrôler l'origine de l'index, comparer la sortie d'« index CHEMIN_DU_CSV_V12 » au TSV
commité. L'empreinte de l'export d'entrée est dans l'en-tête. Ne pas rediriger vers l'index
avant d'avoir validé le nouvel export.

## Faire passer le banc à un modèle

Depuis la racine, exemple minimal :

    python3 replications/audit-corpus/bench.py packet C001 C002 > /tmp/bdl-questions.json
    # Transmettre uniquement ce JSON au candidat, dans une session neuve et sans outils.
    # Enregistrer son objet JSON dans /tmp/bdl-reponses.json.
    python3 replications/audit-corpus/bench.py score /tmp/bdl-reponses.json C001 C002
    python3 replications/audit-corpus/bench.py explain C001  # après notation seulement

- Envoyer **un à trois cas et 6 000 octets UTF-8 par défaut**. Le budget tient compte du
  texte et de la consigne, pas d'une estimation de tokens ; il refuse plutôt que tronquer.
  Aucun attendu, motif, lien de PR, SHA de revue ou famille d'erreur dans le paquet.
- Comparer à paramètres fixes : mêmes paquets, même prompt, mêmes limites et politique d'outils ;
  noter le modèle exact, la date, les tokens et le temps de revue. Relancer chaque paquet dans
  une session neuve ; agréger les nombres de réussites/questions et de cas entièrement justes,
  séparément pour les invariants et les qualifications. Une omission compte comme échec.
- Suite v1 : C001 à C017. Elle couvre des contrôles positifs et négatifs autour de la
  chronologie, des unités, des seuils, de la portée, de l'agrégation, des exceptions, des données
  inconnues et des ambiguïtés. Dans les cas de qualification, la notation vérifie des conséquences
  **conditionnelles** ou l'abstention, pas une interprétation juridique tranchée.
- Banc public de régression : cacher le corrigé lors d'une session ne garantit pas l'absence de
  contamination à l'entraînement. Pour choisir un modèle, réserver aussi de nouveaux cas inédits,
  avec attendus revus indépendamment et conservés hors du contexte du candidat ; chronométrer une
  revue de vraies fiches. Ne pas déduire un taux d'erreur du corpus de cet échantillon ciblé.
- Une réponse correcte ne rend pas une fiche entière fiable. Pour un résultat public, rejouer
  un cas indépendamment, dater la source et distinguer erreur du modèle, ambiguïté et effet du droit.

## Ajouter un cas

Dans cases.json, conserver un extrait LEGI fidèle et son empreinte UTF-8 SHA-256, l'identifiant,
la date de version et la référence historique. Le commit d'origine est épinglé au catalogue ; ne pas
changer silencieusement le texte d'un cas existant. Choisir une petite variation qui change (ou ne
doit pas changer) l'issue et expliquer chaque attendu sans reprendre le verdict de l'auteur.
Garder les montants synthétiques explicites, et exclure des invariants toute conclusion litigieuse.
Le passage en oracle Catala reste soumis aux règles N3 ; un cas de cet audit n'est pas un oracle.

Vérifier l’extrait et sa date contre le premier bloc de citation LEGI de la fiche du snapshot historique :

    # Si ce commit n'est pas encore présent dans un clone superficiel :
    git fetch --no-tags --depth=1 origin 0b1de8507e9b8fb3e2b0bf1bd6d7a9044d92bb82
    python3 replications/audit-corpus/bench.py verify-sources
    python3 -m unittest discover -s replications/audit-corpus

La CI récupère elle aussi ce commit épinglé avant le contrôle. Cette vérification compare une copie archivée
dans le dépôt, pas LEGI en ligne ; le jugement juridique et le contrôle de l'extrait à la source officielle
restent indépendants.
