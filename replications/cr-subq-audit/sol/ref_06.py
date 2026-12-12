from fractions import Fraction


def r_l121_4(i):
    if i['delai_decision_heures'] < 0:
        return None
    retenu = not (i['versement_immediat_amende'] or i['domicile_ou_emploi_france'] or i['caution_agreee'] or i['consignation_versee'])
    return {
        'retention_possible': retenu,
        'mise_en_fourriere_possible': retenu,
        'decision_procureur_dans_delai': i['delai_decision_heures'] <= 24,
    }


def r_l130_11(i):
    # En contrôle mixte, le plafond de deux heures prime.
    if i['duree_interdiction_heures'] < 0 or i['rayon_interdiction_km'] < 0:
        return None
    duree = i['duree_interdiction_heures'] <= (2 if i['controle_alcool_ou_stupefiants'] else 12)
    rayon = i['rayon_interdiction_km'] <= (2 if i['en_agglomeration'] else 10)
    return {
        'interdiction_legale': (i['controle_alcool_ou_stupefiants'] or i['controle_recherche_ou_fichier']) and not i['evenement_exempte_886_2013'] and duree and rayon,
        'duree_interdiction_conforme': duree,
        'rayon_interdiction_conforme': rayon,
    }


def r_l221_6(i):
    return {
        'organisateur_conforme': i['appréciation_garanties_organisateur'] and i['examinateurs_garanties_l221_8'],
    }


def r_l223_4(i):
    return {
        'exclusion_appliquee': i['mesure_visee_702_1_ou_133_16'] and i['est_retrait_de_points'],
    }


def r_l224_1(i):
    commun = i['presomption_alcool'] or i['alcoolemie_etablie_appareil'] or i['ivresse_manifeste'] or i['refus_depistage_alcool'] or i['depistage_stupefiants_positif'] or i['raisons_stupefiants'] or i['refus_verification_stupefiants'] or i['raisons_psychoactives']
    apja = i['vehicule_intercepte'] and (i['depassement_40_kmh_etabli'] or i['infraction_telephone_simultanee'])
    return {
        'retention_possible': commun or (not i['accompagnateur_eleve'] and (apja or (i['accident_mort_ou_dommage'] and i['raisons_infraction_routiere']) or i['refus_obtemperer'] or i['infraction_236'])),
        'retention_accompagnateur_possible': i['accompagnateur_eleve'] and commun,
        'retention_par_apja_possible': not i['accompagnateur_eleve'] and apja,
    }


def r_l234_18(i):
    # Complément de la dispense dans le champ des épreuves effectuées.
    return {
        'garde_a_vue_obligatoire': i['conditions_gav_reunies'] and i['soumis_aux_epreuves'] and (i['tenu_sous_contrainte'] or not i['informe_droits_61_1']),
    }


def r_l235_2(i):
    # Le déclencheur du signalement agrège l'impossibilité et le refus dans l'interface.
    habilite = i['officier_ou_agent_pj'] or i['agent_adjoint_sur_ordre']
    return {
        'depistage_possible_accident_grave': habilite and i['implique_accident_mortel_ou_corporel'],
        'depistage_possible_accident_ou_soupcon': habilite and (i['implique_accident_materiel'] or i['auteur_presume_infraction'] or i['raisons_plausibles_soupcon']),
        'depistage_possible_sur_requisition': habilite and i['requisition_procureur_lieux_dates'],
        'depistage_possible_initiative': habilite and i['initiative_officier'],
        'verifications_analyses_requises': i['depistage_positif_ou_refus_ou_impossibilite'],
        'prise_de_sang_possible': i['officier_ou_agent_pj'] and i['depistage_positif_ou_refus_ou_impossibilite'],
        'signalement_immediat_requis': i['agent_article_21_cpp'] and i['depistage_positif_ou_refus_ou_impossibilite'],
    }


def r_l321_5(i):
    return {
        'confiscation_vehicule_encourue': i['personne_physique'] and i['contravention_l321_1_1'],
    }


def r_l322_3(i):
    delit = i['declaration_mensongere'] or (i['maintien_en_circulation'] and i['informations_mensongeres'])
    return {
        'delit_punissable': delit,
        'confiscation_obligatoire': delit and (i['proprietaire_vehicule'] or (i['libre_disposition'] and i['proprietaire_mis_en_mesure'])) and not i['decision_motivee_non_confiscation'],
        'plafond_emprisonnement_ans': 2 if delit else 0,
        'plafond_amende': Fraction(30000 if delit else 0),
    }


def r_l325_7(i):
    # Le délai de sept jours prime sur celui de faible valeur.
    if i['jours_depuis_mise_en_demeure'] < 0 or i['jours_depuis_constat_impossibilite'] < 0:
        return None
    immediat = i['en_fourriere'] and i['infraction_l236_1'] and i['immatriculation_non_satisfaite'] and not i['reclamation_ou_revendication']
    delai = 0 if immediat else 7 if i['infraction_l236_1'] else 10 if i['valeur_marchande_insuffisante'] else 15
    ecoule = (i['mise_en_demeure_faite'] and i['jours_depuis_mise_en_demeure'] >= delai) if i['proprietaire_identifie'] else i['jours_depuis_constat_impossibilite'] >= delai
    return {
        'delai_abandon_jours': delai,
        'abandonne': immediat or (i['en_fourriere'] and ecoule),
        'abandon_des_entree': immediat,
    }


def r_l329_10(i):
    return {
        'secret_inopposable': i['secret_professionnel_invoque'] and i['agent_habilite_chapitre'] and i['pouvoir_du_chapitre'],
    }


def r_l329_18(i):
    if i['montant_astreinte_journaliere'] < 0:
        return None
    ordre = i['delai_imparti_depasse'] and not i['communique_dans_delai'] and i['appréciation_opportunite_ordre']
    return {
        'ordre_de_communiquer_possible': ordre,
        'astreinte_valide': ordre and i['montant_astreinte_journaliere'] <= 10000,
    }


def r_l329_34(i):
    return {
        'mesure_valide_motivee': i['mesure_prononcee'] and i['motivation_ecrite'] and i['notifiee_operateur'],
    }


def r_l329_42(i):
    return {
        'publication_licite': i['publication_décidée'] and i['opérateur_informé_préalablement'],
    }


def r_l329_50(i):
    physique = i['délit_de_la_sous_section'] and i['personne_physique']
    return {
        'interdiction_d_exercice_encourue': physique,
        'exclusion_marchés_publics_encourue': physique,
        'confiscation_encourue': physique and i['chose_liée_à_l_infraction'] and not i['objet_susceptible_de_restitution'],
        'peines_personne_morale_encourues': i['délit_de_la_sous_section'] and i['personne_morale_responsable_pénalement'],
    }


def r_l412_1(i):
    delit = i['intention_d_entraver_circulation'] and (i['objet_placé_sur_voie_ouverte'] or i['moyen_employé_pour_obstacle'])
    return {
        'délit_obstacle_routier_constitué': delit,
        'emprisonnement_obstacle_ans': 2 if delit else 0,
        'amende_obstacle_routier': Fraction(4500 if delit else 0),
        'montant_amende_forfaitaire': Fraction(1600 if i['majoration_émise'] else 640 if i['paiement_dans_le_délai_minoré'] else 800) if delit else Fraction(0),
        'immobilisation_possible': delit and i['véhicule_utilisé_pour_l_infraction'],
    }


def r_r121_2(i):
    return {
        'contravention_5e_classe_encourue': i['employeur_soumis_réglementation_transport_routier'] and i['instruction_donnée_directement_ou_indirectement'] and (i['instruction_incompatible_avec_art_6_ou_8_561_2006'] or i['instruction_incompatible_avec_durée_quotidienne_transport'] or i['instruction_incompatible_avec_durée_hebdomadaire_de_travail']),
    }


def r_r130_2(i):
    return {
        'peut_constater': i['commune'] and (i['contravention_R412_7_II'] if i['sur_autoroute'] else (i['contravention_code_penal_liee_conduite'] or (i['infraction_code_route'] and not i['contravention_code_route_exclue']))),
    }


def r_r142_6(i):
    return {
        'habilite_4_mayotte': i['agent_police_municipale'] and i['dans_territoire_communal'],
    }


def r_r211_5_3(i):
    if i['jours_francs_avant_restitution'] < 0:
        return None
    return {
        'formulaire_suspendu': i['interdiction_temporaire_en_cours'],
        'passible_amende_5e_classe': i['notifie'] and i['jours_francs_avant_restitution'] > 10,
    }


def r_r212_3_2(i):
    return {
        'controle_prefectoral_autorise': i['qualification_reconnue'] and i['appréciation_doute_serieux_francais'],
    }


def r_r213_1(i):
    if i['duree_agrement_ans'] < 0:
        return None
    return {
        'duree_agrement_conforme': 0 < i['duree_agrement_ans'] <= 8,
        'maintien_agrement': i['deces_ou_incapacite_exploitant'] and i['maintien_depuis_moins_de_2_ans'] and i['decision_maintien_prefet'],
    }


def r_d221_3(i):
    # L'exception vise l'épreuve pratique et l'avis. L'épreuve théorique reste requise.
    if i['annees_titulaire_A2'] < 0:
        return None
    remplacement = i['categorie_A'] and i['titulaire_A2'] and i['annees_titulaire_A2'] >= 2 and i['formation_agreee_suivie']
    return {
        'epreuve_pratique_remplacee': remplacement,
        'permis_delivrable': i['epreuve_theorique_reussie'] and (remplacement or (not i['categorie_A'] and i['epreuve_pratique_reussie'] and (i['avis_inspecteur_favorable'] or i['avis_agent_public_habilite']))),
    }


def r_r221_3_15(i):
    return {
        'conforme_registre': not i['mesure_affectant_validite'] or i['mesure_inscrite_registre'],
    }


def r_r221_4_1(i):
    if i['ptac_vehicule_kg'] < 0 or i['nb_places_passagers'] < 0:
        return None
    return {
        'conduite_B_securite_civile_ok': i['utilisateur_securite_civile'] and i['mission_securite_civile'] and 3500 < i['ptac_vehicule_kg'] <= 4500 and i['nb_places_passagers'] <= 8 and i['permis_B_en_cours'] and i['delai_probatoire_expire'] and i['formation_validee'],
    }


def r_r221_13(i):
    return {
        'controle_medical_prefet': (i['infraction_imputable_L234_L235'] and i['conducteur_ou_accompagnateur_eleve']) or i['mesure_restriction_droit_conduire'] or i['suspension_plus_un_mois_autre_infraction'],
    }


def r_r222_1(i):
    # L'anniversaire est inclus et le 29 février est ramené au dernier jour de février.
    if i['date_residence_normale'] is not None and i['date_du_jour'] < i['date_residence_normale']:
        return None
    anniversaire = i['date_residence_normale'].replace(year=i['date_residence_normale'].year + 1, day=28 if i['date_residence_normale'].month == 2 and i['date_residence_normale'].day == 29 else i['date_residence_normale'].day) if i['date_residence_normale'] is not None and i['date_residence_normale'].year < 9999 else None
    dans_delai = anniversaire is None or i['date_du_jour'] <= anniversaire
    return {
        'reconnu_ue_eee': i['permis_valide'] and i['delivre_par_etat_ue_eee'] and (not i['echange_pays_tiers_sans_reciprocite'] or dans_delai),
        'reconnu_echange_sans_reciprocite': i['permis_valide'] and i['delivre_par_etat_ue_eee'] and i['echange_pays_tiers_sans_reciprocite'] and dans_delai,
    }


def r_r223_6(i):
    if i['nombre_modules_specialises'] < 0:
        return None
    return {
        'contenu_stage_conforme': i['module_cadre_present'] and i['nombre_modules_specialises'] >= 1,
    }


def r_r224_19_1(i):
    return {
        'mesure_L224_1_ou_L224_2_applicable': i['infraction_conduite_R412_9_10'] or i['infraction_distance_R412_12'] or i['infraction_lignes_continues'] or i['infraction_feux_R412_30_31'] or i['infraction_vitesse_L413_1'] or i['infraction_depassement_R414'] or i['infraction_arret_ou_cession_R415_6_7'] or i['infraction_priorite_pieton_R415_11'],
    }


def r_r225_5_1(i):
    return {
        'declaration_prealable_conforme': not i['acces_personnel_entreprise'] or i['declaration_conducteurs_effectuee'],
        'attestation_conforme': not i['acces_personnel_entreprise'] or i['attestation_securisee_remise'],
    }


def r_r234_4(i):
    return {
        'vérification_conforme': i['appareil_homologué'] and i['appréciation_délai_le_plus_court'] and i['résultat_notifié_immédiatement'] and i['avis_second_contrôle_donné'],
        'second_contrôle_conforme': not i['second_contrôle_demandé'] or i['bon_fonctionnement_vérifié'],
    }


def r_r242_3(i):
    return {
        'signature_outre_mer_conforme': not i['arrêté_signature_outre_mer'] or i['signé_par_ministre_outre_mer'],
        'avis_outre_mer_conforme': not i['arrêté_avec_avis_outre_mer'] or i['avis_ministre_outre_mer_donné'],
    }


def r_r311_1(i):
    if i['places_assises_hors_conducteur'] < 0 or i['poids_maximal_tonnes'] < 0:
        return None
    personnes = i['transport_personnes'] and i['moteur'] and i['au_moins_quatre_roues']
    marchandises = i['transport_marchandises'] and i['moteur'] and i['au_moins_quatre_roues']
    collectif = personnes and i['places_assises_hors_conducteur'] > 8
    return {
        'catégorie_M1': personnes and i['places_assises_hors_conducteur'] <= 8,
        'catégorie_M2': collectif and i['poids_maximal_tonnes'] <= 5,
        'catégorie_M3': collectif and i['poids_maximal_tonnes'] > 5,
        'voiture_particulière': personnes and i['places_assises_hors_conducteur'] <= 8 and i['hors_L6e_L7e'] and i['poids_maximal_tonnes'] <= Fraction(7, 2),
        'transport_en_commun': collectif,
        'transport_en_commun_enfants': collectif and i['affecté_principalement_mineurs'],
        'catégorie_N1': marchandises and i['poids_maximal_tonnes'] <= Fraction(7, 2),
        'catégorie_N2': marchandises and Fraction(7, 2) < i['poids_maximal_tonnes'] <= 12,
        'catégorie_N3': marchandises and i['poids_maximal_tonnes'] > 12,
        'catégorie_O1': i['remorqué'] and i['poids_maximal_tonnes'] <= Fraction(3, 4),
        'catégorie_O2': i['remorqué'] and Fraction(3, 4) < i['poids_maximal_tonnes'] <= Fraction(7, 2),
        'catégorie_O3': i['remorqué'] and Fraction(7, 2) < i['poids_maximal_tonnes'] <= 10,
        'catégorie_O4': i['remorqué'] and i['poids_maximal_tonnes'] > 10,
    }


def r_r329_25(i):
    return {
        'infraction_1': i['échantillon_non_conservé_ou_modifié'],
        'infraction_2': i['décision_suspension_ou_retrait_en_vigueur'] and (i['mise_sur_marché_maintenue'] or i['retrait_rappel_destruction_non_effectué']),
        'infraction_3': i['état_chiffré_absent_ou_non_à_jour'] or i['déclaration_dématérialisée_absente'],
    }


def r_r350_1(i):
    return {
        'demarche_electronique_admise': i['identite_justifiee'] and i['demarche_electronique_demandee'],
    }


def r_r411_3_1(i):
    return {
        'avis_conforme_prefet_requis': i['section_route_grande_circulation'],
        'arrete_zone_rencontre_valide': i['consultation_gestionnaires_faite'] and (not i['section_route_grande_circulation'] or i['avis_conforme_prefet_obtenu']),
    }


def r_r411_9(i):
    return {
        'police_de_circulation_du_préfet': i['sur_autoroute'] and not i['compétence_conférée_à_autre_autorité'],
    }


def r_r411_17(i):
    infraction = i['interdiction_permanente_non_respectee'] and i['interdiction_prise_par_autorite_police']
    return {
        'contravention_4e_classe': infraction and not i['route_sans_evitement_descente_ou_tunnel'],
        'contravention_5e_classe': infraction and i['route_sans_evitement_descente_ou_tunnel'],
        'suspension_permis_possible': infraction,
        'reduction_3_points_de_plein_droit': infraction,
        'immobilisation_possible': infraction,
    }


def r_r411_23_2(i):
    permis = i['situation_imprevue'] and i['decision_autorite_organisatrice'] and i['exceptionnel_et_limite'] and i['service_transport_scolaire'] and i['vehicule_transport_commun_personnes']
    infraction = i['enfants_debout'] and i['vehicule_transport_commun_personnes'] and not permis
    return {
        'debout_enfants_admis': permis,
        'contravention_4e_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r412_3(i):
    infraction = i['enfant_moins_10_ans_sur_siège_avant'] and not (i['face_arrière_système_avant_coussin_désactivé'] or i['pas_de_siège_arrière_ou_non_ceinturé'] or (i['sièges_arrière_inutilisables_ou_occupés_par_enfants'] and i['chaque_enfant_retenu_R412_2_II']))
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_6_1(i):
    infraction = i['véhicule_en_circulation'] and (i['usage_téléphone_tenu_en_main'] or (i['porte_dispositif_sonore_à_l_oreille'] and not (i['appareil_correcteur_de_surdité'] or i['véhicule_intérêt_général_prioritaire_conducteur'] or i['enseignement_ou_examen_deux_roues_motorisés'])))
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'suspension_hors_activité_professionnelle': infraction and i['suspension_limitée_hors_activité_professionnelle'],
        'réduction_de_points': 3 if infraction else None,
    }


def r_r412_27(i):
    infraction = i['obstacle_chaussée_place_ou_carrefour'] and not i['dispositions_différentes_autorité_police'] and not i['contourné_par_la_droite']
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_35(i):
    return {
        'piéton_peut_emprunter_chaussée': i['trottoir_impossible_ou_absent'] or (i['objets_volumineux'] and i['gêne_importante_aux_autres_piétons']) or i['infirme_chaise_roulante'] or i['zone_de_rencontre'],
        'stationnement_piéton_interdit_zone_rencontre': i['zone_de_rencontre'] and i['piéton_stationne_gênant'],
    }


def r_r412_50(i):
    infraction = i['troupeau_transhumant'] and not i['conditions_préfectorales_annuelles_respectées']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_12(i):
    return {
        'vitesse_maximale_km_h': 50 if i['matériel_affecté_déneigement_chaussées'] else 25 if i['véhicule_ou_matériel_travaux_publics'] or i['remorque_matériel_travaux_publics'] else None,
    }


def r_r413_7(i):
    if i['poids_total_tonnes'] < 0:
        return None
    applicable = i['crampons_saillants'] and (i['poids_total_tonnes'] <= Fraction(7, 2) or i['transport_en_commun'])
    manquement = applicable and i['en_circulation'] and not i['disque_arriere_appose']
    return {
        'vitesse_crampons_km_h': Fraction(90 if applicable else 0),
        'regle_applicable': applicable,
        'manquement_disque': manquement,
        'classe_contravention_disque': 2 if manquement else 0,
    }


def r_r414_11(i):
    visibilite = i['chaussee_double_sens'] and i['appréciation_visibilite_avant_insuffisante'] and not (i['manoeuvre_laisse_libre_gauche_ligne_continue'] or (i['depassement_deux_roues'] and i['moitie_gauche_libre']))
    intersection = i['intersection_routes'] and not (i['depassement_deux_roues'] or i['priorite_dans_intersection'] or i['intersection_feux_ou_agent'])
    infraction = visibilite or intersection
    return {
        'infraction_depassement': infraction,
        'classe_contravention': 4 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
    }


def r_r415_5(i):
    infraction = i['aborde_intersection_routes_differentes'] and i['vient_par_la_gauche'] and not i['cede_passage'] and not i['priorite_derogatoire_livre']
    return {
        'infraction_priorite_droite': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r416_15(i):
    # L'obligation de se garer au bord est distincte de la dispense.
    dispense = ((i['motocyclette_deux_roues_sans_side_car'] and i['motocyclette_sans_batterie']) or i['cyclomoteur_deux_roues'] or i['cycle_deux_roues']) and not i['attele_remorque'] and i['arret_ou_stationnement']
    return {
        'dispense_signalisation': dispense,
        'non_conformite_bord_chaussee_sans_sanction': dispense and not i['garé_au_bord_chaussee'],
    }


def r_r416_20(i):
    infraction = i['feux_marche_arriere_allumes'] and not i['executes_marche_arriere']
    return {
        'infraction_feux_marche_arriere': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r417_6(i):
    infraction = i['stationnement_gratuit'] and i['contraire_disposition_reglementaire_autre_chapitre']
    return {
        'infraction_stationnement_reglementaire': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r418_1(i):
    return {
        'infraction_publicite_vehicule_moteur': i['publicite_lumineuse_ou_reflechissante'] and i['vehicule_a_moteur'],
        'classe_contravention_moteur': 3 if i['publicite_lumineuse_ou_reflechissante'] and i['vehicule_a_moteur'] else 0,
        'infraction_publicite_cycle': i['publicite_lumineuse_ou_reflechissante'] and i['cycle'],
        'classe_contravention_cycle': 1 if i['publicite_lumineuse_ou_reflechissante'] and i['cycle'] else 0,
    }


def r_r419_2(i):
    paiement = i['peage_autoroute'] and not i['autorisation_speciale']
    infraction = paiement and i['refus_ou_evasion'] and i['conducteur']
    return {
        'paiement_du': paiement,
        'contravention_peage': infraction,
        'trajet_retenu': infraction and i['sans_barriere'] and i['continu_meme_sens_meme_vehicule'] and i['continu_sur_24h_au_plus'] and i['meme_exploitant'],
    }


def r_r422_4(i):
    # Le pouvoir provisoire du maire n'est pas limité à la voirie communale.
    if i['poids_vehicule_t'] < 0 or i['charge_maximale_t'] < 0:
        return None
    depassement = i['poids_vehicule_t'] > i['charge_maximale_t']
    exemption = i['convoi_militaire'] or ((i['vehicule_secours_incendie'] or i['formation_securite_civile']) and i['urgence_justifiee'])
    infraction = i['conducteur'] and not exemption and (i['non_respect_mesures_pont'] or depassement)
    return {
        'depassement_charge_max': depassement,
        'contravention_cinquieme_classe': infraction,
        'suspension_permis_max_ans': 3 if infraction else 0,
        'suspension_limitee_hors_activite': infraction and i['appreciation_limitation_suspension'],
        'mesures_provisoires_maire': i['urgence_peril_imminent'],
    }


def r_r433_10(i):
    if i['mois_ecoules_avis'] < 0:
        return None
    return {
        'itineraire_conforme_objet': i['desserte_massifs_ou_industries'] and i['continuite_entre_departements'],
        'avis_dans_delai': i['mois_ecoules_avis'] <= 2,
    }


def r_r434_3(i):
    if i['nombre_vehicules'] < 0:
        return None
    non_conforme = i['un_seul_conducteur'] and (i['nombre_vehicules'] > 3 or not (i['conducteur_a_pied'] or i['conducteur_premier_vehicule']))
    return {
        'non_conforme_conducteur_unique': non_conforme,
        'contravention_deuxieme_classe': non_conforme,
    }
