import calendar
import datetime
from fractions import Fraction


def r_l123_1(i):
    return {
        'exoneration_conducteur': i['systeme_controle_dynamique_au_moment_faits'] and not (i['conducteur_reprise_en_main'] or i['absence_reprise_fin_periode_transition'] or i['non_respect_injonction_ou_priorite']),
    }


def r_l130_12(i):
    delit = (i['interdiction_communiquee'] and i['rediffusion_contraire_interdiction']) or (i['informations_communiquees'] and i['diffusion_ou_autre_usage'])
    
    return {
        'delit_exploitant': delit,
        'emprisonnement_maximal_ans': 2 if delit else 0,
        'amende_maximale': Fraction(30000 if delit else 0),
    }


def r_l211_6(i):
    return {
        'apprentissage_hors_conduite_accompagnee_permis': not i['periode_conduite_accompagnee'] and i['vehicule_leger'] and i['vehicule_prescriptions_particulieres'] and i['accompagnateur_anciennete_conforme'],
    }


def r_l213_2_1(i):
    if i['montant_amende'] < 0:
        return None
    plafond = (15000 if i['personne_morale'] else 3000) if i['manquement_premiers_alineas_213_2'] else 0
    
    return {
        'plafond_amende': Fraction(plafond),
        'amende_legale': i['montant_amende'] <= plafond,
    }


def r_l213_7(i):
    return {
        'enseignement_association_licite': not i['enseignement_par_association'] or (i['agrement_delivre'] and i['conditions_212_2_remplies'] and i['condition_213_3_1_remplie'] and i['programme_conforme_autorite']),
    }


def r_l221_9(i):
    if i['suspension_en_mois'] < 0:
        return None
    # L’entrée observations signifie que l’intéressé a été mis en mesure de répondre.
    manquement_contradictoire = i['manquement_221_6_a_8'] and i['observations_presentees']
    
    return {
        'suspension_possible': manquement_contradictoire and i['suspension_en_mois'] <= 6,
        'fin_agrement_possible': i['cessation_definitive'] or (manquement_contradictoire and i['appréciation_gravite_ou_repetition']),
    }


def r_l224_12(i):
    if i['longueur_peine_mois'] < 0:
        return None
    remplace = i['non_titulaire_permis'] and i['condamnation_suspension_annulation']
    
    return {
        'interdiction_obtention_remplace': remplace,
        'longueur_interdiction_obtention_mois': i['longueur_peine_mois'] if remplace else 0,
    }


def r_l224_4(i):
    return {
        'immobilisation_possible': i['retention_en_cours'] or not i['titulaire_permis'],
        'immobilisation_maintenue': i['immobilisation_en_cours'] and not i['conducteur_qualifie_propose'],
    }


def r_l225_8(i):
    return {
        'infraction_acces_frauduleux': (i['faux_nom_ou_qualite'] and i['obtient_releve_tiers']) or i['obtient_donnees_non_prevues'],
    }


def r_l233_1(i):
    # La libre disposition est comprise sous réserve des droits du propriétaire.
    
    return {
        'infraction': i['omission_obtemperer'],
        'emprisonnement_en_mois': 24 if i['omission_obtemperer'] else 0,
        'amende': Fraction(15000 if i['omission_obtemperer'] else 0),
        'cumul_sans_confusion': i['omission_obtemperer'] and i['autres_infractions_conduite'],
        'confiscation_obligatoire': i['omission_obtemperer'] and i['proprietaire_ou_libre_disposition'] and not i['decision_motivee_non_confiscation'],
        'reduction_moitie_points': i['omission_obtemperer'],
    }


def r_l237_2(i):
    substances = i['usage_stupefiants_manifeste'] or i['substances_psychoactives_manifeste']
    ivresse_seule = i['delit_l237_1'] and i['ivresse_manifeste'] and not substances
    peines_substances = i['delit_l237_1'] and substances
    confiscation = peines_substances and i['ivresse_manifeste'] and i['est_proprietaire_vehicule'] and not i['decision_motivee_ne_pas_confisquer']
    # Les renvois ne donnent aucun plafond dans les textes du lot.
    # Zéro signifie qu’aucune durée n’est directement fixée par L. 237-2.
    
    return {
        'peines_article_234_2_i': ivresse_seule,
        'peines_article_235_1_ii': peines_substances,
        'confiscation_obligatoire': confiscation,
        'suspension_plafond_ans': 0,
        'anti_demarrage_plafond_ans': 0,
    }


def r_l313_1(i):
    if i['poids_total_tonnes'] < 0:
        return None
    obligation = i['poids_total_tonnes'] > Fraction(7, 2)
    
    return {
        'obligation_signalisation_angle_mort': obligation,
        'infraction_non_signalisation': obligation and not i['signalisation_angle_mort_apposee'],
    }


def r_l317_4_1(i):
    delit = i['plaque_numero_autre_vehicule'] and i['circulation_ou_mise_en_circulation'] and i['poursuites_potentielles_contre_tiers']
    
    return {
        'delit': delit,
        'emprisonnement_ans': 7 if delit else 0,
        'amende': Fraction(30000 if delit else 0),
        'suspension_plafond_ans': 3 if delit else 0,
        'suspension_sans_limitation_hors_pro': delit,
        'annulation_permis_plafond_ans': 3 if delit else 0,
        'confiscation_encourue': delit,
        'reduction_points_moitie': delit,
    }


def r_l321_6(i):
    # La responsabilité appréciée est celle d’une personne morale.
    
    return {
        'peine_complementaire_encourue': i['appréciation_responsabilité'] and i['contravention_l321_1_1'],
    }


def r_l323_1(i):
    if not 0 <= i['annees_exercice_10_dernieres'] <= 10:
        return None
    # Le booléen agrément couvre les deux agréments, ou le contrôle par l’État.
    temporaire = i['prestataire_ue_eee_etabli'] and (i['profession_reglementee_origine'] or i['annees_exercice_10_dernieres'] >= 1)
    
    return {
        'controle_conforme_agrement': not i['vehicule_soumis_controle_technique'] or (i['controleur_ou_installation_agree'] and not i['condamnation_bulletin_2']),
        'prestation_temporaire_admise': temporaire,
        'declaration_prealable_requise': temporaire and i['premiere_prestation_france'],
    }


def r_l326_3(i):
    return {
        'exercice_illicite': i['exerce_profession_expert'] and not i['sur_liste_autorite'],
        'inscription_de_droit': i['remplit_conditions_chapitre'],
    }


def r_l327_3(i):
    information = i['assureur_tenu_indemniser'] and i['refus_ou_silence'] and i['seuil_arrete_depasse']
    # Inscription initiale et levée ultérieure sont deux effets distincts.
    
    return {
        'information_autorite_requise': information,
        'opposition_inscrite': information,
        'levee_opposition': information and i['second_rapport_securite'],
    }


def r_l329_14(i):
    return {
        'acces_donnees_autorise': i['agent_habilite'] and i['acces_donnees_informatiques'],
        'secret_professionnel_inopposable': i['agent_habilite'] and i['acces_donnees_informatiques'],
    }


def r_l329_30(i):
    # Probant au sens de l’absence de formalisme supplémentaire.
    
    return {
        'constat_probant': i['constat_autre_etat_membre'] and i['meme_produit'],
    }


def r_l329_37(i):
    if min(i['duree_jours_periode'], i['nombre_renouvellements']) < 0:
        return None
    # Le booléen de danger couvre le grave OU l’immédiat.
    
    return {
        'mesure_conservatoire_possible': i['non_conformite_constatee'] and i['appréciation_danger_grave_immediat'],
        'duree_conservatoire_valide': not i['mesure_conservatoire_prononcee'] or (i['duree_jours_periode'] <= 15 and i['nombre_renouvellements'] <= 1),
        'manquement_procedure_conservatoire': i['mesure_conservatoire_prononcee'] and not i['procedure_contradictoire_engagee'],
    }


def r_l330_3(i):
    return {
        'communication_gage_admise': i['information_gage_ou_opposition'] and i['destinataire_énuméré_au_330_3'],
        'communication_d_absence_admise': i['absence_de_gage_ou_opposition_constatée'] and i['demande_par_numéro_seul'],
    }


def r_l413_5(i):
    return {
        'peines_complémentaires_morales_encourues': i['personne_morale_responsable_pénalement'] and i['condamnation_pour_413_2'],
    }


def r_l442_1(i):
    return {
        'applicable_à_mayotte': not i['article_de_la_série_411_1_à_411_5'],
    }


def r_a121_1(i):
    if i['jours_depuis_avis'] < 0:
        return None
    
    return {
        'informations_conformes': i['jours_depuis_avis'] <= 45 and (i['identite_conducteur_fournie'] or i['elements_vol_usurpation_force_majeure']),
    }


def r_r121_5(i):
    return {
        'contravention_5e_classe_encourue': i['donneur_d_ordres'] and i['en_connaissance_de_cause'] and (i['instruction_incompatible_art_6_561_2006'] or i['instruction_incompatible_R3312_51'] or i['instruction_incompatible_vitesses_maximales'] or i['instruction_incompatible_limites_de_poids'] or i['instruction_incompatible_transport_exceptionnel']),
    }


def r_r130_5(i):
    return {
        'peut_constater': i['agent_voirie'] and (i['infraction_R418_9'] or (i['infraction_R130_1_1_et_2'] and (i['connexe_conservation_domaine_routier'] or (i['au_droit_ou_abords_chantier'] and i['atteinte_chantier_possible'])))),
    }


def r_r211_1(i):
    if i['age'] < 0:
        return None
    scolaire = i['controle_connaissances_reussi'] and i['eleve_obligation_scolaire_ou_plus_16_inscrit'] and not i['contrat_apprentissage']
    securite = i['controle_connaissances_reussi'] and (not i['eleve_obligation_scolaire_ou_plus_16_inscrit'] or i['contrat_apprentissage'])
    brevet = i['age'] >= 14 and i['controle_connaissances_reussi'] and i['formation_agreee_suivie']
    # La date inscrite vaut dernier jour de validité du titre présenté.
    
    return {
        'attestation_scolaire_delivrable': scolaire,
        'attestation_securite_routiere_delivrable': securite,
        'brevet_securite_routiere_delivrable': brevet,
        'brevet_encore_valide': i['jour_de_verification'] <= i['date_limite_validite'],
    }


def r_r213_3_1(i):
    return {
        'frais_transfert_interdit': i['frais_ou_majoration_specifique'] and i['candidat_transfere'],
    }


def r_r213_6(i):
    return {
        'renouvellement_enseignement': i['conditions_R213_2_I_1_4_5_6'] and i['formation_reactualisation'],
        'renouvellement_stages': i['conditions_R213_2_II_1_4_5_6'] and i['formation_reactualisation'] and (not i['encadrement_administratif_nomme'] or i['attestation_reactualisation_encadrants']),
    }


def r_r221_3_10(i):
    eligible = not i['condamnation_motif_R212_4'] and i['competences_formation_agreee'] and not i['activite_ecole_conduite_3_ans']
    
    return {
        'supervision_autorisee': eligible and not (i['candidat_conjoint_ou_pacs'] or i['candidat_ascendant_descendant_1er_degre'] or i['candidat_collateral_2e_degre']),
        'examinateur_eligible': eligible,
    }


def r_r221_4(i):
    if min(i['cylindree_cm3'], i['puissance_kw'], i['rapport_puissance_poids_kw_kg'], i['ptac_vehicule_kg'], i['nb_places_passagers'], i['longueur_m'], i['ptac_remorque_kg']) < 0:
        return None
    moto_a1 = i['motocyclette'] and i['cylindree_cm3'] <= 125 and i['puissance_kw'] <= 11 and i['rapport_puissance_poids_kw_kg'] <= Fraction(1, 10)
    moto_a2 = i['motocyclette'] and i['puissance_kw'] <= 35 and i['rapport_puissance_poids_kw_kg'] <= Fraction(1, 5) and not i['bridage_depuis_plus_70_kw']
    tracteur_b = i['assimile_arrete_B'] or (i['vehicule_automobile'] and i['ptac_vehicule_kg'] <= 3500 and i['nb_places_passagers'] <= 8)
    # Faute de poids roulant autorisé, la somme des PTAC représente l’ensemble.
    ensemble = i['ptac_vehicule_kg'] + i['ptac_remorque_kg']
    leger = not i['attelage_remorque'] or i['ptac_remorque_kg'] <= 750
    lourd = i['attelage_remorque'] and i['ptac_remorque_kg'] > 750
    permis_b = tracteur_b and (leger or ensemble <= 4250)
    permis_be = tracteur_b and i['attelage_remorque'] and i['ptac_remorque_kg'] <= 3500 and not (permis_b or i['ensemble_releve_categorie_B'])
    tracteur_c = i['vehicule_automobile'] and i['ptac_vehicule_kg'] > 3500 and i['nb_places_passagers'] <= 8
    tracteur_c1 = tracteur_c and i['ptac_vehicule_kg'] <= 7500
    tracteur_d = i['vehicule_automobile'] and i['nb_places_passagers'] > 8
    tracteur_d1 = tracteur_d and i['nb_places_passagers'] <= 16 and i['longueur_m'] <= 8
    # D1 est lu comme sous-catégorie des véhicules de transport de plus de huit passagers.
    permis_c1e = i['attelage_remorque'] and ensemble <= 12000 and ((tracteur_c1 and lourd) or (tracteur_b and i['ptac_remorque_kg'] > 3500))
    remplacement = i['date_delivrance_permis'] < datetime.date(2013, 1, 19)
    
    return {
        'autorise_A1': moto_a1 or (i['tricycle_moteur'] and i['puissance_kw'] <= 15),
        'autorise_A2': moto_a2,
        'autorise_A': i['motocyclette'] or (i['tricycle_moteur'] and i['puissance_kw'] > 15),
        'autorise_B1': i['vehicule_l7e'],
        'autorise_B': permis_b,
        'autorise_BE': permis_be,
        'autorise_C1': tracteur_c1 and leger,
        'autorise_C': tracteur_c and leger,
        'autorise_D1': tracteur_d1 and leger,
        'autorise_D': tracteur_d and leger,
        'autorise_C1E': permis_c1e,
        'autorise_CE': tracteur_c and lourd,
        'autorise_D1E': tracteur_d1 and lourd,
        'autorise_DE': tracteur_d and lourd,
        'permis_handicap_delivrable': i['handicap_amenagement_necessaire'] and i['conditions_arrete_handicap'],
        'remplacement_obligatoire': remplacement,
        'remplacement_respecte': not remplacement or i['date_delivrance_permis'] <= i['date_remplacement_effectif'] < datetime.date(2033, 1, 19),
    }


def r_r226_3(i):
    return {
        'controle_commission_primaire': i['annulation_suspension_alcool_stupefiant'] or i['invalidation_sanction_alcool_stupefiant'] or i['saisine_medecin_agree'] or i['decret_autres_cas'],
    }


def r_r234_7(i):
    return {
        'contravention_quatrième_classe': i['contrevient_L3341_4_csp'],
    }


def r_r235_2(i):
    return {
        'accident_mortel_article_L235_2': i['conséquences_immédiatement_mortelles'] and i['accident_de_la_circulation'],
    }


def r_r235_5(i):
    return {
        'vérification_conforme': (i['prélèvement_sanguin'] and i['examen_clinique_effectué']) or ((i['prélèvement_sanguin'] or i['prélèvement_salivaire']) and i['analyse_biologique_effectuée']),
    }


def r_r242_2(i):
    return {
        'applicable_à_mayotte': i['disposition_réglementaire_du_livre'] and not i['article_R221_2'],
    }


def r_r244_3(i):
    # Infirmier admis pour le prélèvement relevant du II de R. 235-6 et des règles locales.
    
    return {
        'prélèvement_sanguin_PF_régulier': i['prélèvement_sanguin_fait'] and i['opj_assiste'] and (i['auteur_médecin_ou_biologiste'] or i['auteur_infirmier']),
        'examen_clinique_PF_régulier': i['examen_par_médecin'],
        'envoi_expert_PF_régulier': i['résultats_joints'] and i['expert_toxicologie_cour_appel_ou_LPTS'],
    }


def r_r312_14(i):
    if min(i['longueur_ensemble_mètres'], i['dépassement_chargement_arrière_mètres'], i['largeur_ensemble_mètres']) < 0:
        return None
    # Articulé chargé supposé transporter un véhicule de plus de 3,5 t.
    if i['articulé_remorquage'] and i['chargé']:
        longueur = i['longueur_ensemble_mètres'] <= 20 and i['dépassement_chargement_arrière_mètres'] <= 3
    elif i['ensemble_remorquage']:
        longueur = i['longueur_ensemble_mètres'] <= (36 if i['ensemble_bus_articulé_plusieurs_sections'] else 30)
    else:
        longueur = not i['articulé_remorquage'] or i['longueur_ensemble_mètres'] <= Fraction(33, 2)
    
    return {
        'longueur_remorquage_conforme': longueur,
        'largeur_remorquage_conforme': not (i['ensemble_remorquage'] or i['articulé_remorquage']) or i['largeur_ensemble_mètres'] <= Fraction(16, 5),
    }


def r_r312_22(i):
    infraction = i['dépasse_aplomb_avant'] or i['traîne_sol_arrière'] or (i['transport_véhicules_spécialisé'] and i['support_saille_arrière'])
    
    return {
        'infraction_avant_arrière': infraction,
        'sanction_troisième_classe': infraction,
    }


def r_r313_12(i):
    obligation = i['véhicule_moteur_ou_remorque'] and (not i['véhicule_incendie_ou_armée'] or i['appréciation_compatibilité_technique'])
    infraction = obligation and not i['dispositif_capable_lisibilité_20_m']
    
    return {
        'obligation_éclairage_plaque': obligation,
        'infraction_éclairage_plaque': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r313_22(i):
    return {
        'projecteur_travail_permis': i['agricole_ou_tp'],
        'contravention_quatrième_classe': i['projecteur_travail_installé'] and i['projecteur_allumé_voie_publique'] and not i['usage_travail_de_nuit'],
    }


def r_r313_28(i):
    return {
        'feux_spéciaux_permis': i['véhicule_progression_lente_ou_encombrant'] and i['figurant_liste_ministérielle'],
    }


def r_r313_32_1(i):
    if i['poids_total_autorisé_t'] < 0:
        return None
    obligation = i['poids_total_autorisé_t'] > Fraction(7, 2) and not (i['agricole_ou_forestier'] or i['engin_hivernal_ou_intervention_autoroute'])
    infraction = obligation and not i['signalisation_angles_morts_présente']
    
    return {
        'obligation_angles_morts': obligation,
        'infraction_angles_morts': infraction,
        'contravention_quatrième_classe': infraction,
    }


def r_r314_7(i):
    if i['vitesse_construction_km_h'] < 0:
        return None
    special = i['vitesse_construction_km_h'] <= 25
    
    return {
        'engin_spécial': special,
        'contravention_quatrième_classe': special and i['muni_pneumatiques'] and i['pneumatiques_non_conformes_arrêté'],
        'contravention_troisième_classe': special and i['muni_bandages_métalliques'] and i['bandages_métalliques_non_conformes_arrêté'],
    }


def r_r316_3(i):
    if not 0 <= i['transmission_lumiere_pourcent'] <= 100:
        return None
    # L’entrée sur l’opération couvre la réduction des caractéristiques protégées.
    operation = i['operation_realisee_sur_vitre'] and i['appreciation_operation_reduit_securite']
    
    return {
        'violation_transparence': i['vitre_avant_ou_pare_brise'] and (i['transmission_lumiere_pourcent'] < 70 or i['arrete_transparence_viole']),
        'operation_interdite': operation,
        'infraction_vitre': i['appreciation_vitre_non_conforme_securite'] or operation or i['arrete_non_transparence_viole'],
    }


def r_r317_21(i):
    return {
        'infraction_remorquage': (i['vehicule_panne_ou_accidente'] or i['vehicule_specialise_remorquage']) and not i['remorquage_conforme_arrete'],
    }


def r_r318_2(i):
    return {
        'vignette_requise': i['categorie_m_n_l'] and i['appreciation_vignette_necessaire'],
        'infraction_certificat': (i['proprietaire'] or i['locataire_contrat_long_ou_creditbail']) and i['certificat_appose_non_conforme'],
    }


def r_r321_18(i):
    reception = i['carrosserie_sur_chassis_receptionne'] and i['categorie_arrete_nouvelle_reception']
    # La sortie de manquement suppose la mise en circulation.
    
    return {
        'nouvelle_reception_requise': reception,
        'manquement_mise_en_circulation': reception and not i['nouvelle_reception_faite'],
    }


def r_r321_26(i):
    return {
        'rejet_immatriculation': i['appreciation_risque_grave'] and i['vehicule_demande_immatriculation'],
        'interdiction_vente_applicable': i['appreciation_risque_grave'] and i['interdiction_vente_decidee'],
        'decision_notifiee_regulierement': i['decision_motivee'] and i['notification_constructeur_voies_recours'],
    }


def r_r322_9(i):
    remise = i['justificatif_remis'] if i['certificat_absent'] else i['certificat_remis'] and i['mention_destruction_et_signature']
    
    return {
        'remise_conforme': remise,
        'immatriculation_annulee': i['declaration_centre_vhu_electronique'],
        'infraction_centre_vhu': not (i['declaration_centre_vhu_electronique'] and i['certificat_destruction_delivre']),
    }


def r_r323_24(i):
    def anniversaire(jour):
        annee = jour.year + 1
        dernier = calendar.monthrange(annee, jour.month)[1]
        return datetime.date(annee, jour.month, min(jour.day, dernier))
    
    if i['moins_de_dix_places_transport_public'] and i['jour_debut_transport_public'] < i['jour_premiere_mise_en_circulation']:
        return None
    echeance = anniversaire(i['jour_premiere_mise_en_circulation'])
    initial = i['jour_premiere_mise_en_circulation'] <= i['jour_controle'] <= echeance
    if i['jour_debut_transport_public'] > echeance:
        initial = i['jour_premiere_mise_en_circulation'] <= i['jour_controle'] < i['jour_debut_transport_public']
    
    return {
        'soumis_article': i['moins_de_dix_places_transport_public'],
        'controle_initial_dans_delai': i['moins_de_dix_places_transport_public'] and initial,
        'controle_annuel_dans_delai': i['moins_de_dix_places_transport_public'] and i['jour_dernier_controle'] <= i['jour_prochain_controle'] <= anniversaire(i['jour_dernier_controle']),
    }


def r_r325_3(i):
    ordinaires = i['necessite_faire_cesser_sans_delai'] and (i['opj_apja_garde_champetre'] or i['inspecteur_transports_douane_inspection_travail'])
    # Les entrées voirie et environnement supposent les conditions de leur renvoi.
    
    return {
        'immobilisation_prescriptible': ordinaires or i['agent_voirie_r130_5'] or i['agent_verbalisateur_environnement'] or i['immobilisation_douane_283_bis'],
    }


def r_r325_24(i):
    return {
        'agrement_gardien_valide': i['consultation_commission_faite'] and not i['activite_destruction_ou_retraitement'] and i['fourriere_cloturee'] and i['installations_conformes_environnement'],
        'retrait_conforme': not i['decision_retrait_agrement'] or (i['consultation_commission_faite'] and i['personne_entendue_si_retrait']),
    }


def r_r325_45(i):
    if min(i['jours_entre_demande_et_retrait'], i['mois_entre_demande_et_certificat']) < 0:
        return None
    
    return {
        'retrait_dans_quinze_jours': i['jours_entre_demande_et_retrait'] <= 15,
        'certificat_dans_trois_mois': i['mois_entre_demande_et_certificat'] <= 3,
        'frais_garde_facturables': (i['chantier_clôturé'] or i['chantier_gardé_jour_et_nuit']) and not i['véhicule_hors_d_usage'],
        'récupération_accessoires_permise': i['en_démolition'],
        'matières_disponibles': i['destruction_complète_par_entreprise'],
    }


def r_r329_16(i):
    return {
        'pv_régulier': not i['constat_en_ligne'] or (i['pv_établi'] and i['identité_agent_mentionnée'] and (not i['identité_d_emprunt_utilisée'] or i['identité_d_emprunt_mentionnée']) and i['date_heure_contrôle_mentionnée'] and i['modalités_connexion_mentionnées']),
    }


def r_r330_7(i):
    # La licence vaut agrément une fois délivrée. La demande sert de scénario.
    
    return {
        'vaut_agrement_l330_5': i['licence_demandee_au_ministere'],
        'licence_statistique': i['licence_demandee_au_ministere'] and i['finalite_statistique'],
        'licence_commerciale': i['licence_demandee_au_ministere'] and i['finalite_commerciale'],
        'licence_technique': i['licence_demandee_au_ministere'] and i['finalite_technique'],
    }


def r_r344_4(i):
    if min(i['frais_demandes'], i['plafond_frais_local'], i['jours_depuis_mise_en_fourriere_reclamation'], i['jours_ouvrables_avant_notification'], i['jours_ouvrables_decision_procureur']) < 0:
        return None
    applicable = not i['vehicule_militaire']
    conforme_ii = not i['vehicule_vole_ou_identification_impossible_ou_fausses_plaques'] or i['opj_police_ou_gendarmerie'] or i['accord_prealable_expres']
    esthetique = applicable and i['infraction_reglement_esthetique'] and conforme_ii
    prescriptible = applicable and conforme_ii and ((i['cas_prevu_code_ou_suite_immobilisation'] and (i['opj_police_ou_gendarmerie'] or i['apj_chef_police_municipale'])) or i['infraction_reglement_esthetique'])
    commence = applicable and ((i['transfert_par_vehicule_enlevement'] and i['deux_roues_quittent_sol']) or i['deplacement_vers_fourriere_commence'])
    frais_fourriere = applicable and commence
    frais_prealables = applicable and not commence and i['vehicule_enlevement_rendu_sur_les_lieux']
    indemnisation = applicable and not i['stipulation_contractuelle'] and (i['proprietaire_inconnu_ou_insolvable'] or i['procedure_annulee'])
    reprise = applicable and not i['deplacement_vers_fourriere_commence'] and i['frais_operations_payes_ou_engagement_ecrit'] and i['engagement_remise_usage_normal']
    # Une contre-expertise est supposée réalisée pour les deux sorties de frais.
    special = i['vehicule_vole_retrouve'] or i['proprietaire_et_assureur_inconnus']
    mainlevee_ordinaire = applicable and i['demande_proprietaire'] and not special
    
    return {
        'mise_en_fourriere_prescriptible': prescriptible,
        'prescription_conforme_r325_14_ii': applicable and conforme_ii,
        'fourriere_esthetique_par_administration': esthetique,
        'commencement_execution': commence,
        'proprietaire_rembourse_frais_fourriere': frais_fourriere,
        'proprietaire_rembourse_operations_prealables': frais_prealables,
        'autorite_indemnise_frais': indemnisation,
        'frais_dans_plafond_local': applicable and i['frais_demandes'] <= i['plafond_frais_local'],
        'restitution_sans_expertise': applicable and i['jours_depuis_mise_en_fourriere_reclamation'] <= 3,
        'reprise_autorisee_avant_transfert': reprise,
        'notification_delai_conforme': applicable and i['jours_ouvrables_avant_notification'] <= 5,
        'delai_mise_en_demeure_jours': (10 if i['valeur_inferieure_seuil_gouvernement'] and i['hors_etat_circuler_expert'] else 45) if applicable else 0,
        'contravention_certificat_4e_classe': applicable and i['notifie_avec_injonction_certificat'] and not i['certificat_restitue_immediatement'],
        'frais_expertise_a_charge_proprietaire': applicable and i['contre_expertise_confirme_expertise_initiale'],
        'frais_expertise_a_charge_fourriere': applicable and not i['contre_expertise_confirme_expertise_initiale'],
        'delai_procureur_conforme': applicable and i['jours_ouvrables_decision_procureur'] <= 5,
        'mainlevee_categorie_1_sur_demande': mainlevee_ordinaire and i['categorie_1_restituable'],
        'mainlevee_categorie_2_3_conditionnelle': mainlevee_ordinaire and (i['categorie_2_travaux'] or i['categorie_3_hors_etat']) and (i['facture_reparations_fournie'] or i['recepisse_controle_technique']),
        'mainlevee_vehicule_vole_ou_inconnu': applicable and special and i['accord_prealable_expres'],
        'opposition_sortie_provisoire_interdite': applicable and i['demande_sortie_provisoire_reparation'],
        'remise_domaines_ou_destruction_interdite': applicable and not i['mainlevee_prononcee'],
        'restitution_vehicule_autorisee': applicable and i['autorisation_definitive_sortie'] and i['frais_acquittes'],
        'fourriere_applicable': applicable,
    }


def r_r433_18(i):
    if min(i['age_ans'], i['annees_depuis_reference_stage']) < 0:
        return None
    etabli = i['ressortissant_eee'] and i['pieces_qualification_fournies']
    temporaire = i['ressortissant_eee'] and i['prestation_temporaire_etablie_ailleurs'] and (i['reglementee_etat_origine'] or i['activite_2_ans_sur_10']) and (not i['premiere_prestation_france'] or i['declaration_faite'])
    dispense = i['ancien_police_gendarmerie'] and i['escorte_5_ans'] and i['attestation_exercice']
    actif = i['conducteur_protection'] or i['conducteur_guidage']
    # Après le premier stage, le délai fourni court depuis le dernier stage.
    delai_stage = 2 if i['categorie_iv'] and not i['premier_stage_fait'] else 5
    
    return {
        'acces_formation_protection': i['permis_b_probatoire_expire'],
        'acces_formation_guidage': i['age_ans'] >= 21 and i['permis_a_et_b_probatoire_expire'] and i['attestation_premiers_secours'],
        'dispense_formation_initiale': dispense,
        'activite_conduite_autorisee': actif and (i['formation_initiale_faite'] or dispense or etabli or temporaire),
        'etablissement_ue_reconnu': etabli,
        'prestation_temporaire_autorisee': temporaire,
        'manquement_declaration_prestation': i['ressortissant_eee'] and i['prestation_temporaire_etablie_ailleurs'] and i['premiere_prestation_france'] and not i['declaration_faite'],
        'stage_en_retard': actif and i['annees_depuis_reference_stage'] > delai_stage,
    }
