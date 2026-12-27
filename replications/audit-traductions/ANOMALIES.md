# Anomalies ouvertes : ce qui est établi, ce qui manque

Lecture des issues #1649, #1648, #1645, #1644, #1561 et #1470 au 27/12/2026, face aux XML LEGI (stock du 08/11/2026,
incréments jusqu'au 26/12/2026). Les textes, dates et notes utilisés sont dans `pieces-anomalies.json`.

Ce document n'est pas une qualification et ne propose aucun verdict : cette décision revient à une personne identifiée,
sur les deux textes officiels. Trois niveaux sont séparés :

- **Établi** : lu dans les XML LEGI pour cet audit.
- **Cité par l'issue, non relu ici** : lois, ordonnances, décrets et arrêts absents des codes LEGI lus.
- **Manque** : ce que ni l'issue ni cet audit n'apporte.

| Issue | Écart constaté dans LEGI                  | Ce qui trancherait                                                                 |
| ----- | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| #1649 | L321-13 affiché en vigueur sans fin       | loi 2006-1770, art. 50 II, face à l'ordonnance 2007-329, art. 13                   |
| #1648 | le renvoi mène à un autre type de contrat | un rectificatif ou une correction officielle ; à défaut, l'écart reste un candidat |
| #1645 | R422-21 cite un article abrogé            | décret 2008-244, art. 5, pour D773-1-5 ; rien de connu pour L773-7 et L773-12      |
| #1644 | deux dates pour la même recodification    | ordonnance 2007-329, art. 14, modifié par la loi 2008-67                           |
| #1561 | mots à remplacer absents de l'alinéa cité | la version de L132-6 applicable en Polynésie                                       |
| #1470 | un organisme dissous garde une mission    | loi 2014-173, art. 14 I, et le texte qui désigne le successeur                     |

## #1649 — L321-13 du code du travail ancien (contribution Delalande)

- **Établi.** LEGIARTI000018124442 est en vigueur depuis le 15/02/2008, sans date de fin. La version précédente
  (LEGIARTI000006648072) va du 31/12/2006 au 15/02/2008. L353-2 finit le 01/05/2008 dans LEGI, alors que l'issue le dit
  abrogé au 01/01/2008.
- **Cité par l'issue, non relu ici.** Loi 2006-1770, article 50 II : L321-13 et L353-2 abrogés à compter du 1er janvier 2008.
  Ordonnance 2007-329, article 13 : maintien de L321-13. Loi 2008-126, article 14 : elle modifie encore l'article en
  février 2008. Arrêt de la Cour de cassation 14-25.108.
- **Manque.** Une lecture qui concilie l'abrogation de 2006 avec le maintien de 2007 et la modification de 2008.
- **Ce qui trancherait.** Ces trois textes lus au JORF, puis l'arrêt, sur un point : la contribution naît-elle pour une rupture
  postérieure au 1er janvier 2008 ?
- **À corriger au dépôt.** La fiche `corpus/analyses/LEGIARTI000018124442.md` décide si la contribution est due sans parler de
  la loi 2006-1770. L'article n'a pas de traduction.

## #1648 — D423-14, D423-17 et D432-5 du code de l'action sociale et des familles

- **Établi.** Les trois articles sont en vigueur depuis le 01/05/2008. D432-5 porte sur le contrat d'engagement éducatif.
  L'ancien D773-7 du code du travail (LEGIARTI000018518628, 31/05/2006 au 01/05/2008) contenait les mentions communes du
  contrat, celles sur les enfants accueillis et celles sur les places d'accueil. D423-5 en reprend 87 mots sur 89 (mots de
  quatre lettres ou plus), D432-5 en a 27 sur 60.
- **Manque.** Le décret 2008-244 tel que publié au JORF et ses rectificatifs. La proximité des mots rend D423-5 plausible ;
  elle ne montre pas l'intention de l'auteur.
- **Ce qui trancherait.** Un rectificatif, une correction du renvoi ou une table de concordance officielle. Sans cela, le
  renvoi à D432-5 reste le texte en vigueur.

## #1645 — Renvois de R422-21 vers d'anciens articles sur les assistants maternels

- **Établi.** R422-21 du CASF cite D773-1-5 du code du travail, abrogé le 31/05/2006. D423-4 du CASF a le même texte, à
  l'article cité près, mais depuis le 01/05/2008 seulement. L773-7 a changé d'objet : retrait de l'enfant dans la version de
  1977, mentions du contrat dans celle de 2007, puis fin le 01/05/2008.
- **Cité par l'issue, non relu ici.** L'arrêt 24PA00871 de la cour administrative d'appel de Paris, qui identifie D773-1-5
  comme recodifié à D423-4 par l'article 5 du décret 2008-244.
- **Manque.** Le régime entre le 31/05/2006 et le 01/05/2008. La version de L773-7 et de L773-12 que visait R422-21.
- **Ce qui trancherait.** Pour D773-1-5, l'article 5 du décret : s'il coordonne le renvoi, l'écart est résolu depuis 2008. Pour
  L773-7 et L773-12, un texte de coordination ou une décision. Sans eux, choisir une version serait une supposition.
- **Usage immédiat.** Bon cas négatif pour le détecteur de renvois morts.

## #1644 — L143-11-9 du code du travail ancien

- **Établi.** La note de LEGIARTI000018124419 annonce l'abrogation de l'ancien code « à compter du 1er mars 2008 », sans
  report. Celles de L321-13, L353-2 et L773-7 mentionnent le report au 1er mai 2008. L148-1 (LEGIARTI000006646547) finit le
  01/05/2008 dans LEGI.
- **Cité par l'issue, non relu ici.** Ordonnance 2007-329, article 14, modifié par la loi 2008-67 : entrée en vigueur au
  1er mai 2008. Article 13, 2° : L143-11-9 reste en vigueur pour les marins, dans sa rédaction de mars 2007. L'état « en
  vigueur » de l'article peut donc s'expliquer ; c'est la date de la note qui est en cause.
- **Manque.** La rédaction maintenue pour les marins : celle de 2007 ou celle du 15/02/2008.
- **Ce qui trancherait.** Les articles 13 et 14 de l'ordonnance, dans leur version au 1er mai 2008. L'écart porterait alors sur une donnée
  LEGI, pas sur une contradiction entre deux règles.
- **Effet déjà présent au dépôt.** La fiche de L143-11-9 prend le 01/03/2008 comme borne. La traduction intégrée de L154-3
  aussi, avec un résultat contraire à LEGI pour L148-1 pendant deux mois (défaut C7 du `README.md`). Un commentaire de
  l'issue compte 16 articles portant cette note : leurs traductions sont à relire sur ce point.

## #1561 — L560-2 du code de l'action sociale et des familles (Polynésie)

- **Établi.** Depuis le 02/03/2004, L560-1 étend L132-6 à la Polynésie française et L560-2 y remplace « la commission » par
  « l'organisme », au deuxième alinéa. Dans la version de L132-6 du 23/12/2000 au 03/01/2004, ces mots sont au deuxième
  alinéa. Dans celle en vigueur au 02/03/2004, ils sont au quatrième. Depuis 2007, ils ne figurent plus dans l'article.
- **Manque.** La version de L132-6 applicable en Polynésie. Les dates nationales de LEGI ne la donnent pas : une modification
  peut ne pas y avoir été étendue.
- **Ce qui trancherait.** Le texte d'extension et les mentions d'application outre-mer des lois qui ont modifié L132-6. Si la
  rédaction antérieure à 2004 y est restée applicable, la substitution fonctionne et il n'y a pas d'écart.
- **État au dépôt.** Le détecteur est intégré (#1583), sans type de constat public.

## #1470 — Agence nationale pour la cohésion sociale et l'égalité des chances

- **Établi.** D5134-149 et D5134-157 du code du travail sont en vigueur et nomment encore l'agence : elle assiste à la
  signature de la convention et verse l'aide. D121-27, D121-30, D121-32 et D121-33 du CASF la nomment aussi, pour le service
  civil volontaire.
- **Cité par l'issue, non relu ici.** Loi 2014-173, article 14 I : dissolution au 01/01/2016 et transfert des droits et
  obligations à l'État. Décret 2015-129 pour la transition.
- **Manque.** Le texte qui dit quel service agit à la place de l'agence dans ces deux articles. Pour les quatre articles du CASF,
  le régime transitoire du service civil volontaire (loi 2010-241, article 21).
- **Ce qui trancherait.** L'article 14 I. S'il transfère aussi les missions, le renvoi se résout et l'écart se limite à un nom
  non mis à jour. Pour le CASF, la date du dernier contrat : après elle, l'écart n'a plus d'effet.
- **État au dépôt.** Le détecteur est intégré (#1522), sans type de constat public. L'issue ne citait que cinq articles ;
  D5134-149 a été ajouté dans un commentaire.

## Ordre conseillé

1. #1644 et #1649 ensemble : la même ordonnance sert aux deux, et des traductions intégrées en dépendent.
2. #1470 (D5134-149, D5134-157) : un seul article de loi à lire.
3. #1645, #1561 et #1648 : la pièce décisive peut ne pas exister.
