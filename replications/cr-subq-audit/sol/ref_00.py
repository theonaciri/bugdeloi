import calendar
import datetime
from fractions import Fraction


def r_l110_1(i):
    terrestre_avec_moteur_propulsion = i['terrestre_avec_moteur_propulsion']
    circule_par_moyens_propres_sur_route = i['circule_par_moyens_propres_sur_route']
    se_deplace_sur_rails = i['se_deplace_sur_rails']
    destine_etre_attele_a_un_vehicule = i['destine_etre_attele_a_un_vehicule']
    return {
        'vehicule_a_moteur': terrestre_avec_moteur_propulsion and circule_par_moyens_propres_sur_route and not se_deplace_sur_rails,
        'remorque': destine_etre_attele_a_un_vehicule,
    }


def r_l130_7(i):
    agent_competent_l130_4 = i['agent_competent_l130_4']
    deja_assermente = i['deja_assermente']
    agent_exploitant_autoroute = i['agent_exploitant_autoroute']
    return {
        'serment_requis': agent_competent_l130_4 and not deja_assermente,
        'assermentation_valide_sur_reseau': deja_assermente and agent_exploitant_autoroute,
    }


def r_l143_2(i):
    agent_commune_surveillance_voie = i['agent_commune_surveillance_voie']
    infraction_stationnement = i['infraction_stationnement']
    stationnement_dangereux = i['stationnement_dangereux']
    infraction_certificat_assurance = i['infraction_certificat_assurance']
    return {
        'competence_constat_nc': agent_commune_surveillance_voie and ((infraction_stationnement and not stationnement_dangereux) or infraction_certificat_assurance),
    }


def r_l212_1(i):
    # Le statut UE établi tient lieu de contexte de prestation temporaire.
    enseigne_a_titre_onereux = i['enseigne_a_titre_onereux']
    anime_un_stage = i['anime_un_stage']
    autorisation_administrative = i['autorisation_administrative']
    ressortissant_ue_etabli = i['ressortissant_ue_etabli']
    reglementee_dans_etat_origine = i['reglementee_dans_etat_origine']
    experience_dix_ans = i['experience_dix_ans']
    premiere_prestation = i['premiere_prestation']
    declaration_faite = i['declaration_faite']
    appréciation_qualifications_verifiees = i['appréciation_qualifications_verifiees']
    pleinement_qualifie_origine = i['pleinement_qualifie_origine']
    activite_distincte_autonome = i['activite_distincte_autonome']
    appréciation_differences_importantes = i['appréciation_differences_importantes']
    appréciation_refus_raisons_imperieuses = i['appréciation_refus_raisons_imperieuses']
    prestation = ressortissant_ue_etabli and (reglementee_dans_etat_origine or experience_dix_ans) and (not premiere_prestation or (declaration_faite and appréciation_qualifications_verifiees))
    return {
        'exercice_licite': not (enseigne_a_titre_onereux or anime_un_stage) or autorisation_administrative or prestation,
        'acces_partiel_possible': ressortissant_ue_etabli and pleinement_qualifie_origine and activite_distincte_autonome and appréciation_differences_importantes and not appréciation_refus_raisons_imperieuses,
    }


def r_l224_11(i):
    reglement_prevoit_interdiction = i['reglement_prevoit_interdiction']
    personne_physique = i['personne_physique']
    return {
        'interdiction_delivrance_possible': reglement_prevoit_interdiction and personne_physique,
    }


def r_l224_18(i):
    fausse_declaration_obtention_ou_tentative = i['fausse_declaration_obtention_ou_tentative']
    return {
        'infraction': fausse_declaration_obtention_ou_tentative,
        'emprisonnement_en_mois': 24 if fausse_declaration_obtention_ou_tentative else 0,
        'amende': Fraction(4500 if fausse_declaration_obtention_ou_tentative else 0),
        'peines_complementaires_eligibles': fausse_declaration_obtention_ou_tentative,
        'reduction_moitie_points': fausse_declaration_obtention_ou_tentative,
    }


def r_l225_7(i):
    prise_nom_autre_personne = i['prise_nom_autre_personne']
    circonstances_enregistrement_au_nom_autre = i['circonstances_enregistrement_au_nom_autre']
    return {
        'infraction_usurpation': prise_nom_autre_personne and circonstances_enregistrement_au_nom_autre,
    }


def r_l233_1_2(i):
    recidive = i['recidive']
    condamne_proprietaire = i['condamne_proprietaire']
    condamne_libre_disposition = i['condamne_libre_disposition']
    proprietaire_tiers_mis_en_mesure = i['proprietaire_tiers_mis_en_mesure']
    proprietaire_tiers_de_bonne_foi = i['proprietaire_tiers_de_bonne_foi']
    decision_motivee_ne_pas_prononcer = i['decision_motivee_ne_pas_prononcer']
    delit_l233_1 = i['delit_l233_1']
    delit_l233_1_1_i = i['delit_l233_1_1_i']
    confiscable = condamne_proprietaire or (condamne_libre_disposition and proprietaire_tiers_mis_en_mesure and not proprietaire_tiers_de_bonne_foi)
    plafond = (10 if delit_l233_1_1_i else 3 if delit_l233_1 else 0) if recidive else 0
    return {
        'confiscation_obligatoire': recidive and delit_l233_1 and confiscable and not decision_motivee_ne_pas_prononcer,
        'annulation_permis': plafond > 0,
        'plafond_interdiction_ans': plafond,
    }


def r_l235_3(i):
    refus_verification_stupefiants = i['refus_verification_stupefiants']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    return {
        'delit': refus_verification_stupefiants,
        'emprisonnement_ans': 3 if refus_verification_stupefiants else 0,
        'amende': Fraction(9000 if refus_verification_stupefiants else 0),
        'suspension_plafond_ans': 3 if refus_verification_stupefiants else 0,
        'suspension_sans_sursis': refus_verification_stupefiants,
        'annulation_permis_plafond_ans': 3 if refus_verification_stupefiants else 0,
        'interdiction_vehicules_plafond_ans': 5 if refus_verification_stupefiants else 0,
        'stages_encourus': refus_verification_stupefiants,
        'confiscation_encourue': refus_verification_stupefiants and est_proprietaire_vehicule,
        'reduction_points_moitie': refus_verification_stupefiants,
    }


def r_l317_1(i):
    vehicule_soumis_limitation_construction = i['vehicule_soumis_limitation_construction']
    non_respect_obligation_limitation = i['non_respect_obligation_limitation']
    modification_dispositif_pour_depassement = i['modification_dispositif_pour_depassement']
    responsable_exploitation = i['responsable_exploitation']
    prepose_fait_personnel = i['prepose_fait_personnel']
    limitation_suspension_hors_activite_pro = i['limitation_suspension_hors_activite_pro']
    delit = vehicule_soumis_limitation_construction and (non_respect_obligation_limitation or modification_dispositif_pour_depassement) and (responsable_exploitation or prepose_fait_personnel)
    return {
        'delit': delit,
        'emprisonnement_ans': int(delit),
        'amende': Fraction(30000 if delit else 0),
        'suspension_plafond_ans': 3 if delit else 0,
        'suspension_limitee_hors_activite_pro': delit and limitation_suspension_hors_activite_pro,
        'immobilisation_jusqu_a_conformite': delit,
    }


def r_l319_3(i):
    # La défaillance grave déclenche immédiatement la manœuvre.
    conducteur_informe_capacite_controle = i['conducteur_informe_capacite_controle']
    decision_activation_conducteur = i['decision_activation_conducteur']
    etat_fonctionnement_insuffisant = i['etat_fonctionnement_insuffisant']
    conditions_utilisation_plus_remplies = i['conditions_utilisation_plus_remplies']
    anticipe_conditions_non_remplies = i['anticipe_conditions_non_remplies']
    reprise_en_main_effectuee = i['reprise_en_main_effectuee']
    fin_periode_transition = i['fin_periode_transition']
    defaillance_grave = i['defaillance_grave']
    perte = etat_fonctionnement_insuffisant or conditions_utilisation_plus_remplies or anticipe_conditions_non_remplies
    return {
        'activation_autorisee': conducteur_informe_capacite_controle and decision_activation_conducteur,
        'perte_controle_declenchee': perte,
        'alerte_conducteur_requise': perte,
        'demande_reprise_en_main_requise': perte,
        'manoeuvre_risque_minimal_requise': defaillance_grave or (perte and fin_periode_transition and not reprise_en_main_effectuee),
    }


def r_l325_1(i):
    circulation_ou_stationnement_infraction = i['circulation_ou_stationnement_infraction']
    appréciation_compromission_interets = i['appréciation_compromission_interets']
    autorite_maire_ou_opj = i['autorite_maire_ou_opj']
    vehicule_sur_voie_publique_degrade = i['vehicule_sur_voie_publique_degrade']
    prive_elements_sans_reparation_immediate = i['prive_elements_sans_reparation_immediate']
    agent_habilite_champ_competence = i['agent_habilite_champ_competence']
    infraction = circulation_ou_stationnement_infraction and appréciation_compromission_interets
    epave = vehicule_sur_voie_publique_degrade and prive_elements_sans_reparation_immediate
    return {
        'immobilisation_possible': infraction and autorite_maire_ou_opj,
        'immobilisation_epave_possible': epave and autorite_maire_ou_opj,
        'immobilisation_par_agent': (agent_habilite_champ_competence and (infraction or epave)),
    }


def r_l326_8(i):
    usage_sans_droit_qualite = i['usage_sans_droit_qualite']
    pretend_qualite = i['pretend_qualite']
    exercice_temporaire_non_conforme = i['exercice_temporaire_non_conforme']
    return {
        'delit_usurpation_expert': usage_sans_droit_qualite or pretend_qualite or exercice_temporaire_non_conforme,
    }


def r_l329_3(i):
    non_conformite_constatee = i['non_conformite_constatee']
    mesures_correctives_mises_en_oeuvre = i['mesures_correctives_mises_en_oeuvre']
    return {
        'mesure_corrective_imposable': non_conformite_constatee,
        'sanction_imposable': non_conformite_constatee and not mesures_correctives_mises_en_oeuvre,
    }


def r_l329_9(i):
    constatation_par_procès_verbal = i['constatation_par_procès_verbal']
    preuve_contraire_rapportée = i['preuve_contraire_rapportée']
    return {
        'constatation_retenue': constatation_par_procès_verbal and not preuve_contraire_rapportée,
    }


def r_l329_24(i):
    # L'interface ne prévoit pas la signification par huissier.
    lieu_ou_moyen_professionnel = i['lieu_ou_moyen_professionnel']
    ordonnance_jld = i['ordonnance_jld']
    occupant_present = i['occupant_present']
    notifiee_sur_place = i['notifiee_sur_place']
    notifiee_lrar_apres = i['notifiee_lrar_apres']
    deux_temoins_independants = i['deux_temoins_independants']
    jours_depuis_notification = i['jours_depuis_notification']
    if jours_depuis_notification < 0:
        return None
    return {
        'visite_licite': lieu_ou_moyen_professionnel and ordonnance_jld and (occupant_present or deux_temoins_independants),
        'notification_conforme': ordonnance_jld and (notifiee_sur_place if occupant_present else notifiee_lrar_apres),
        'visite_sans_occupant_valide': lieu_ou_moyen_professionnel and ordonnance_jld and not occupant_present and deux_temoins_independants,
        'appel_dans_delai': ordonnance_jld and jours_depuis_notification <= 10,
    }


def r_l431_1(i):
    deux_roues_motorisé = i['deux_roues_motorisé']
    conducteur_sans_casque_ou_équipement = i['conducteur_sans_casque_ou_équipement']
    cessation_de_l_infraction_justifiée = i['cessation_de_l_infraction_justifiée']
    heures_depuis_immobilisation = i['heures_depuis_immobilisation']
    if heures_depuis_immobilisation < 0:
        return None
    possible = deux_roues_motorisé and conducteur_sans_casque_ou_équipement
    return {
        'immobilisation_possible': possible,
        'fourrière_possible_après_48_heures': possible and not cessation_de_l_infraction_justifiée and heures_depuis_immobilisation >= 48,
    }


def r_r110_1(i):
    voie_ouverte_à_la_circulation_publique = i['voie_ouverte_à_la_circulation_publique']
    voie_non_ouverte = i['voie_non_ouverte']
    disposition_du_code_prévoit_l_usage = i['disposition_du_code_prévoit_l_usage']
    return {
        'usage_régi_par_le_code': voie_ouverte_à_la_circulation_publique or (voie_non_ouverte and disposition_du_code_prévoit_l_usage),
    }


def r_r121_3(i):
    employeur = i['employeur']
    instruction_incompatible_avec_limites_de_poids = i['instruction_incompatible_avec_limites_de_poids']
    instruction_donnée_directement_ou_indirectement = i['instruction_donnée_directement_ou_indirectement']
    return {
        'contravention_5e_classe_encourue': employeur and instruction_incompatible_avec_limites_de_poids and instruction_donnée_directement_ou_indirectement,
    }


def r_r130_1_2(i):
    opj_adjoint_art_21_1_quater = i['opj_adjoint_art_21_1_quater']
    infraction_commise_dans_paris = i['infraction_commise_dans_paris']
    contravention_exclue_de_la_liste_r130_1_2 = i['contravention_exclue_de_la_liste_r130_1_2']
    return {
        'constat_par_opj_adjoint_paris_admis': opj_adjoint_art_21_1_quater and infraction_commise_dans_paris and not contravention_exclue_de_la_liste_r130_1_2,
    }


def r_r130_4(i):
    # L'entrée commune aux 3° et 4° ne distingue pas la compétence assurance réservée au 3°.
    agent_3_ou_4 = i['agent_3_ou_4']
    agent_5 = i['agent_5']
    agent_10 = i['agent_10']
    agent_12 = i['agent_12']
    agent_15 = i['agent_15']
    stationnement_hors_R417_9 = i['stationnement_hors_R417_9']
    dans_enceinte_portuaire = i['dans_enceinte_portuaire']
    dans_emprise_aerodrome = i['dans_emprise_aerodrome']
    sur_propriete_surveillee = i['sur_propriete_surveillee']
    infraction_R211_21_5_assurances = i['infraction_R211_21_5_assurances']
    infraction_R321_4_R323_16_R323_19 = i['infraction_R321_4_R323_16_R323_19']
    infraction_R412_7_R413_17_R419_1 = i['infraction_R412_7_R413_17_R419_1']
    propriete = agent_15 and sur_propriete_surveillee
    return {
        'peut_constater_stationnement': stationnement_hors_R417_9 and (agent_3_ou_4 or (agent_5 and dans_enceinte_portuaire) or (agent_10 and dans_emprise_aerodrome) or propriete),
        'peut_constater_assurance': agent_3_ou_4 and infraction_R211_21_5_assurances,
        'peut_constater_autres': (agent_12 and infraction_R321_4_R323_16_R323_19) or (propriete and infraction_R412_7_R413_17_R419_1),
    }


def r_r211_6(i):
    enseigne_conduite = i['enseigne_conduite']
    contrevient_arrete_conjoint = i['contrevient_arrete_conjoint']
    return {
        'contravention_2e_classe': enseigne_conduite and contrevient_arrete_conjoint,
    }


def r_r212_4_1(i):
    conditions_R212_2_I_remplies = i['conditions_R212_2_I_remplies']
    conditions_R212_2_II_remplies = i['conditions_R212_2_II_remplies']
    condamnation_motif_R212_4 = i['condamnation_motif_R212_4']
    attestation_formation_continue = i['attestation_formation_continue']
    return {
        'renouvellement_enseignant': conditions_R212_2_I_remplies and not condamnation_motif_R212_4,
        'renouvellement_animateur': conditions_R212_2_II_remplies and not condamnation_motif_R212_4 and attestation_formation_continue,
    }


def r_r213_2_2(i):
    qualification_reconnue = i['qualification_reconnue']
    appréciation_doute_serieux_francais = i['appréciation_doute_serieux_francais']
    return {
        'controle_prefectoral_autorise': qualification_reconnue and appréciation_doute_serieux_francais,
    }


def r_r_221_2(i):
    préfet_a_autorisé_le_sous_préfet = i['préfet_a_autorisé_le_sous_préfet']
    personne_non_domiciliée_dans_arrondissement = i['personne_non_domiciliée_dans_arrondissement']
    appréciation_amélioration_sensible_du_service = i['appréciation_amélioration_sensible_du_service']
    return {
        'délivrance_dérogatoire_admise': préfet_a_autorisé_le_sous_préfet and personne_non_domiciliée_dans_arrondissement and appréciation_amélioration_sensible_du_service,
    }


def r_r221_3_2(i):
    session_specialisee = i['session_specialisee']
    seuils_minimaux_arrete_respectes = i['seuils_minimaux_arrete_respectes']
    recours_traduction = i['recours_traduction']
    duree_epreuve_minutes = i['duree_epreuve_minutes']
    nombre_candidats = i['nombre_candidats']
    if min(duree_epreuve_minutes, nombre_candidats) < 0:
        return None
    traduction = session_specialisee and recours_traduction
    duree = not traduction or duree_epreuve_minutes == 90
    effectif = not traduction or nombre_candidats <= 10
    return {
        'frequence_conforme': not session_specialisee or seuils_minimaux_arrete_respectes,
        'duree_conforme': duree,
        'effectif_conforme': effectif,
        'conforme_session_specialisee': session_specialisee and seuils_minimaux_arrete_respectes and duree and effectif,
    }


def r_r221_3_16(i):
    # Autorité territoriale pour les mesures de site et préfet de police à Paris.
    manquement_obligation_site = i['manquement_obligation_site']
    manquement_grave_ou_repete = i['manquement_grave_ou_repete']
    observations_offertes = i['observations_offertes']
    delai_observations_jours_ouvrables = i['delai_observations_jours_ouvrables']
    duree_suspension_mois = i['duree_suspension_mois']
    manquement_couverture = i['manquement_couverture']
    site_hors_territoire_defaillant = i['site_hors_territoire_defaillant']
    places_sites_suspendus = i['places_sites_suspendus']
    deficit_places_territoires = i['deficit_places_territoires']
    suspension_cree_manquement_couverture = i['suspension_cree_manquement_couverture']
    dans_paris = i['dans_paris']
    if min(delai_observations_jours_ouvrables, duree_suspension_mois, places_sites_suspendus, deficit_places_territoires) < 0:
        return None
    contradictoire = observations_offertes and delai_observations_jours_ouvrables >= 8
    return {
        'suspension_site_valide': manquement_obligation_site and contradictoire and duree_suspension_mois <= 6,
        'retrait_site_valide': manquement_grave_ou_repete and contradictoire,
        'suspension_couverture_valide': manquement_couverture and observations_offertes and duree_suspension_mois <= 6 and site_hors_territoire_defaillant and places_sites_suspendus <= 2 * deficit_places_territoires and not suspension_cree_manquement_couverture,
        'autorite_prefet_territorial': not manquement_couverture or dans_paris,
    }


def r_r221_20(i):
    conducteur_attache_exploitation = i['conducteur_attache_exploitation']
    vehicule_appartient_exploitation = i['vehicule_appartient_exploitation']
    age = i['age']
    machine_automotrice_large_ou_remorque_large = i['machine_automotrice_large_ou_remorque_large']
    tracteur_plusieurs_remorques = i['tracteur_plusieurs_remorques']
    remorque_transportant_personnel = i['remorque_transportant_personnel']
    if age < 0:
        return None
    minimum = 18 if vehicule_appartient_exploitation and (machine_automotrice_large_ou_remorque_large or tracteur_plusieurs_remorques or remorque_transportant_personnel) else 16 if vehicule_appartient_exploitation else 0
    return {
        'chapitre_permis_inapplicable': conducteur_attache_exploitation,
        'age_minimale_ans': minimum,
        'infraction_age_agricole': age < minimum,
    }


def r_r224_15(i):
    domicile_connu = i['domicile_connu']
    domicile_quitte = i['domicile_quitte']
    return {
        'notification_au_maire_admise': not domicile_connu or domicile_quitte,
    }


def r_r224_2(i):
    avis_de_retention_etabli = i['avis_de_retention_etabli']
    service_restitution_indique = i['service_restitution_indique']
    return {
        'avis_contenu_conforme': avis_de_retention_etabli and service_restitution_indique,
    }


def r_r224_21(i):
    annule_ou_invalide = i['annule_ou_invalide']
    duree_suspension_mois = i['duree_suspension_mois']
    avis_medical_produit = i['avis_medical_produit']
    avis_par_medecin_agree_ou_commission = i['avis_par_medecin_agree_ou_commission']
    examen_psychotechnique_avant_avis = i['examen_psychotechnique_avant_avis']
    if duree_suspension_mois < 0:
        return None
    return {
        'dossier_medical_conforme': not (annule_ou_invalide or duree_suspension_mois >= 6) or (avis_medical_produit and avis_par_medecin_agree_ou_commission and examen_psychotechnique_avant_avis),
    }


def r_r226_2(i):
    medecin_traitant_du_candidat = i['medecin_traitant_du_candidat']
    invalide_ou_annule = i['invalide_ou_annule']
    duree_mesure_mois = i['duree_mesure_mois']
    avis_par_commission = i['avis_par_commission']
    avis_transmis_prefet_par_commission = i['avis_transmis_prefet_par_commission']
    pris_en_charge_assurance_maladie = i['pris_en_charge_assurance_maladie']
    if duree_mesure_mois < 0:
        return None
    return {
        'medecin_habilite_controle': not medecin_traitant_du_candidat,
        'psychotechnique_requis': invalide_ou_annule or duree_mesure_mois >= 6,
        'transmission_avis_commission_conforme': not avis_par_commission or avis_transmis_prefet_par_commission,
        'non_prise_en_charge_assurance_maladie': not pris_en_charge_assurance_maladie,
    }


def r_r235_12(i):
    examen_clinique = i['examen_clinique']
    prélèvement_biologique = i['prélèvement_biologique']
    au_titre_R235_6 = i['au_titre_R235_6']
    au_titre_R3354_CSP = i['au_titre_R3354_CSP']
    return {
        'acte_unique_appliqué': examen_clinique and prélèvement_biologique and au_titre_R235_6 and au_titre_R3354_CSP,
    }


def r_r312_1(i):
    poids_tracteur_tonnes = i['poids_tracteur_tonnes']
    poids_remorque_tonnes = i['poids_remorque_tonnes']
    if min(poids_tracteur_tonnes, poids_remorque_tonnes) < 0:
        return None
    return {
        'poids_total_roulant_tonnes': poids_tracteur_tonnes + poids_remorque_tonnes,
    }


def r_r312_10(i):
    largeur_totale_mètres = i['largeur_totale_mètres']
    traction_animale_carrosserie_ne_surplombe_pas_roues = i['traction_animale_carrosserie_ne_surplombe_pas_roues']
    cyclomoteur_deux_roues = i['cyclomoteur_deux_roues']
    quadricycle_léger_ou_lourd_L6eB_L7eC = i['quadricycle_léger_ou_lourd_L6eB_L7eC']
    motocyclette_tricycle_quadricycle_motorisé = i['motocyclette_tricycle_quadricycle_motorisé']
    engin_déplacement_personnel_motorisé = i['engin_déplacement_personnel_motorisé']
    superstructure_température_dirigée = i['superstructure_température_dirigée']
    hors_machines_agricoles = i['hors_machines_agricoles']
    dépassement_autorisé_par_arrêté = i['dépassement_autorisé_par_arrêté']
    if largeur_totale_mètres < 0:
        return None
    limite = (Fraction(9, 10) if engin_déplacement_personnel_motorisé else 1 if cyclomoteur_deux_roues else Fraction(3, 2) if quadricycle_léger_ou_lourd_L6eB_L7eC else 2 if motocyclette_tricycle_quadricycle_motorisé else Fraction(59, 20) if traction_animale_carrosserie_ne_surplombe_pas_roues else Fraction(13, 5) if superstructure_température_dirigée else Fraction(51, 20))
    exces = hors_machines_agricoles and not dépassement_autorisé_par_arrêté and largeur_totale_mètres > limite
    return {
        'largeur_excessive': exces,
        'amende_cinquième_classe': exces and largeur_totale_mètres > limite * Fraction(6, 5),
    }


def r_r312_25(i):
    véhicule_armées_ou_secours = i['véhicule_armées_ou_secours']
    appréciation_compatibilité_technique = i['appréciation_compatibilité_technique']
    return {
        'section_applicable': not véhicule_armées_ou_secours or appréciation_compatibilité_technique,
    }


def r_r313_13(i):
    # La circulation sans éclairage représente les conditions de visibilité visées.
    machine_automotrice = i['machine_automotrice']
    largeur_automotrice_m = i['largeur_automotrice_m']
    remorqué_agricole_ou_tp = i['remorqué_agricole_ou_tp']
    largeur_remorqué_m = i['largeur_remorqué_m']
    tracteur_feux_spéciaux_progression_lente = i['tracteur_feux_spéciaux_progression_lente']
    panneau_d_présent = i['panneau_d_présent']
    éclairage_panneau_d_fonctionne = i['éclairage_panneau_d_fonctionne']
    panneau_d_visible_arrière = i['panneau_d_visible_arrière']
    réfléchissants_d_présents = i['réfléchissants_d_présents']
    circulation_sans_éclairage_panneau = i['circulation_sans_éclairage_panneau']
    if min(largeur_automotrice_m, largeur_remorqué_m) < 0:
        return None
    limite = Fraction(51, 20)
    remorque = remorqué_agricole_ou_tp and largeur_remorqué_m > limite and not tracteur_feux_spéciaux_progression_lente
    obligation = (machine_automotrice and largeur_automotrice_m > limite) or remorque
    installation = obligation and (not panneau_d_présent or (remorque and not panneau_d_visible_arrière and not réfléchissants_d_présents))
    usage = obligation and circulation_sans_éclairage_panneau
    return {
        'panneau_d_obligatoire': obligation,
        'infraction_panneau_d': installation or usage,
        'contravention_troisième_classe': installation,
        'contravention_quatrième_classe': usage,
        'immobilisation_possible': usage and not éclairage_panneau_d_fonctionne,
    }


def r_r313_30(i):
    véhicule_des_armées = i['véhicule_des_armées']
    appréciation_compatibilité_technique = i['appréciation_compatibilité_technique']
    return {
        'règles_techniques_applicables': not véhicule_des_armées or appréciation_compatibilité_technique,
    }


def r_r313_35(i):
    acte_sur_timbres_réservés = i['acte_sur_timbres_réservés']
    return {
        'contravention_quatrième_classe': acte_sur_timbres_réservés,
        'saisie_confiscation_possible': acte_sur_timbres_réservés,
    }


def r_r314_2(i):
    vente_ou_mise_en_vente_hors_rebut = i['vente_ou_mise_en_vente_hors_rebut']
    pneumatique_non_conforme_r314_1 = i['pneumatique_non_conforme_r314_1']
    retaillage_trop_profond = i['retaillage_trop_profond']
    return {
        'contravention_quatrième_classe': vente_ou_mise_en_vente_hors_rebut and (pneumatique_non_conforme_r314_1 or retaillage_trop_profond),
    }


def r_r315_2(i):
    véhicule_agricole_ou_tp = i['véhicule_agricole_ou_tp']
    poids_total_autorisé_t = i['poids_total_autorisé_t']
    conforme_arrêté_freinage = i['conforme_arrêté_freinage']
    if poids_total_autorisé_t < 0:
        return None
    infraction = véhicule_agricole_ou_tp and not conforme_arrêté_freinage
    return {
        'infraction_freinage_agricole': infraction,
        'contravention_quatrième_classe': infraction and poids_total_autorisé_t > Fraction(7, 2),
        'contravention_troisième_classe': infraction and poids_total_autorisé_t <= Fraction(7, 2),
        'immobilisation_possible': infraction,
    }


def r_r316_7(i):
    vehicule_agricole = i['vehicule_agricole']
    vitesse_maximale_km_h = i['vitesse_maximale_km_h']
    travaux_publics = i['travaux_publics']
    direction_hydraulique_ou_electrique = i['direction_hydraulique_ou_electrique']
    appreciation_solidite_insuffisante = i['appreciation_solidite_insuffisante']
    appreciation_controle_perdu_en_defaillance = i['appreciation_controle_perdu_en_defaillance']
    if vitesse_maximale_km_h < 0:
        return None
    exclu = travaux_publics or (vehicule_agricole and vitesse_maximale_km_h <= 40)
    manquement = direction_hydraulique_ou_electrique and not exclu and appreciation_controle_perdu_en_defaillance
    return {
        'exclu_controle_defaillance': exclu,
        'manquement_controle_defaillance': manquement,
        'infraction_direction': appreciation_solidite_insuffisante or manquement,
    }


def r_r317_8(i):
    # Une plaque arrière générique représente aussi la plaque d'identité. Le masquage de la plaque du tracteur est absent de l'interface.
    materiel_tp = i['materiel_tp']
    categorie_une_plaque = i['categorie_une_plaque']
    agricole_forestier_attache = i['agricole_forestier_attache']
    w_garage = i['w_garage']
    plaques_w_garage_presentes = i['plaques_w_garage_presentes']
    deux_plaques_presentes = i['deux_plaques_presentes']
    plaque_arriere_presente = i['plaque_arriere_presente']
    plaque_non_conforme = i['plaque_non_conforme']
    entretien_plaques_illisible = i['entretien_plaques_illisible']
    action_mise_en_vente = i['action_mise_en_vente']
    remorque_agricole_ou_appareil = i['remorque_agricole_ou_appareil']
    remorque_autre = i['remorque_autre']
    semi_remorque = i['semi_remorque']
    ptac_remorque_kg = i['ptac_remorque_kg']
    plaque_arriere_remorque_presente = i['plaque_arriere_remorque_presente']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    if ptac_remorque_kg < 0:
        return None
    une = not materiel_tp and not w_garage and (categorie_une_plaque or agricole_forestier_attache)
    deux = not materiel_tp and not w_garage and not une
    manquement = (w_garage and not plaques_w_garage_presentes) or (deux and not deux_plaques_presentes) or (une and not plaque_arriere_presente)
    remorque = remorque_agricole_ou_appareil or remorque_autre or semi_remorque
    manquement_remorque = remorque and not plaque_arriere_remorque_presente
    infraction = manquement or manquement_remorque or plaque_non_conforme or entretien_plaques_illisible
    return {
        'obligation_deux_plaques': deux,
        'exception_une_plaque': une,
        'manquement_plaques': manquement,
        'remorque_plaque_requise': remorque,
        'manquement_plaque_remorque': manquement_remorque,
        'infraction_plaques': infraction,
        'infraction_vente': action_mise_en_vente and plaque_non_conforme,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_r322_14(i):
    materiel_civil_ou_militaire_etat = i['materiel_civil_ou_militaire_etat']
    immatriculation_speciale = i['immatriculation_speciale']
    return {
        'section_applicable': not (materiel_civil_ou_militaire_etat and immatriculation_speciale),
    }


def r_r322_7(i):
    changement_domicile = i['changement_domicile']
    jour_changement = i['jour_changement']
    jour_declaration_domicile = i['jour_declaration_domicile']
    locataire_credit_bail_ou_location_longue = i['locataire_credit_bail_ou_location_longue']
    jours_depuis_reception_locataire = i['jours_depuis_reception_locataire']
    reimmatriculation_ue_connue = i['reimmatriculation_ue_connue']
    if jours_depuis_reception_locataire < 0 or (changement_domicile and jour_declaration_domicile is not None and jour_changement is not None and jour_declaration_domicile < jour_changement):
        return None
    echeance = None if jour_changement is None else datetime.date(jour_changement.year + (jour_changement.month == 12), jour_changement.month % 12 + 1, min(jour_changement.day, calendar.monthrange(jour_changement.year + (jour_changement.month == 12), jour_changement.month % 12 + 1)[1]))
    return {
        'declaration_domicile_dans_delai': not changement_domicile or (echeance is not None and jour_declaration_domicile is not None and jour_declaration_domicile <= echeance),
        'declaration_proprietaire_dans_delai': not (changement_domicile and locataire_credit_bail_ou_location_longue) or jours_depuis_reception_locataire <= 10,
        'validite_certificat_francais': not reimmatriculation_ue_connue,
    }


def r_r323_18_1(i):
    # L'entrée de réglementation couvre la profession ou sa formation.
    declaration_au_prefet = i['declaration_au_prefet']
    premiere_fois_ou_changement_situation = i['premiere_fois_ou_changement_situation']
    nationalite_preuve = i['nationalite_preuve']
    attestation_etablissement_ue = i['attestation_etablissement_ue']
    preuve_qualifications = i['preuve_qualifications']
    profession_reglementee_dans_etat = i['profession_reglementee_dans_etat']
    preuve_experience_exercice = i['preuve_experience_exercice']
    contrat_ou_lettre_engagement = i['contrat_ou_lettre_engagement']
    documents_langue_etrangere = i['documents_langue_etrangere']
    traduction_fournie = i['traduction_fournie']
    complet = not premiere_fois_ou_changement_situation or (nationalite_preuve and attestation_etablissement_ue and preuve_qualifications and (profession_reglementee_dans_etat or preuve_experience_exercice) and contrat_ou_lettre_engagement)
    traduction = not documents_langue_etrangere or traduction_fournie
    return {
        'dossier_complet': complet,
        'traduction_conforme': traduction,
        'declaration_recevable': declaration_au_prefet and complet and traduction,
    }


def r_r325_10(i):
    pv_envoye_procureur = i['pv_envoye_procureur']
    pv_envoye_prefet = i['pv_envoye_prefet']
    pv_relate_circonstances = i['pv_relate_circonstances']
    return {
        'transmission_conforme': pv_envoye_procureur and pv_envoye_prefet and pv_relate_circonstances,
    }


def r_r325_8_1(i):
    catégorie_visée_r325_8_1 = i['catégorie_visée_r325_8_1']
    appréciation_défaut_majeur_ou_critique = i['appréciation_défaut_majeur_ou_critique']
    fiche_provisoire_établie = i['fiche_provisoire_établie']
    durée_fiche_jours = i['durée_fiche_jours']
    remorquage_autorisé_vers_contrôle = i['remorquage_autorisé_vers_contrôle']
    rapport_et_remise_en_état = i['rapport_et_remise_en_état']
    if durée_fiche_jours < 0:
        return None
    possible = catégorie_visée_r325_8_1 and appréciation_défaut_majeur_ou_critique
    return {
        'immobilisation_possible': possible,
        'fiche_provisoire_régulière': possible and fiche_provisoire_établie and durée_fiche_jours <= 7,
        'immobilisation_au_lieu_du_contrôle': possible and remorquage_autorisé_vers_contrôle,
        'pièces_restituables': possible and rapport_et_remise_en_état,
    }


def r_r325_27(i):
    procedure_consecutive_infraction = i['procedure_consecutive_infraction']
    mise_en_oeuvre_prefet_l_325_1_2 = i['mise_en_oeuvre_prefet_l_325_1_2']
    jours_ouvrables_ecoules = i['jours_ouvrables_ecoules']
    if jours_ouvrables_ecoules < 0:
        return None
    procureur = procedure_consecutive_infraction and not mise_en_oeuvre_prefet_l_325_1_2
    return {
        'contestation_procureur': procureur,
        'contestation_prefet': not procureur,
        'decision_dans_delai': jours_ouvrables_ecoules <= 5,
    }


def r_r325_41(i):
    autorisation_définitive_produite = i['autorisation_définitive_produite']
    frais_à_charge_du_propriétaire = i['frais_à_charge_du_propriétaire']
    frais_acquittés = i['frais_acquittés']
    enlèvement_par_professionnel = i['enlèvement_par_professionnel']
    document_professionnel_présenté = i['document_professionnel_présenté']
    mise_en_vente_en_cours = i['mise_en_vente_en_cours']
    frais_mise_en_vente_acquittés = i['frais_mise_en_vente_acquittés']
    return {
        'restitution_permise': autorisation_définitive_produite and (not frais_à_charge_du_propriétaire or frais_acquittés) and (not enlèvement_par_professionnel or document_professionnel_présenté) and (not mise_en_vente_en_cours or frais_mise_en_vente_acquittés),
    }


def r_r326_5(i):
    état_civil_fourni = i['état_civil_fourni']
    diplôme_ou_titre_fourni = i['diplôme_ou_titre_fourni']
    titre_ue_ou_eee_fourni = i['titre_ue_ou_eee_fourni']
    expérience_fournie = i['expérience_fournie']
    déclaration_honneur_indépendance = i['déclaration_honneur_indépendance']
    assurance_fournie = i['assurance_fournie']
    extrait_casier_fourni = i['extrait_casier_fourni']
    qualification_demandée = i['qualification_demandée']
    justificatif_qualification_fourni = i['justificatif_qualification_fourni']
    mois_âge_pièces_4_5 = i['mois_âge_pièces_4_5']
    mois_avant_accusé = i['mois_avant_accusé']
    mois_entre_dossier_complet_et_décision = i['mois_entre_dossier_complet_et_décision']
    if min(mois_âge_pièces_4_5, mois_avant_accusé, mois_entre_dossier_complet_et_décision) < 0:
        return None
    recentes = assurance_fournie and extrait_casier_fourni and mois_âge_pièces_4_5 <= 3
    complet = état_civil_fourni and (diplôme_ou_titre_fourni or titre_ue_ou_eee_fourni or expérience_fournie) and déclaration_honneur_indépendance and recentes and (not qualification_demandée or justificatif_qualification_fourni)
    return {
        'dossier_complet': complet,
        'pièces_4_5_récentes': recentes,
        'accusé_réception_dans_un_mois': mois_avant_accusé <= 1,
        'délai_décision_trois_mois': complet and mois_entre_dossier_complet_et_décision <= 3,
    }


def r_r342_2(i):
    article_excepte_a_mayotte = i['article_excepte_a_mayotte']
    return {
        'applicable_a_mayotte': not article_excepte_a_mayotte,
    }


def r_r344_1_1(i):
    vehicule_equipe_enregistreur_vitesse = i['vehicule_equipe_enregistreur_vitesse']
    requisition_agent_qualifie = i['requisition_agent_qualifie']
    mois_conservation_feuilles = i['mois_conservation_feuilles']
    appareil_non_maintenu_bon_etat = i['appareil_non_maintenu_bon_etat']
    vehicule_doit_etre_equipe = i['vehicule_doit_etre_equipe']
    infraction_conditions_travail = i['infraction_conditions_travail']
    documents_travail_non_presentes = i['documents_travail_non_presentes']
    appareil_absent_ou_altere = i['appareil_absent_ou_altere']
    if mois_conservation_feuilles < 0:
        return None
    return {
        'presentation_feuilles_obligatoire': vehicule_equipe_enregistreur_vitesse and requisition_agent_qualifie,
        'conservation_conforme': not vehicule_equipe_enregistreur_vitesse or mois_conservation_feuilles >= 12,
        'contravention_quatrieme_classe': vehicule_equipe_enregistreur_vitesse and appareil_non_maintenu_bon_etat,
        'immobilisation_possible': vehicule_doit_etre_equipe and (infraction_conditions_travail or documents_travail_non_presentes or appareil_absent_ou_altere),
    }


def r_r411_12(i):
    present_services_etat = i['present_services_etat']
    present_elus_departementaux = i['present_elus_departementaux']
    present_elus_communaux = i['present_elus_communaux']
    present_representants_usagers = i['present_representants_usagers']
    nombre_representants_organisations_sportives = i['nombre_representants_organisations_sportives']
    avis_manifestation_motorisee_ou_homologation = i['avis_manifestation_motorisee_ou_homologation']
    federation_delegataire_presente = i['federation_delegataire_presente']
    if nombre_representants_organisations_sportives < 0:
        return None
    return {
        'formation_composition_conforme': present_services_etat and present_elus_departementaux and present_elus_communaux and present_representants_usagers and nombre_representants_organisations_sportives >= 3 and (not avis_manifestation_motorisee_ou_homologation or federation_delegataire_presente),
        'federation_requise': avis_manifestation_motorisee_ou_homologation,
    }


def r_r411_23_1(i):
    # Les conditions d'itinéraire et d'aménagement fixées par arrêté ne sont pas détaillées.
    amenagement_debout_prevu = i['amenagement_debout_prevu']
    agglomeration = i['agglomeration']
    service_public_transport = i['service_public_transport']
    dans_ressort_aom = i['dans_ressort_aom']
    service_prive = i['service_prive']
    autorisation_prefet_derogatoire = i['autorisation_prefet_derogatoire']
    distance_hors_agglomeration_km = i['distance_hors_agglomeration_km']
    urgence_prefet_autorise = i['urgence_prefet_autorise']
    passagers_debout = i['passagers_debout']
    vehicule_transport_commun_personnes = i['vehicule_transport_commun_personnes']
    if distance_hors_agglomeration_km < 0:
        return None
    agglo = amenagement_debout_prevu and agglomeration
    derogation = not agglomeration and amenagement_debout_prevu and dans_ressort_aom and service_prive and autorisation_prefet_derogatoire and distance_hors_agglomeration_km <= 5
    admis = agglo or derogation or (amenagement_debout_prevu and service_public_transport and dans_ressort_aom) or urgence_prefet_autorise
    infraction = passagers_debout and not admis
    return {
        'passagers_debout_agglomeration_admis': agglo,
        'derogation_hors_agglomeration_admissible': derogation,
        'contravention_4e_classe': infraction,
        'immobilisation_possible': infraction and vehicule_transport_commun_personnes,
    }


def r_r412_16(i):
    véhicule_de_collection = i['véhicule_de_collection']
    non_conforme_conditions_arrêté_ou_article = i['non_conforme_conditions_arrêté_ou_article']
    infraction = véhicule_de_collection and non_conforme_conditions_arrêté_ou_article
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_17(i):
    système_contrôle_dynamique = i['système_contrôle_dynamique']
    conditions_utilisation_L319_3_respectées = i['conditions_utilisation_L319_3_respectées']
    return {
        'r412_6_applicable_au_conducteur': not (système_contrôle_dynamique and conditions_utilisation_L319_3_respectées),
    }


def r_r412_22(i):
    ligne_bande_arrêt_urgence = i['ligne_bande_arrêt_urgence']
    franchissement_ou_chevauchement = i['franchissement_ou_chevauchement']
    appréciation_nécessité_absolue = i['appréciation_nécessité_absolue']
    infraction = ligne_bande_arrêt_urgence and franchissement_ou_chevauchement and not appréciation_nécessité_absolue
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'réduction_de_points': 1 if infraction else None,
    }


def r_r412_32(i):
    feu_jaune_clignotant = i['feu_jaune_clignotant']
    règle_priorité_ou_signalisation_particulière_méconnue = i['règle_priorité_ou_signalisation_particulière_méconnue']
    return {
        'passage_autorisé': feu_jaune_clignotant and not règle_priorité_ou_signalisation_particulière_méconnue,
    }


def r_r412_40(i):
    chaussée_divisée_par_refuge_ou_terre_plein = i['chaussée_divisée_par_refuge_ou_terre_plein']
    piéton_engage_partie_suivante = i['piéton_engage_partie_suivante']
    règle_R412_38_39_méconnue = i['règle_R412_38_39_méconnue']
    return {
        'manquement_refuge': chaussée_divisée_par_refuge_ou_terre_plein and piéton_engage_partie_suivante and règle_R412_38_39_méconnue,
    }


def r_r412_45(i):
    marche_normale = i['marche_normale']
    animaux_près_bord_droit = i['animaux_près_bord_droit']
    appréciation_état_profil_empêche_bord_droit = i['appréciation_état_profil_empêche_bord_droit']
    infraction = marche_normale and not animaux_près_bord_droit and not appréciation_état_profil_empêche_bord_droit
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_10(i):
    # L'article fixe ici les limites hors agglomération.
    transport_en_commun = i['transport_en_commun']
    hors_agglomération = i['hors_agglomération']
    route_limitée_80_km_h = i['route_limitée_80_km_h']
    autoroute = i['autoroute']
    route_à_chaussées_séparées = i['route_à_chaussées_séparées']
    poids_total_plus_de_10_tonnes = i['poids_total_plus_de_10_tonnes']
    caractéristiques_techniques_particulières_arrêté = i['caractéristiques_techniques_particulières_arrêté']
    autobus_ou_autocar_passagers_debout_en_exploitation = i['autobus_ou_autocar_passagers_debout_en_exploitation']
    relevee = (autoroute and caractéristiques_techniques_particulières_arrêté) if poids_total_plus_de_10_tonnes else (autoroute or route_à_chaussées_séparées)
    return {
        'vitesse_maximale_transport_commun_km_h': (70 if autobus_ou_autocar_passagers_debout_en_exploitation else 80 if route_limitée_80_km_h else 100 if relevee else 90) if transport_en_commun and hors_agglomération else None,
    }


def r_r413_18(i):
    dans_parc_sur_terre_plein = i['dans_parc_sur_terre_plein']
    franchit_ou_circule_trottoir = i['franchit_ou_circule_trottoir']
    appréciation_allure_du_pas = i['appréciation_allure_du_pas']
    appréciation_toute_precaution = i['appréciation_toute_precaution']
    infraction = (dans_parc_sur_terre_plein or franchit_ou_circule_trottoir) and not (appréciation_allure_du_pas and appréciation_toute_precaution)
    return {
        'infraction_allure_trottoir': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r414_3(i):
    # Le texte ne donne pas de règle explicite pour départager masse et catégorie en cas de conflit.
    montagne_ou_forte_declivite = i['montagne_ou_forte_declivite']
    appréciation_croisement_difficile = i['appréciation_croisement_difficile']
    vehicule_descendant = i['vehicule_descendant']
    descend_arrete_a_temps = i['descend_arrete_a_temps']
    appréciation_croisement_impossible_sans_recul = i['appréciation_croisement_impossible_sans_recul']
    a_est_ensemble = i['a_est_ensemble']
    b_est_ensemble = i['b_est_ensemble']
    a_plus_leger_que_b = i['a_plus_leger_que_b']
    a_marchandises_plus_3_5_tonnes = i['a_marchandises_plus_3_5_tonnes']
    b_transport_en_commun = i['b_transport_en_commun']
    meme_categorie = i['meme_categorie']
    appréciation_manifestement_plus_facile_pour_montant = i['appréciation_manifestement_plus_facile_pour_montant']
    a_recule = i['a_recule']
    arret = montagne_ou_forte_declivite and appréciation_croisement_difficile and vehicule_descendant
    manquement_arret = arret and not descend_arrete_a_temps
    recul = (vehicule_descendant and not appréciation_manifestement_plus_facile_pour_montant or not vehicule_descendant and appréciation_manifestement_plus_facile_pour_montant) if meme_categorie else (not a_est_ensemble if a_est_ensemble != b_est_ensemble else a_plus_leger_que_b or (a_marchandises_plus_3_5_tonnes and b_transport_en_commun))
    manquement_recul = montagne_ou_forte_declivite and appréciation_croisement_impossible_sans_recul and recul and not a_recule
    return {
        'obligation_arret_descendant': arret,
        'infraction_arret_descendant': manquement_arret,
        'infraction_recul_refuse': manquement_recul,
        'classe_contravention': 4 if manquement_arret or manquement_recul else 0,
    }


def r_r415_14(i):
    piste_cyclable_longe_chaussee = i['piste_cyclable_longe_chaussee']
    autorite_police_a_decide_autrement = i['autorite_police_a_decide_autrement']
    return {
        'piste_assimilee_voie_chaussee': piste_cyclable_longe_chaussee and not autorite_police_a_decide_autrement,
    }


def r_r415_8(i):
    # Sans détail de l'arrêté hors agglomération, la priorité ordinaire est écartée.
    en_agglomeration = i['en_agglomeration']
    aborde_route_grande_circulation = i['aborde_route_grande_circulation']
    conducteur_sur_route_grande_circulation = i['conducteur_sur_route_grande_circulation']
    vehicule_rgc_circulant = i['vehicule_rgc_circulant']
    arrete_modifie_priorite = i['arrete_modifie_priorite']
    arrete_maire_obligation_agglo = i['arrete_maire_obligation_agglo']
    aborde_route_reportee_par_arrete = i['aborde_route_reportee_par_arrete']
    cede_passage = i['cede_passage']
    obligation = ((aborde_route_grande_circulation and arrete_maire_obligation_agglo) or aborde_route_reportee_par_arrete) if en_agglomeration else (aborde_route_grande_circulation and not arrete_modifie_priorite)
    infraction = obligation and not conducteur_sur_route_grande_circulation and vehicule_rgc_circulant and not cede_passage
    return {
        'infraction_priorite_rgc': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r417_4(i):
    # L'entrée commune assimile arrêt et stationnement pour la classe.
    hors_agglomeration = i['hors_agglomeration']
    arret_ou_stationnement = i['arret_ou_stationnement']
    sur_chaussee = i['sur_chaussee']
    appréciation_possible_hors_chaussee = i['appréciation_possible_hors_chaussee']
    chaussee_double_sens = i['chaussee_double_sens']
    cote_droit = i['cote_droit']
    disposition_police_differente = i['disposition_police_differente']
    base = hors_agglomeration and arret_ou_stationnement and sur_chaussee
    hors_chaussee = base and appréciation_possible_hors_chaussee
    cote = base and not appréciation_possible_hors_chaussee and chaussee_double_sens and not cote_droit and not disposition_police_differente
    return {
        'infraction_hors_chaussee_possible': hors_chaussee,
        'infraction_cote_chaussee_double_sens': cote,
        'classe_contravention': 2 if hors_chaussee or cote else 0,
    }


def r_r418_7(i):
    publicite_visible_autoroute_ou_route_express = i['publicite_visible_autoroute_ou_route_express']
    en_agglomeration = i['en_agglomeration']
    distance_metres = i['distance_metres']
    autorisation_police_accordee = i['autorisation_police_accordee']
    panneau_etablissement_signalisation = i['panneau_etablissement_signalisation']
    if distance_metres < 0:
        return None
    return {
        'interdiction_autoroute_route_express': publicite_visible_autoroute_ou_route_express and not panneau_etablissement_signalisation and ((distance_metres <= 40 and not autorisation_police_accordee) if en_agglomeration else distance_metres <= 200),
    }


def r_r421_8(i):
    conducteur = i['conducteur']
    essai_vehicule_autoroute = i['essai_vehicule_autoroute']
    course_ou_competition_autoroute = i['course_ou_competition_autoroute']
    return {
        'contravention_deuxieme_classe': conducteur and (essai_vehicule_autoroute or course_ou_competition_autoroute),
    }


def r_r422_5(i):
    activite_depannage = i['activite_depannage']
    ouvrage_art_concede_ou_dependance = i['ouvrage_art_concede_ou_dependance']
    agrement_prefectoral = i['agrement_prefectoral']
    return {
        'infraction_depannage_sans_agrement': activite_depannage and ouvrage_art_concede_ou_dependance and not agrement_prefectoral,
    }


def r_r431_7(i):
    conducteur = i['conducteur']
    cycle_deux_roues_sans_remorque = i['cycle_deux_roues_sans_remorque']
    nombre_de_front = i['nombre_de_front']
    zone_exceptee_file = i['zone_exceptee_file']
    jour_tombe = i['jour_tombe']
    circulation_exige_file = i['circulation_exige_file']
    depassement_annonce = i['depassement_annonce']
    file_simple_mise = i['file_simple_mise']
    if nombre_de_front < 0:
        return None
    file_requise = not zone_exceptee_file and (jour_tombe or circulation_exige_file or depassement_annonce)
    return {
        'contravention_deuxieme_classe': conducteur and cycle_deux_roues_sans_remorque and (nombre_de_front > 2 or (file_requise and not file_simple_mise)),
    }


def r_r433_2_1(i):
    avis_gestionnaires_recueilli = i['avis_gestionnaires_recueilli']
    reseau_departemental_arrete = i['reseau_departemental_arrete']
    reseaux_departementaux_definis = i['reseaux_departementaux_definis']
    return {
        'reseau_national_defini': reseaux_departementaux_definis,
        'reseau_departemental_valide': avis_gestionnaires_recueilli and reseau_departemental_arrete,
    }


def r_r433_14(i):
    conducteur = i['conducteur']
    bois_ronds = i['bois_ronds']
    ptr_tonnes = i['ptr_tonnes']
    equipement_ou_documents_bord = i['equipement_ou_documents_bord']
    if ptr_tonnes < 0:
        return None
    return {
        'contravention_quatrieme_classe': conducteur and bois_ronds and ptr_tonnes > 44 and not equipement_ou_documents_bord,
    }


def r_r433_20(i):
    conducteur_protection_ou_guidage = i['conducteur_protection_ou_guidage']
    demande_agents = i['demande_agents']
    attestation_presentee_valide_immediatement = i['attestation_presentee_valide_immediatement']
    infraction = conducteur_protection_ou_guidage and demande_agents and not attestation_presentee_valide_immediatement
    return {
        'contravention_quatrieme_classe': infraction,
        'immobilisation_convoi_possible': infraction,
    }
