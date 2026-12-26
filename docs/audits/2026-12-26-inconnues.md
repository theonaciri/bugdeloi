# Inconnues sans effet sur une sortie

Le 26 décembre, la commande `bun scripts/verifier-inconnues.ts <fichiers…>` a rejoué trois traductions historiques puis dix fichiers tirés au hasard parmi les traductions avec une entrée booléenne optionnelle au commit `71639d33b`. Les chemins et les versions figurent ci-dessous.

Sur 167 situations, 1 626 exécutions donnent 14 cas dans quatre traductions. Le décompte porte sur chaque sortie séparément. Les deux cas où le terme stipulé est inconnu malgré sa date renseignée méritent une relecture de cohérence. Aucune assertion ne les rejette. Ce contrôle porte sur les réponses de la traduction aux valeurs admissibles et ne juge pas la fidélité au texte.

```text
Entrée, sortie, valeur observée, valeur commune, situation
L133-34 @ 42c696f962e0440691bfcd99b3127a42ca5a1ba3
["terme_stipulé_au_contrat", "remboursement_total_imposé_par_l133_34", {"RemboursementTotalImposéParL13334DonnéeManquante": {}}, {"RemboursementTotalImposéParL13334Déterminé": false}, {"date_d_application": "2013-01-30", "demande_de_remboursement": {"FaitLe": "2025-03-01"}, "terme_stipulé_au_contrat": "Absent", "date_du_terme_stipulé": {"Present": "2024-02-29"}, "demande_dans_le_cadre_de_la_résiliation": {"Present": false}, "appréciation_lecture_1": {"Present": {"DernierJourDuMoisCible": {}}}, "date_d_observation": "Absent"}]
["demande_dans_le_cadre_de_la_résiliation", "remboursement_total_imposé_par_l133_34", {"RemboursementTotalImposéParL13334DonnéeManquante": {}}, {"RemboursementTotalImposéParL13334Déterminé": true}, {"date_d_application": "2013-01-30", "demande_de_remboursement": {"FaitLe": "2025-03-01"}, "terme_stipulé_au_contrat": {"Present": true}, "date_du_terme_stipulé": {"Present": "2024-02-29"}, "demande_dans_le_cadre_de_la_résiliation": "Absent", "appréciation_lecture_1": {"Present": {"PremierJourDuMoisSuivant": {}}}, "date_d_observation": "Absent"}]
["terme_stipulé_au_contrat", "remboursement_total_imposé_par_l133_34", {"RemboursementTotalImposéParL13334DonnéeManquante": {}}, {"RemboursementTotalImposéParL13334Déterminé": false}, {"date_d_application": "2013-01-30", "demande_de_remboursement": {"FaitLe": "2025-03-01"}, "terme_stipulé_au_contrat": "Absent", "date_du_terme_stipulé": {"Present": "2024-02-29"}, "demande_dans_le_cadre_de_la_résiliation": {"Present": false}, "appréciation_lecture_1": {"Present": {"DernierJourDuMoisCible": {}}}, "date_d_observation": {"Present": "2025-03-01"}}]
["demande_dans_le_cadre_de_la_résiliation", "remboursement_total_imposé_par_l133_34", {"RemboursementTotalImposéParL13334DonnéeManquante": {}}, {"RemboursementTotalImposéParL13334Déterminé": true}, {"date_d_application": "2013-01-30", "demande_de_remboursement": {"FaitLe": "2025-03-01"}, "terme_stipulé_au_contrat": {"Present": true}, "date_du_terme_stipulé": {"Present": "2024-02-29"}, "demande_dans_le_cadre_de_la_résiliation": "Absent", "appréciation_lecture_1": {"Present": {"PremierJourDuMoisSuivant": {}}}, "date_d_observation": {"Present": "2025-03-01"}}]
38 situations, 342 exécutions, 0 rejets, 4 alertes

L7123-22 @ 5aaac08c37fef8fcf6921bed11b61825db8dd071
["attestation_fournie_par_l_agence", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": "Absent", "attestation_émise_par_les_organismes_de_sécurité_sociale": {"Present": true}, "attestation_précise_la_situation_au_regard_du_recouvrement": {"Present": true}, "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetAgence": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLUtilisateur": {}}}}]
["attestation_émise_par_les_organismes_de_sécurité_sociale", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": {"Present": true}, "attestation_émise_par_les_organismes_de_sécurité_sociale": "Absent", "attestation_précise_la_situation_au_regard_du_recouvrement": {"Present": true}, "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetAgence": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLUtilisateur": {}}}}]
["attestation_précise_la_situation_au_regard_du_recouvrement", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": {"Present": true}, "attestation_émise_par_les_organismes_de_sécurité_sociale": {"Present": true}, "attestation_précise_la_situation_au_regard_du_recouvrement": "Absent", "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetAgence": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLUtilisateur": {}}}}]
["attestation_fournie_par_l_agence", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": "Absent", "attestation_émise_par_les_organismes_de_sécurité_sociale": {"Present": true}, "attestation_précise_la_situation_au_regard_du_recouvrement": {"Present": true}, "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetUtilisateur": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLAgence": {}}}}]
["attestation_émise_par_les_organismes_de_sécurité_sociale", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": {"Present": true}, "attestation_émise_par_les_organismes_de_sécurité_sociale": "Absent", "attestation_précise_la_situation_au_regard_du_recouvrement": {"Present": true}, "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetUtilisateur": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLAgence": {}}}}]
["attestation_précise_la_situation_au_regard_du_recouvrement", "attestation_régulière", {"AttestationSécuritéSocialeDonnéeManquante": {}}, {"AttestationSécuritéSocialeIrrégulière": {}}, {"date_d_application": "2008-05-01", "demande_de_l_utilisateur": {"Present": true}, "attestation_fournie_par_l_agence": {"Present": true}, "attestation_émise_par_les_organismes_de_sécurité_sociale": {"Present": true}, "attestation_précise_la_situation_au_regard_du_recouvrement": "Absent", "sujet_de_l_attestation": {"AttestationSécuritéSocialeSujetUtilisateur": {}}, "lecture_du_pronoun_leur": {"Present": {"AttestationSécuritéSocialeLectureLAgence": {}}}}]
25 situations, 475 exécutions, 0 rejets, 6 alertes

L7123-29 @ 176dfcae692d3a1989cb735df274556617e27616
["soumis_à_l_obligation_de_garantie_financière_de_L7123_19", "infraction_constituée", {"InfractionL7123_29DonnéeManquante": {}}, {"InfractionL7123_29NonConstituée": {}}, {"date_d_application": "2008-05-01", "exploite_une_agence_de_mannequins": {"Present": true}, "soumis_à_l_obligation_de_garantie_financière_de_L7123_19": "Absent", "situation_de_justification": {"SituationJustificationGarantieExistanteEtProduite": {}}, "appréciation_lecture_de_justifier": "Absent"}]
["soumis_à_l_obligation_de_garantie_financière_de_L7123_19", "infraction_constituée", {"InfractionL7123_29DonnéeManquante": {}}, {"InfractionL7123_29NonConstituée": {}}, {"date_d_application": "2008-05-01", "exploite_une_agence_de_mannequins": {"Present": true}, "soumis_à_l_obligation_de_garantie_financière_de_L7123_19": "Absent", "situation_de_justification": {"SituationJustificationGarantieExistanteNonProduite": {}}, "appréciation_lecture_de_justifier": {"Present": {"LectureDeJustifierExistence": {}}}}]
["soumis_à_l_obligation_de_garantie_financière_de_L7123_19", "infraction_constituée", {"InfractionL7123_29DonnéeManquante": {}}, {"InfractionL7123_29NonConstituée": {}}, {"date_d_application": "2008-05-01", "exploite_une_agence_de_mannequins": {"Present": true}, "soumis_à_l_obligation_de_garantie_financière_de_L7123_19": "Absent", "situation_de_justification": {"SituationJustificationGarantieExistanteEtProduite": {}}, "appréciation_lecture_de_justifier": {"Present": {"LectureDeJustifierPreuve": {}}}}]
23 situations, 299 exécutions, 0 rejets, 3 alertes

corpus/ct/partie5/livre4/titre2/chapitre2/section2/article_l5422-11.catala_fr
["catégorie_du_contrat", "contributions_forfaitaires_applicables", {"ContributionsForfaitairesIssueDonnéeManquante": {}}, {"ContributionsForfaitairesNonApplicables": {}}, {"date_d_application": "2008-05-01", "catégorie_du_contrat": {"ContributionsForfaitairesCatégorieDeContratInconnue": {}}, "le_contrat_ouvre_le_droit_à_l_allocation": {"Present": false}}]
9 situations, 90 exécutions, 0 rejets, 1 alertes

corpus/cch/partie-reglementaire/livre4/titre8/article_r481-1-4.catala_fr
7 situations, 63 exécutions, 0 rejets, 0 alertes

corpus/css/annexes/annexe-ii/article_annexe-ii-tableau-n-92.catala_fr
12 situations, 72 exécutions, 0 rejets, 0 alertes

corpus/css/decrets-simples/livre1/titre7/chapitre2/section1/sous-section1/article_d172-6.catala_fr
8 situations, 24 exécutions, 0 rejets, 0 alertes

corpus/ct/partie2/livre2/titre6/chapitre2/section1/article_l2262-1.catala_fr
21 situations, 189 exécutions, 0 rejets, 0 alertes

corpus/ct/partie2/livre1/titre4/chapitre1/article_l2141-8.catala_fr
4 situations, 12 exécutions, 0 rejets, 0 alertes

corpus/ccons/partie-legislative-nouvelle/livre3/titre4/chapitre1/section2/sous-section1/article_l341-23.catala_fr
4 situations, 12 exécutions, 0 rejets, 0 alertes

corpus/ccons/partie-legislative-nouvelle/livre1/titre3/chapitre2/section1/sous-section2/paragraphe1/article_l132-10.catala_fr
3 situations, 9 exécutions, 0 rejets, 0 alertes

corpus/cgi/livre1/partie1/titre4/chapitre4/section5/2/article_1063.catala_fr
9 situations, 27 exécutions, 0 rejets, 0 alertes

corpus/cgi/livre1/partie1/titre4/chapitre4/section6/11/article_1088.catala_fr
4 situations, 12 exécutions, 0 rejets, 0 alertes
```

## Essai complémentaire hors décompte

Dans la copie locale de L133-34, seule la date d’observation de la ligne 776 passe du 1er au 2 mars pour rejouer la situation exacte de #1459.

```text
["demande_dans_le_cadre_de_la_résiliation", "remboursement_total_imposé_par_l133_34", {"RemboursementTotalImposéParL13334DonnéeManquante": {}}, {"RemboursementTotalImposéParL13334Déterminé": true}, {"date_d_application": "2013-01-30", "demande_de_remboursement": {"FaitLe": "2025-03-01"}, "terme_stipulé_au_contrat": {"Present": true}, "date_du_terme_stipulé": {"Present": "2024-02-29"}, "demande_dans_le_cadre_de_la_résiliation": "Absent", "appréciation_lecture_1": {"Present": {"PremierJourDuMoisSuivant": {}}}, "date_d_observation": {"Present": "2025-03-02"}}]
```
