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

**Version éprouvée.** Version 20 du compilateur, commit `d2e18048ca23750866a7d567bc2bbfa1b15b562b` (PR #1342), relue par google et openai.
Auteur : Sonnet 5.6 (anthropic). Essayeur : Gemini Neon (google). Questions : Astra (openai). Inscrit le 26/12/2026, avant le passage.

**Ce qui a changé depuis l'écriture du protocole.** Le code seulement : treize relectures adverses ont fait passer les contrôles de la
version 8 à la version 20, sur les articles de réglage. L'échantillon, les mesures et les seuils ci-dessus n'ont pas bougé.

**Contre-clé.** Nemotron 3.5 Lightning (nvidia), par OpenCode, choisi à 12:25 UTC avant toute lecture de résultat : DeepSeek et Muse,
prévus d'abord, n'avaient plus de quota et n'ont rendu aucune réponse.

**Interruption.** Passage commencé le 26/12/2026 à 12:20 UTC et arrêté à 12:22 : quota de Gemini épuisé après 29 lots d'essais sur 40,
aucune règle encore proposée, aucun résultat lu. Reprise prévue le 27/12 vers 03:35 UTC sur la même base, avec le même code.
