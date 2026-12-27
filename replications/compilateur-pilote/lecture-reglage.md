# Règles admises sur les 14 articles de réglage, à lire face au texte

Fiche engendrée par `fiche-lecture.ts` depuis `reglage-astra.json`. Elle ne contient aucun avis.
« Admise » est un état du compilateur, pas un niveau de preuve. L'auteur et l'essayeur sont des modèles.

## Version 22

### R131-44 (LEGIARTI000006679151)

> Tout banquier doit interroger la Banque de France avant de procéder à la première délivrance de formules de chèques à un nouveau titulaire de compte. Les réponses doivent être conservées pendant deux ans.

**v22-1. `interrogation_banque_de_france`** (obligation)

- effet : « doit interroger la Banque de France »
- personne : « Tout banquier »
- objet : « la Banque de France »
- verbe : « doit interroger »
- moment : « avant de procéder »
- si : `{"et":[{"vrai":"première délivrance de formules de chèques"},{"vrai":"nouveau titulaire de compte"}]}`

**v22-2. `conservation_des_reponses`** (obligation)

- effet : « Les réponses doivent être conservées »
- personne : aucune
- objet : « Les réponses »
- verbe : « doivent être conservées »
- moment : « pendant deux ans »
- si : `null`

**v22-3. `duree_conservation_des_reponses`** (valeur)

- effet : « Les réponses doivent être conservées pendant deux ans »
- personne : aucune
- si : `null`
- calcul : `{"mesure":{"s":"A2","t":"deux ans"}}`, borne exacte

### D634-2-4 (LEGIARTI000006737968)

> Le versement complémentaire mentionné à l'article L. 634-2-1 doit être effectué dans un délai de trois mois à compter de la notification du décompte de rachat à l'assuré par la caisse. Si le versement de rachat intervient après une première liquidation de la pension, la révision des droits prend effet à compter du premier jour du mois civil suivant ledit versement de la cotisation. Lorsque la totalité des cotisations dues au titre du rachat n'a pas été versée, celui-ci est annulé et les versements effectués sont remboursés à l'assuré.

**v22-4. `versement_complementaire`** (obligation)

- effet : « Le versement complémentaire mentionné à l'article L. 634-2-1 doit être effectué »
- personne : aucune
- objet : « Le versement complémentaire mentionné à l'article L. 634-2-1 »
- verbe : « doit être effectué »
- moment : « dans un délai de trois mois à compter de la notification du décompte de rachat à l'assuré par la caisse »
- si : `null`

**v22-5. `remboursement_versements`** (obligation)

- effet : « les versements effectués sont remboursés »
- personne : aucune
- objet : « les versements effectués »
- verbe : « sont remboursés »
- beneficiaire : « à l'assuré »
- si : `{"vrai":"la totalité des cotisations dues au titre du rachat n'a pas été versée"}`

### R246-1 (LEGIARTI000006748897)

> Les articles R. 243-59 et R. 244-3 s'appliquent au recouvrement des cotisations assises sur les avantages de retraite, le débiteur de ces avantages étant assimilé à l'employeur. Pour l'application de ces articles, ainsi que des articles L. 243-4 à L. 243-6, de la section 4 du chapitre 3 du titre IV du livre II et du chapitre 4 du titre IV du livre II le débiteur des avantages de retraite est assimilé à un employeur, l'avantage de retraite à un salaire et le bénéficiaire de ces avantages à un salarié.

**v22-6. `assimilation_debiteur_recouvrement`** (statut)

- effet : « le débiteur de ces avantages étant assimilé à l'employeur »
- personne : aucune
- objet : « le débiteur de ces avantages »
- verbe : « étant assimilé »
- beneficiaire : « à l'employeur »
- si : `{"vrai":"assises sur les avantages de retraite"}`

### R766-28 (LEGIARTI000006752835)

> Le président proclame en public les résultats du scrutin, dès l'établissement du procès-verbal.

**v22-7. `proclamation_resultats`** (obligation)

- effet : « proclame en public les résultats du scrutin, dès l'établissement du procès-verbal »
- personne : « Le président »
- objet : « les résultats du scrutin »
- verbe : « proclame »
- moment : « dès l'établissement du procès-verbal »
- maniere : « en public »
- si : `null`

### R821-3 (LEGIARTI000006754149)

> Le modèle de la demande et la liste des pièces justificatives sont fixés par arrêté du ministre chargé des personnes handicapées.

**v22-8. `fixation_modele_et_liste`** (obligation)

- effet : « Le modèle de la demande et la liste des pièces justificatives sont fixés par arrêté du ministre chargé des personnes handicapées »
- personne : aucune
- objet : « Le modèle de la demande et la liste des pièces justificatives »
- verbe : « sont fixés »
- acteur : « ministre chargé des personnes handicapées »
- maniere : « par arrêté »
- si : `null`

### L132-12 (LEGIARTI000006796600)

> Sauf disposition contraire, les modalités d'application du présent chapitre sont déterminées par décret en Conseil d'Etat, et notamment celles prévues aux articles L. 132-1, L. 132-5, L. 132-8 et L. 132-9.

**v22-9. `modalites_par_decret`** (obligation)

- effet : « les modalités d'application du présent chapitre sont déterminées par décret en Conseil d'Etat »
- personne : aucune
- objet : « les modalités d'application du présent chapitre »
- verbe : « sont déterminées »
- maniere : « par décret en Conseil d'Etat »
- si : `null`
- sauf : `{"vrai":"disposition contraire"}`

### L512-5 (LEGIARTI000020763592)

> Les statuts de chaque banque populaire déterminent le siège, la circonscription territoriale et la durée de la société. Ils fixent la composition du capital, la proportion dans laquelle chacun des membres contribue à sa constitution, le mode d'administration de la société, le nombre de voix dont dispose chaque sociétaire dans les assemblées générales, eu égard au nombre de parts dont il est titulaire, et le nombre maximum de voix qu'il peut avoir quel que soit ce nombre de parts. Les statuts de chaque banque populaire indiquent si la société étend à d'autres personnes que ses sociétaires le bénéfice de ses opérations. Ils stipulent que les ouvertures de crédit sont accordées dans les limites déterminées pour la banque par l'organe central des caisses d'épargne et des banques populaires . Ils fixent les conditions nécessaires à la modification des statuts et à la dissolution de la société. Ils sont modifiés après agrément de l'organe central des caisses d'épargne et des banques populaires.

**v22-10. `determination_siege_circonscription_duree`** (obligation)

- effet : « déterminent le siège, la circonscription territoriale et la durée de la société »
- personne : « Les statuts de chaque banque populaire »
- objet : « le siège, la circonscription territoriale et la durée de la société »
- verbe : « déterminent »
- si : `null`

**v22-11. `fixation_capital_administration_voix`** (obligation)

- effet : « fixent la composition du capital, la proportion dans laquelle chacun des membres contribue à sa constitution, le mode d'administration de la société, le nombre de voix dont dispose chaque sociétaire dans les assemblées générales, eu égard au nombre de parts dont il est titulaire, et le nombre maximum de voix qu'il peut avoir quel que soit ce nombre de parts »
- personne : « Les statuts de chaque banque populaire »
- objet : « la composition du capital, la proportion dans laquelle chacun des membres contribue à sa constitution, le mode d'administration de la société, le nombre de voix dont dispose chaque sociétaire dans les assemblées générales, eu égard au nombre de parts dont il est titulaire, et le nombre maximum de voix qu'il peut avoir quel que soit ce nombre de parts »
- verbe : « fixent »
- si : `null`

## Version 21

### R131-44 (LEGIARTI000006679151)

> Tout banquier doit interroger la Banque de France avant de procéder à la première délivrance de formules de chèques à un nouveau titulaire de compte. Les réponses doivent être conservées pendant deux ans.

**v21-1. `interrogation_banque_de_france`** (obligation)

- effet : « doit interroger la Banque de France avant de procéder »
- personne : « Tout banquier »
- si : `{"vrai":"première délivrance de formules de chèques à un nouveau titulaire de compte"}`

**v21-2. `duree_conservation_reponses`** (valeur)

- effet : « Les réponses doivent être conservées pendant deux ans »
- personne : aucune
- si : `null`
- calcul : `{"mesure":{"s":"A2","t":"deux ans"}}`, borne exacte

### R766-28 (LEGIARTI000006752835)

> Le président proclame en public les résultats du scrutin, dès l'établissement du procès-verbal.

**v21-3. `proclamation_resultats`** (obligation)

- effet : « proclame en public les résultats du scrutin »
- personne : « Le président »
- si : `{"vrai":"dès l'établissement du procès-verbal"}`

### R821-3 (LEGIARTI000006754149)

> Le modèle de la demande et la liste des pièces justificatives sont fixés par arrêté du ministre chargé des personnes handicapées.

**v21-4. `fixation_modele_et_pieces`** (obligation)

- effet : « Le modèle de la demande et la liste des pièces justificatives sont fixés par arrêté »
- personne : « ministre chargé des personnes handicapées »
- si : `null`

### L322-2 (LEGIARTI000006797617)

> La déclaration prévue à l'article L. 322-1 doit mentionner notamment les caractéristiques juridiques de l'établissement, les noms de ses propriétaires ou administrateurs, le nom de son directeur et, le cas échéant, de son économe et enfin l'activité envisagée.

**v21-5. `mention_econome`** (obligation)

- effet : « de son économe »
- personne : aucune
- si : `{"vrai":"le cas échéant, de son économe"}`

**v21-6. `mention_activite`** (obligation)

- effet : « enfin l'activité envisagée »
- personne : aucune
- si : `null`

### L512-5 (LEGIARTI000020763592)

> Les statuts de chaque banque populaire déterminent le siège, la circonscription territoriale et la durée de la société. Ils fixent la composition du capital, la proportion dans laquelle chacun des membres contribue à sa constitution, le mode d'administration de la société, le nombre de voix dont dispose chaque sociétaire dans les assemblées générales, eu égard au nombre de parts dont il est titulaire, et le nombre maximum de voix qu'il peut avoir quel que soit ce nombre de parts. Les statuts de chaque banque populaire indiquent si la société étend à d'autres personnes que ses sociétaires le bénéfice de ses opérations. Ils stipulent que les ouvertures de crédit sont accordées dans les limites déterminées pour la banque par l'organe central des caisses d'épargne et des banques populaires . Ils fixent les conditions nécessaires à la modification des statuts et à la dissolution de la société. Ils sont modifiés après agrément de l'organe central des caisses d'épargne et des banques populaires.

**v21-7. `statuts_siege_circonscription_duree`** (obligation)

- effet : « Les statuts de chaque banque populaire déterminent le siège, la circonscription territoriale et la durée de la société »
- personne : aucune
- si : `null`

**v21-8. `statuts_capital_administration_voix`** (obligation)

- effet : « Ils fixent la composition du capital, la proportion dans laquelle chacun des membres contribue à sa constitution, le mode d'administration de la société, le nombre de voix dont dispose chaque sociétaire dans les assemblées générales, eu égard au nombre de parts dont il est titulaire, et le nombre maximum de voix qu'il peut avoir quel que soit ce nombre de parts »
- personne : aucune
- si : `null`

**v21-9. `statuts_limites_ouvertures_credit`** (obligation)

- effet : « Ils stipulent que les ouvertures de crédit sont accordées dans les limites déterminées pour la banque par l'organe central des caisses d'épargne et des banques populaires »
- personne : aucune
- si : `null`

**v21-10. `statuts_conditions_modification_dissolution`** (obligation)

- effet : « Ils fixent les conditions nécessaires à la modification des statuts et à la dissolution de la société »
- personne : aucune
- si : `null`

**v21-11. `modification_apres_agrement`** (obligation)

- effet : « Ils sont modifiés »
- personne : aucune
- si : `{"vrai":"après agrément de l'organe central des caisses d'épargne et des banques populaires"}`
