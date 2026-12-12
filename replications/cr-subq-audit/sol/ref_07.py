from fractions import Fraction


def r_l121_6(i):
    # Avant l'expiration du délai, l'obligation peut rester à remplir sans sanction encourue.
    if i['jours_depuis_avis'] < 0:
        return None
    reputee = i['personne_physique_immatriculant_pour_pm'] and i['immatricule_a_son_nom_justifie'] and i['jours_depuis_avis'] <= 45
    respectee = not (i['personne_morale_concernee'] or i['personne_physique_immatriculant_pour_pm']) or i['vol_usurpation_ou_force_majeure'] or (i['identite_conducteur_fournie'] and i['jours_depuis_avis'] <= 45) or reputee
    return {
        'obligation_indication_respectee': respectee,
        'obligation_reputee_satisfaite': reputee,
        'classe_contravention_sanction': 0 if respectee or i['jours_depuis_avis'] <= 45 else 5 if i['infraction_est_delit'] else 4,
    }


def r_l211_3(i):
    if i['age_ans'] < 0:
        return None
    valide = i['age_ans'] >= 15 and i['vehicule_leger'] and i['formation_initiale_agreee'] and i['accompagnateur_conforme'] and i['distance_minimale_respectee'] and i['duree_minimale_respectee']
    return {
        'apprentissage_anticipe_valide': valide,
        'reduction_delai_probatoire': valide and i['permis_obtenu'],
    }


def r_l213_3(i):
    return {
        'exercice_interdit': i['exploite_ou_dirige'] and (i['condamnation_criminelle'] or i['condamnation_correctionnelle_listee'] or i['peine_faillite_en_cours'] or not i['appréciation_capacite_gestion'] or not i['age_reactualisation_decret']),
    }


def r_l221_3_1(i):
    return {
        'publication_obligation_respectee': not i['dispositif_financement_propose'] or i['publie_sur_plateforme_nationale'],
    }


def r_l223_1(i):
    # Durée de base de l'article. La durée après formation complémentaire n'est pas chiffrée ici.
    if i['points_maximum'] < 0 or i['points_restants'] < 0 or i['points_restants'] > i['points_maximum']:
        return None
    majoration = i['annee_probatoire_ecoulee'] and i['dans_delai_probatoire'] and not i['infraction_retrait_depuis_debut']
    return {
        'points_a_obtention': i['points_maximum'] / 2,
        'delai_probatoire_annees': 2 if i['apprentissage_anticipe_suivi'] else 3,
        'majoration_annuelle_points': (i['points_maximum'] / (4 if i['apprentissage_anticipe_suivi'] else 6)) if majoration else Fraction(0),
        'permis_perd_validite': i['points_restants'] == 0,
        'infraction_retrait_etablie': i['amende_forfaitaire_payee'] or i['titre_executoire_majoree'] or i['composition_penale_executee'] or i['condamnation_definitive'],
        'alinea_223_6_inapplicable': i['dans_delai_probatoire'],
        'reduction_delai_formation_applicable': i['premier_permis'] and i['formation_complementaire_suivie'] and not i['infraction_ou_mesure_durant_delai'] and not i['infraction_retrait_depuis_debut'],
    }


def r_l225_3(i):
    return {
        'droit_communication_releve': i['titulaire_permis_ou_conducteur_l223_10'] and i['demande_releve_deposee'],
    }


def r_l231_3(i):
    return {
        'reduction_moitie_points': i['delit_rappele_l231_1'],
    }


def r_l233_2(i):
    delit = i['est_conducteur'] and i['refus_verification']
    return {
        'delit': delit,
        'emprisonnement_mois': 3 if delit else 0,
        'amende': Fraction(3750 if delit else 0),
        'suspension_permis_plafond_ans': 3 if delit else 0,
        'suspension_limitee_hors_pro': delit and i['limitation_hors_activite_pro'],
        'tig_et_jours_amende_encourus': delit,
        'reduction_points_moitie': delit,
    }


def r_l234_9(i):
    return {
        'verification_sans_infraction_possible': i['officier_ou_agent_pj'] and i['instruction_procureur_ou_initiative'] and i['conduit_ou_accompagne_eleve'],
        'depistage_adjoint_sans_infraction_possible': i['agent_pj_adjoint_sur_ordre'] and i['conduit_ou_accompagne_eleve'],
        'preuve_par_analyses_si_incapacite': i['conduit_ou_accompagne_eleve'] and i['incapacite_physique_attestee'],
    }


def r_l243_4(i):
    # Les peines chiffrées ou détaillées par renvoi ne sont pas déterminables à partir du paquet. Zéro et False signalent ici une sortie non renseignée, sans conclure à l'absence de peine.
    delit = i['conduit_nc'] and (i['ivresse_manifeste'] or i['usage_stupefiants_manifeste'] or i['substances_psychoactives_manifeste'])
    return {
        'delit_nc': delit,
        'emprisonnement_ans': 0,
        'amende': Fraction(0),
        'immobilisation_prescrite': delit and i['appréciation_immobilisation'],
        'tig_jours_amende_encourus': False,
        'anti_demarrage_plafond_ans': 0,
        'confiscation_obligatoire': False,
        'immobilisation_plafond_mois': 0,
        'articles_l234_16_et_17_applicables': i['conduit_nc'] and i['ivresse_manifeste'],
    }


def r_l317_9(i):
    return {
        'obligation_dispositif_anti_alcool_autocar': i['autocar'] and not i['derogation_reglementaire'],
    }


def r_l321_1_2(i):
    return {
        'manquement_declaration': i['vehicule_rapide'] and (i['vend_neuf'] or i['acquiert_occasion']) and not i['declaration_faite'],
        'manquement_plaque': i['vehicule_rapide'] and not (i['plaque_fixee'] or i['retrait_pratique_sportive']),
        'manquement_numero': i['vehicule_rapide'] and not i['numero_grave'],
    }


def r_l325_12(i):
    return {
        'mise_en_fourriere_lieu_prive': i['laisse_sans_droit'] and i['lieu_hors_code_route'] and i['demande_maitre_des_lieux'],
        'mise_en_fourriere_sans_accord': i['lieu_hors_code_route'] and i['demande_maitre_des_lieux'] and i['demande_maire_ou_opj'] and i['prive_elements_indispensables'] and i['insusceptible_reparation_immediate'] and i['degradation_ou_vol'],
    }


def r_l325_9(i):
    if i['frais_totaux'] < 0 or i['produit_vente'] < 0 or i['delai_ans_depuis_vente'] < 0:
        return None
    return {
        'reste_du_proprietaire': max(Fraction(0), i['frais_totaux'] - i['produit_vente']),
        'produit_acquis_etat': i['delai_ans_depuis_vente'] >= 2 and i['produit_vente'] > i['frais_totaux'],
    }


def r_l328_2(i):
    return {
        'amende_maximale_par_diffusion': Fraction((100000 if i['recidive'] else 50000) if i['manquement_l328_1'] else 0),
        'sanction_prononcable': i['manquement_l328_1'] and i['appréciation_sanction_opportune'],
    }


def r_l329_8(i):
    return {
        'assistance_admise': i['droit_ue_prévoit_coopération'] and i['personne_désignée_par_autre_état_ou_commission'],
    }


def r_l329_20(i):
    # L'indemnisation du dommage est rattachée au cas du titulaire mentionné au 4°.
    return {
        'echantillon_mobilisable': i['acquis_par_autorite'] or i['loue_professionnel'] or i['mis_a_disposition_operateur'] or i['mis_a_disposition_proprietaire'],
        'indemnite_immobilisation_possible': i['mis_a_disposition_proprietaire'],
        'indemnisation_dommage_due': i['mis_a_disposition_proprietaire'] and i['dommage_non_restituable'],
    }


def r_l329_45(i):
    if i['frais_de_contrôle_exposés'] < 0:
        return None
    return {
        'frais_mis_à_la_charge': i['frais_de_contrôle_exposés'] if i['non_conformité_établie_par_contrôle'] else Fraction(0),
    }


def r_l330_5(i):
    return {
        'communication_de_données_admise': i['destinataire_visé_330_2_à_330_4'] or (i['tiers_agréé'] and ((i['finalité_statistique_ou_recherche'] and i['études_sans_donnée_personnelle']) or (i['finalité_prospection_commerciale'] and not i['personne_s_est_opposée']) or (i['finalité_sécurisation_économique'] and not i['nom_prénom_adresse_communiqués']))),
    }


def r_l433_1(i):
    return {
        'formation_obligatoire': i['accompagnateur_de_transport_exceptionnel'] and not (i['agent_en_activité_police_ou_gendarmerie'] or (i['ancien_agent_ayant_cessé_activité'] and i['dispense_cessation_admise_par_décret'])),
    }


def r_r110_2(i):
    arret = i['immobilisation_sur_route'] and i['conducteur_reste_aux_commandes_ou_à_proximité'] and i['motif_de_montée_descente_ou_chargement']
    return {
        'vitesse_maximale_en_zone_km_h': 20 if i['zone_de_rencontre'] else 30 if i['zone_30'] else 0,
        'arrêt_caractérisé': arret,
        'stationnement_caractérisé': i['immobilisation_sur_route'] and not arret,
    }


def r_r212_4(i):
    return {
        'autorisation_refusee': i['condamnation_criminelle'] or i['delit_livres_II_a_V_code_penal'] or i['delit_code_route'] or i['delit_code_securite_interieure'] or i['delit_code_transports'] or i['delit_code_travail_listes'] or i['fraude_fiscale'] or i['pratiques_commerciales_deloyales'] or i['usage_stupefiants'] or i['fraude_examens'],
    }


def r_r213_8(i):
    return {
        'agrement_association_delivrable': i['declaree_loi_1901'] and i['convention_ou_aide_publique'] and i['public_insertion_exclusif'] and i['enseignants_autorises_R212_2'] and i['programme_conforme_R213_4'] and i['appréciation_garanties_minimales'] and i['president_sans_condamnation'],
    }


def r_r221_3_17(i):
    return {
        'punissable_amende_5e_classe': i['agrement_absent_ou_suspendu'] or i['site_non_autorise_ou_suspendu'] or (i['personne_examinateur'] and i['supervision_en_infraction_r221_3_10']) or i['contrevient_r221_3_14'] or i['manquement_r221_3_11_2_a_12'],
    }


def r_r221_7(i):
    return {
        'conduite_A1_autorisee': i['vehicule_A1'] and (i['titulaire_A'] or i['titulaire_A2']),
        'conduite_A2_autorisee': i['vehicule_A2'] and i['titulaire_A'],
        'conduite_quadricycle_par_B': i['vehicule_quadricycle'] and i['titulaire_B'],
        'conduite_BE_autorisee': i['vehicule_BE'] and (i['titulaire_C1E'] or i['titulaire_CE'] or i['titulaire_D1E'] or i['titulaire_DE']),
        'conduite_DE_par_CE': i['vehicule_DE'] and i['titulaire_CE'] and i['titulaire_D'],
        'conduite_D1E_par_C1E': i['vehicule_D1E'] and i['titulaire_C1E'] and i['titulaire_D1'],
    }


def r_r222_2(i):
    possible = i['residence_normale_france'] and i['permis_ue_eee_valide_dans_etat']
    obligatoire = possible and i['infraction_france_mesure']
    return {
        'echange_sans_examen_possible': possible,
        'echange_obligatoire': obligatoire,
        'contravention_4e_classe_non_echange': obligatoire and not i['echange_effectue'],
    }


def r_r223_8(i):
    if min(i['jours_depuis_fin_stage'], i['points_actuels'], i['plafond_points'], i['mois_depuis_reception'], i['jours_ouvrables_depuis_reference'], i['jours_ouvrables_completion']) < 0 or i['points_actuels'] > i['plafond_points']:
        return None
    recuperation = i['assiduite_respectee'] and i['stage_art_L223_6']
    return {
        'transmission_attestation_a_temps': i['assiduite_respectee'] and i['jours_depuis_fin_stage'] <= 15,
        'points_apres_recuperation': min(i['points_actuels'] + 4, i['plafond_points']) if recuperation else i['points_actuels'],
        'reconstitution_a_temps': recuperation and i['mois_depuis_reception'] <= 1,
        'transmission_pieces_a_temps': i['assiduite_respectee'] and i['jours_ouvrables_depuis_reference'] <= 15,
        'completion_pieces_a_temps': i['assiduite_respectee'] and i['jours_ouvrables_completion'] <= 30,
    }


def r_r233_1(i):
    # L'invitation est évaluée comme arrivée à l'expiration de son délai. Le brevet relève du régime spécial de deuxième classe.
    if i['mois_écoulés_depuis_perte'] < 0:
        return None
    recepisse = i['titre_perdu_ou_volé'] and i['récépissé_perte_présenté'] and i['mois_écoulés_depuis_perte'] <= 2
    demande = i['réquisition_agent'] and i['code_l_exige']
    return {
        'récépissé_tient_lieu_de_titre': recepisse,
        'infraction_présentation_immédiate': demande and (i['autre_pièce_exigée_non_présentée'] or (i['titre_non_présenté'] and not recepisse)),
        'doit_présenter_permis_accompagnateur': demande and i['accompagnateur_apprenti'],
        'contravention_deuxième_classe': i['invité_à_justifier'] and i['brevet_sécurité_routière'] and not i['présenté_dans_cinq_jours'],
        'contravention_quatrième_classe': i['invité_à_justifier'] and not i['brevet_sécurité_routière'] and not i['triangle_ou_gilet_concerné'] and not i['présenté_dans_cinq_jours'],
    }


def r_r312_7(i):
    if i['charge_sol_kg_par_cm'] < 0:
        return None
    infraction = i['véhicule_agricole_ou_traction_animale_sans_pneus'] and i['charge_sol_kg_par_cm'] > 150
    return {
        'infraction_charge_sol': infraction,
        'contravention_quatrième_classe': infraction,
        'immobilisation_possible': i['véhicule_agricole_ou_traction_animale_sans_pneus'] and i['dépassement_poids_plus_5_pourcent'],
    }


def r_r312_15(i):
    return {
        'contravention_quatrième_classe': i['matériel_agricole_TP_ou_engin_spécial'] and i['trajet_sur_route'] and i['parties_mobiles_non_repliées'],
    }


def r_r312_18(i):
    return {
        'section_applicable': not i['véhicule_des_armées'] or i['appréciation_compatibilité_technique'],
    }


def r_r312_20(i):
    if i['largeur_chargement'] < 0 or i['largeur_tracteur'] < 0:
        return None
    limite = max(Fraction(255, 100), i['largeur_tracteur']) if i['matériel_travaux_publics'] else Fraction(255, 100)
    infraction = i['largeur_chargement'] > limite and not (i['transport_fourrage_traction_animale'] and i['trajet_exempté_champs_ferme_marché'])
    return {
        'infraction_largeur': infraction,
        'amende_cinquième_classe': infraction and i['dépassement_plus_de_20_pourcent'],
        'amende_quatrième_classe': infraction and not i['dépassement_plus_de_20_pourcent'],
    }


def r_r313_16(i):
    return {
        'feux_orientables_permis': i['véhicule_moteur'] and not i['exclu_deux_trois_roues_quadricycles'] and i['exigences_ministérielles_respectées'],
    }


def r_r313_20(i):
    # La catégorie de traction animale est supposée inclure la visibilité requise au VI.
    if i['catadioptres_avant_blancs_présents'] < 0 or i['catadioptres_avant_animal_présents'] < 0:
        return None
    remorque = i['remorque_obligatoire_i'] and i['catadioptres_avant_blancs_présents'] < 2
    cycle = i['edpm_ou_cycle'] and not i['catadioptre_avant_blanc_présent']
    animal = i['traction_animale_grande'] and i['catadioptres_avant_animal_présents'] < 2
    return {
        'infraction_avant_remorque': remorque,
        'infraction_edpm_cycle': cycle,
        'infraction_traction_animale': animal,
        'contravention_troisième_classe': remorque or animal,
        'contravention_première_classe': cycle,
    }


def r_r314_1(i):
    # L'interface ne représente pas les dérogations individuelles des matériels de travaux publics.
    infraction = ((i['véhicule_moteur_ou_remorque'] and not i['agricole_ou_edpm'] and not i['roues_pneumatiques']) or (i['roues_pneumatiques'] and (i['toile_apparente'] or i['déchirure_profonde_flanc'] or (not i['sculptures_apparentes'] and not i['matériel_travaux_publics'] and not i['agricole_ou_edpm']))) or i['non_conformité_arrêté_pneumatiques'])
    return {
        'infraction_pneumatiques': infraction,
        'contravention_quatrième_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r316_6(i):
    manquement = not i['vehicule_exclu_vision_indirecte'] and (not i['systemes_vision_indirecte_installes'] or i['appreciation_vision_arriere_insuffisante'] or i['appreciation_angle_mort_notable'])
    return {
        'manquement_vision_indirecte': manquement,
        'infraction_vision_indirecte': manquement or i['arrete_non_respecte'],
    }


def r_r317_12(i):
    return {
        'plaque_identite_autorisee': i['vehicule_agricole_ou_forestier'] and i['attache_exploitation_ou_entreprise'] and i['plaque_immatriculation_r317_8_presente'],
    }


def r_r317_23_1(i):
    infraction = i['cyclomoteur_ou_edpm'] and (i['appreciation_effet_depassement'] or i['transformation_a_cette_fin'])
    return {
        'infraction_bridage': infraction,
        'immobilisation_ou_fourriere_possible': infraction and i['appreciation_immobilisation_justifiee'],
        'confiscation_prononcee': infraction and i['appreciation_confiscation_prononcee'],
    }


def r_r318_6(i):
    return {
        'chapitre_applicable_armees': not i['vehicule_arme'] or i['appreciation_compatible_caracteristiques'],
    }


def r_r321_4_2(i):
    infraction = i['circulation_voie_publique'] and i['edpm_vitesse_superieure_limite']
    return {
        'infraction_edpm_vitesse': infraction,
        'mesure_possible': infraction and i['appreciation_mesure_justifiee'],
    }


def r_r321_9(i):
    # Le risque grave ouvre une faculté de refus. « Fiche délivrable » représente ici la voie normale.
    recevable = i['dossier_complet'] and (not i['demande_type_vehicule'] or i['fiches_systemes_joints'])
    return {
        'demande_recevable': recevable,
        'fiche_delivrable': recevable and i['type_conforme_directive'] and not i['compromet_gravement_securite'],
        'refus_regulier': recevable and i['type_conforme_directive'] and i['compromet_gravement_securite'] and i['decision_refus_motivee_notifiee'],
        'manquement_numero_identification': i['vehicule_conforme_type_ce'] and not i['numero_identification_attribue'],
        'manquement_certificat': i['vehicule_conforme_type_ce'] and not i['certificat_remis_acheteur'],
        'manquement_marque_equipement': i['fiche_reception_equipement'] and i['equipement_conforme_type'] and not i['equipement_marque_apposee'],
    }


def r_r322_17(i):
    return {
        'demande_transmise_valablement': i['demande_par_prefet'] or i['demande_electronique'],
        'reglement_admis': i['reglement_especes'] or i['reglement_carte'] or i['cheque_certifie_remis'],
    }


def r_r323_17(i):
    return {
        'controleur_independant': not i['activite_reparation_ou_commerce'],
        'controle_repute_realise': not i['lien_atteinte_independance'],
    }


def r_r323_9(i):
    # Anniversaire ramené au dernier jour de février si nécessaire.
    if i['jour_decision_agrement'].year > 9989:
        return None
    annee_fin = i['jour_decision_agrement'].year + 10
    jour_fin = 28 if i['jour_decision_agrement'].month == 2 and i['jour_decision_agrement'].day == 29 and (annee_fin % 4 != 0 or (annee_fin % 100 == 0 and annee_fin % 400 != 0)) else i['jour_decision_agrement'].day
    return {
        'demande_complete': i['identite_et_statut_demandeur'] and i['categories_precisees'] and i['liste_centres_fournie'] and i['engagement_cahier_des_charges'] and i['reglement_interieur_et_procedures'] and i['moyens_centralises_decrits'],
        'fin_agrement_reseau': i['jour_decision_agrement'].replace(year=annee_fin, day=jour_fin),
    }


def r_r325_7(i):
    if i['durée_fiche_jours'] < 0:
        return None
    return {
        'décision_I_régulière': i['appareil_enregistreur_absent_ou_altéré'] and i['prescription_installation_ou_réparation_I'],
        'décision_II_régulière': i['limiteur_altéré'] and i['réparation_par_constructeur'],
        'fiche_provisoire_régulière': (i['appareil_enregistreur_absent_ou_altéré'] or i['limiteur_altéré']) and i['fiche_provisoire_établie'] and 0 < i['durée_fiche_jours'] <= 7,
    }


def r_r325_30(i):
    return {
        'remise_aux_domaines': i['delai_abandon_domaines_ecoule'] and not i['reclame_dans_trois_jours'],
        'livraison_destruction': i['delai_abandon_destruction_ecoule'] and not i['reclame_dans_trois_jours'],
        'restitution_sans_classement': i['reclame_dans_trois_jours'],
    }


def r_r325_42(i):
    return {
        'remise_régulière': not i['remise_aliénation_ou_destruction'] or i['mainlevée_préalable_prononcée'],
    }


def r_r326_1(i):
    return {
        'obligation_prix_respectée': i['prix_indiqué_avant_prestation'],
        'substitution_régulière': not i['substitution_au_propriétaire'] or i['mandat_écrit_du_propriétaire'],
    }


def r_r326_14(i):
    if min(i['délai_observations_mois'], i['délai_observations_sanction_mois'], i['durée_interdiction_mois'], i['délai_sans_nouvelle_inscription_mois']) < 0:
        return None
    return {
        'procédure_engageable': i['procédure_engagée_pour_faute'] and i['appréciation_faute_ou_manquement'],
        'rapporteur_régulier': not i['rapporteur_membre_commission'],
        'délai_écrit_régulier': i['griefs_notifiés'] and i['délai_observations_mois'] >= 1,
        'interdiction_régulière': not i['sanction_interdiction'] or 0 < i['durée_interdiction_mois'] <= 36,
        'radiation_régulière': not i['sanction_radiation'] or i['délai_sans_nouvelle_inscription_mois'] == 60,
        'délai_sanction_régulier': i['sanction_envisagée_notifiée'] and i['délai_observations_sanction_mois'] == 1,
        'notification_régulière': i['recours_de_pleine_juridiction_mentionné'],
    }


def r_r330_11(i):
    return {
        'information_régulière': not i['enregistrement_en_cours'] or i['personne_physique_informée_droits'],
        'notification_opposition_régulière': not i['opposition_déposée'] or (i['opposition_notifiée_sans_délai'] and i['appréciation_sans_délai']),
    }


def r_r344_2(i):
    # Les sorties distinguent les conditions de prescription des suites d'une immobilisation déjà en cours. Les libellés de remise peuvent se recouper pour un transport en commun léger.
    if i['poids_total_autorise_tonnes'] < 0 or i['heures_depuis_immobilisation'] < 0:
        return None
    lourd = i['transport_en_commun'] or (i['vehicule_transport_marchandises'] and i['poids_total_autorise_tonnes'] > Fraction(7, 2))
    remise = i['infraction_non_cessee_au_depart_agent'] and i['opj_saisi']
    return {
        'contravention_5e_classe_immobilisation': not i['conducteur_respecte_immobilisation'] and lourd,
        'contravention_4e_classe_immobilisation': not i['conducteur_respecte_immobilisation'] and not lourd,
        'prescription_opj_ou_apj': i['opj_ou_apj_habilite'] and i['appréciation_nécessité_faire_cesser_sans_delai'] and i['infraction_r344_3_prescrite'],
        'poursuite_avec_conducteur_qualifie': i['motif_ivresse_permis_ou_conditions_travail'] and i['conducteur_qualifie_present'],
        'stationnement_par_agents': i['motif_ivresse_permis_ou_conditions_travail'] and not i['conducteur_qualifie_present'],
        'immobilisation_differee_au_lieu_reparation': i['motif_etat_ou_equipement'] and (i['accompagnement_securite'] or i['remorquage_professionnel_autorise']),
        'fiche_circulation_provisoire_requise': i['motif_controle_technique'],
        'carte_grise_remise_opj': remise and i['poids_total_autorise_tonnes'] <= Fraction(7, 2),
        'pieces_administratives_remises_opj': remise and lourd,
        'transmission_pv_conforme': i['appréciation_plus_brefs_delais'] and i['proces_verbal_etabli'],
        'immobilisation_maintenue': not i['circonstance_motivante_cessee'],
        'levee_par_agent': i['circonstance_motivante_cessee'] and i['agent_prescripteur_present'],
        'levee_par_opj_ou_apj': i['opj_saisi'] and i['justification_cessation_fournie'],
        'conversion_en_fourriere_possible': i['opj_saisi'] and not i['justification_cessation_fournie'] and i['heures_depuis_immobilisation'] >= 48,
        'circulation_vers_residence_autorisee': i['circonstance_motivante_cessee'] and i['double_fiche_remis'],
    }


def r_r412_28(i):
    return {
        'infraction': i['circule_en_sens_interdit'],
        'classe_de_contravention': 4 if i['circule_en_sens_interdit'] else None,
        'suspension_permis_maximale_années': 3 if i['circule_en_sens_interdit'] else None,
        'suspension_hors_activité_professionnelle': i['circule_en_sens_interdit'] and i['suspension_limitée_hors_activité_professionnelle'],
        'réduction_de_points': 4 if i['circule_en_sens_interdit'] else None,
    }


def r_r412_41(i):
    return {
        'manquement_traversée_voie_ferrée': i['voie_ferrée_réglée_par_feu_rouge_clignotant'] and i['feu_en_fonctionnement'] and i['piéton_traverse_voie_ferrée'],
    }


def r_r412_44(i):
    infraction = i['animal_isolé_ou_en_groupe'] and i['animal_sans_conducteur']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_52(i):
    infraction = i['distribue_aux_occupants_de_véhicules'] and i['véhicules_circulant_voie_ouverte_publique']
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r413_3(i):
    relevement = i['appréciation_acces_limites'] and i['appréciation_dispositifs_appropries'] and i['arrete_police_pris'] and i['consultation_gestionnaires'] and (not i['route_grande_circulation'] or i['avis_conforme_prefet'])
    return {
        'vitesse_maximale_km_h': Fraction(70 if i['boulevard_peripherique_paris'] or (i['en_agglomeration'] and relevement) else 50 if i['en_agglomeration'] else 0),
        'regle_applicable': i['en_agglomeration'] or i['boulevard_peripherique_paris'],
    }


def r_r414_1(i):
    droite = i['croisement'] and not i['intersection_serrage_gauche_signale'] and not i['appréciation_serrage_droite_maximal']
    gauche = i['croisement'] and i['intersection_serrage_gauche_signale'] and not i['serrage_gauche_effectue']
    return {
        'infraction_serrage_droite': droite,
        'infraction_serrage_gauche': gauche,
        'classe_contravention': 4 if droite or gauche else 0,
    }


def r_r414_15(i):
    return {
        'exclusion_qualification_depassement': i['sens_unique_ou_plus_de_deux_voies'] and i['file_ininterrompue_sur_toutes_voies_densite'],
    }


def r_r414_7(i):
    infraction = i['depasse_par_la_gauche'] and i['emprunte_moitie_gauche'] and i['appréciation_gene_circulation_inverse']
    return {
        'infraction_depassement_gauche': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
    }


def r_r415_6(i):
    arret = i['signalisation_stop'] and not i['marque_arret_temps']
    priorite = i['signalisation_stop'] and not (i['cede_passage_autres_routes'] and i['s_est_assure_sans_danger'])
    infraction = arret or priorite
    return {
        'infraction_arret_stop': arret,
        'infraction_priorite_stop': priorite,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r416_7(i):
    # Le mauvais temps autorise les feux avant avec les feux de croisement. Avec les feux de route, les conditions propres à ce régime s'appliquent.
    arriere = i['feux_arriere_brouillard_allumes'] and not i['brouillard_ou_neige']
    avant = i['feux_avant_brouillard_allumes'] and not ((i['brouillard_ou_neige_ou_forte_pluie'] and not i['feux_route_allumes']) or (i['feux_route_allumes'] and not i['en_agglomeration'] and i['route_etroite_sinueuse_hors_agglo'] and not i['croisement_doit_remplacer_route']))
    return {
        'infraction_feux_arriere_brouillard': arriere,
        'infraction_feux_avant_brouillard_route': avant,
        'classe_contravention': 4 if arriere or avant else 0,
    }


def r_r417_7(i):
    infraction = i['occupant_vehicule_arret_ou_stationnement'] and i['ouvre_portiere'] and i['appréciation_danger_portiere']
    return {
        'infraction_ouverture_portiere': infraction,
        'classe_contravention': 1 if infraction else 0,
    }


def r_r418_3(i):
    return {
        'interdiction_apposition': (i['appose_sur_signal_ou_equipement'] or i['appose_sur_domaine_routier']) and not (i['association_signal_indication_autorisee'] and i['prefet_autorise_nom_donateur'] and i['inscription_nom_donateur'] and i['appréciation_comprehension_non_reduite']),
    }


def r_r421_3(i):
    obligation = i['conducteur'] and i['emprunte_bretelle'] and i['vehicules_autoroute_circulent']
    infraction = obligation and not i['cede_passage']
    return {
        'obligation_ceder_passage': obligation,
        'contravention_quatrieme_classe': infraction,
        'suspension_permis_max_ans': 3 if infraction else 0,
        'points_retires': 4 if infraction else 0,
        'suspension_limitee_hors_activite': infraction and i['appreciation_limitation_suspension'],
    }


def r_r431_1_1(i):
    return {
        'contravention_deuxieme_classe': i['cycle_conducteur_ou_passager'] and i['hors_agglomeration'] and i['circule_nuit_ou_visibilite_insuffisante'] and not i['porte_gilet_conforme'],
    }


def r_r431_9(i):
    cyclomoteur = i['conducteur'] and i['cyclomoteur_deux_roues_sans_side'] and i['autorise_pistes_cyclomoteur']
    obligatoire = i['conducteur'] and i['cycle_2_ou_3_roues'] and i['piste_cyclable_imposee'] and not (i['utilise_piste_gauche'] or i['utilise_piste'])
    gauche = i['conducteur'] and i['piste_des_deux_cotes'] and i['utilise_piste_gauche']
    pietonne = i['conducteur'] and i['cycle_2_ou_3_roues'] and i['aire_pietonne'] and (i['police_contraire_aires'] or not i['allure_du_pas'] or i['gene_pietons'])
    return {
        'cyclomoteur_pistes_possibles': cyclomoteur,
        'manquement_piste_obligatoire': obligatoire,
        'manquement_piste_gauche': gauche,
        'manquement_aire_pietonne': pietonne,
        'contravention_deuxieme_classe': obligatoire or gauche or pietonne or (i['conducteur'] and i['cyclomoteur_deux_roues_sans_side'] and (i['utilise_piste_gauche'] or i['utilise_piste']) and not i['autorise_pistes_cyclomoteur']),
    }


def r_r433_9(i):
    if i['essieux'] < 0 or i['ptr_tonnes'] < 0:
        return None
    return {
        'regime_section_bois_ronds': i['bois_rond_tronconne'] and i['essieux'] > 4 and i['ptr_tonnes'] > 40,
    }


def r_r435_1(i):
    if i['longueur_m'] < 0 or i['largeur_m'] < 0:
        return None
    regime = (i['depasse_limites_livre3'] or (i['machine_automotrice_ou_remorquee'] and i['largeur_m'] > Fraction(255, 100))) and i['longueur_m'] <= 25 and i['largeur_m'] <= Fraction(9, 2)
    return {
        'regime_particulier_r435_1': regime,
        'contravention_quatrieme_classe': regime and i['non_respect_regles_arrete'],
    }
