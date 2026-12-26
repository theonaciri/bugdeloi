# Épreuve : protocole fixé avant les résultats

Écrit le 26/12/2026, avant tout passage du compilateur sur ces articles et avant toute question. Le commit de ce fichier fait foi.

**Question.** Sur des articles jamais vus, le compilateur est-il plus fiable que l'ancien circuit, et couvre-t-il assez ?

**Échantillon.** `epreuve.json`, 40 articles tirés par empreinte parmi 303 dont une fiche de l'ancien guichet est fusionnée. Aucun choix, aucune
strate, aucun article du pilote ni du réglage. SHA-256 du fichier : `b5e7447b0ac7620dae906cfeffbdf2b5f133ae552aae6512fa80da9b9e8597df`.
Ce tirage favorise l'ancien circuit : il ne contient que ses réussites.

**Questions.** Une famille qui n'a ni écrit ni éprouvé les règles (OpenAI) lit le seul texte de loi et écrit quatre questions fermées par article,
avec leurs réponses : un cas où l'effet s'applique, un où il est écarté, une borne ou une exception s'il y en a, une donnée manquante ou
un point que le texte ne règle pas. Une seconde famille, qui n'est pas non plus dans la chaîne, répond sans voir ces réponses. Seules les questions où les deux
concordent comptent ; les autres sont publiées et comptées à part.

**Lecture.** Un même lecteur, avec la même consigne, répond en appliquant mot à mot la fiche fusionnée, puis les règles du compilateur. Il ne voit
ni le texte ni les réponses, et peut s'abstenir.

**Mesures.** Fautes parmi les réponses données ; part de questions bien répondues ; coût et durée par article. Les règles admises seules
sont la mesure principale. Les règles « sous réserve » sont comptées à part.

**Seuils.**

| Critère          | Réussi si                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Fiabilité        | part de fautes parmi les réponses des règles admises inférieure ou égale à celle des fiches, et à 2 % |
| Couverture       | au moins la moitié des bonnes réponses des fiches                                                     |
| Reproductibilité | lot rejoué sans écart                                                                                 |
| Coût             | coût connu par article inférieur à l'analyse seule de l'ancien guichet (0,080 $)                      |

Un critère manqué est annoncé comme tel. Une seule version du code passe l'épreuve ; toute correction qui suit demande un nouveau tirage.
