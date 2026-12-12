import calendar
import datetime
from fractions import Fraction


def r_l123_2(i):
    controle_automatise_conditions_utilisation = i['controle_automatise_conditions_utilisation']
    infraction_delit_involontaire_homicide_blessures = i['infraction_delit_involontaire_homicide_blessures']
    faute_au_sens_121_3_cp = i['faute_au_sens_121_3_cp']
    infraction_contravention_manoeuvre = i['infraction_contravention_manoeuvre']
    cas_3_de_l123_1 = i['cas_3_de_l123_1']
    return {
        'responsabilite_penale_constructeur': controle_automatise_conditions_utilisation and infraction_delit_involontaire_homicide_blessures and faute_au_sens_121_3_cp,
        'redevable_amende_constructeur': controle_automatise_conditions_utilisation and infraction_contravention_manoeuvre and not cas_3_de_l123_1,
    }


def r_l142_4(i):
    voies_toutes_categories = i['voies_toutes_categories']
    garde_champetre_ou_particulier_assermente = i['garde_champetre_ou_particulier_assermente']
    agent_police_municipale = i['agent_police_municipale']
    voie_ressortissant_attributions = i['voie_ressortissant_attributions']
    ingenieur_assermente = i['ingenieur_assermente']
    technicien_commissionne_assermente = i['technicien_commissionne_assermente']
    return {
        'competence_9e_mayotte': (voies_toutes_categories and (garde_champetre_ou_particulier_assermente or agent_police_municipale)) or (voie_ressortissant_attributions and (ingenieur_assermente or technicien_commissionne_assermente)),
    }


def r_l212_2(i):
    condamnation_criminelle = i['condamnation_criminelle']
    condamnation_correctionnelle_listee = i['condamnation_correctionnelle_listee']
    permis_valide_categorie = i['permis_valide_categorie']
    titre_enseignant = i['titre_enseignant']
    en_formation_decret = i['en_formation_decret']
    age_anciennete_aptitude_decret = i['age_anciennete_aptitude_decret']
    conditions_stage_decret = i['conditions_stage_decret']
    honorabilite = not (condamnation_criminelle or condamnation_correctionnelle_listee)
    return {
        'enseignement_autorise': honorabilite and permis_valide_categorie and (titre_enseignant or en_formation_decret) and age_anciennete_aptitude_decret,
        'animation_stage_autorisee': honorabilite and conditions_stage_decret,
    }


def r_l221_1(i):
    permis_exige = i['permis_exige']
    titre_prevu_par_reglement = i['titre_prevu_par_reglement']
    brevet_securite_routiere = i['brevet_securite_routiere']
    return {
        'assimile_au_permis': not permis_exige and titre_prevu_par_reglement and not brevet_securite_routiere,
    }


def r_l221_8(i):
    appréciation_honorabilite = i['appréciation_honorabilite']
    appréciation_competence = i['appréciation_competence']
    appréciation_impartialite = i['appréciation_impartialite']
    appréciation_independance = i['appréciation_independance']
    return {
        'supervision_conforme': appréciation_honorabilite and appréciation_competence and appréciation_impartialite and appréciation_independance,
    }


def r_l223_10(i):
    points_restants = i['points_restants']
    infraction_retrait_etablie = i['infraction_retrait_etablie']
    conduit_sur_territoire = i['conduit_sur_territoire']
    interdiction_notifiee = i['interdiction_notifiee']
    interdiction_expiree = i['interdiction_expiree']
    if points_restants < 0:
        return None
    # La première sortie inclut la notification due après le dernier retrait.
    return {
        'interdiction_circulation_notifiee': interdiction_notifiee or (infraction_retrait_etablie and points_restants == 0),
        'infraction_conduite_interdite': conduit_sur_territoire and interdiction_notifiee and not interdiction_expiree,
    }


def r_l231_1(i):
    conducteur_vehicule = i['conducteur_vehicule']
    sachant_accident_cause = i['sachant_accident_cause']
    arret_omis_pour_echapper = i['arret_omis_pour_echapper']
    accident_mort_ou_lesions_221_6_222_19 = i['accident_mort_ou_lesions_221_6_222_19']
    cas_exclus_221_6_1_a_222_20_1 = i['cas_exclus_221_6_1_a_222_20_1']
    personne_physique = i['personne_physique']
    fuite = conducteur_vehicule and sachant_accident_cause and arret_omis_pour_echapper
    return {
        'delit_fuite': fuite,
        'emprisonnement_en_mois': 36 if fuite else 0,
        'amende': Fraction(75000 if fuite else 0),
        'peines_221_6_222_19_doublees': fuite and accident_mort_ou_lesions_221_6_222_19 and not cas_exclus_221_6_1_a_222_20_1,
        'suspension_permis_eligible': fuite and personne_physique,
    }


def r_l234_2(i):
    delit_l234_1 = i['delit_l234_1']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    interdiction_anti_demarrage_prononcee = i['interdiction_anti_demarrage_prononcee']
    peine_annulation_ou_suspension_prononcee = i['peine_annulation_ou_suspension_prononcee']
    plafond = 5 if delit_l234_1 else 0
    return {
        'suspension_plafond_ans': plafond,
        'suspension_sans_sursis': delit_l234_1,
        'annulation_permis_plafond_ans': plafond,
        'tig_jours_amende_encourus': delit_l234_1,
        'stage_securite_routiere_encourue': delit_l234_1,
        'interdiction_vehicules_plafond_ans': plafond,
        'anti_demarrage_plafond_ans': plafond,
        'anti_demarrage_apres_peine': delit_l234_1 and interdiction_anti_demarrage_prononcee and peine_annulation_ou_suspension_prononcee,
        'confiscation_encourue': delit_l234_1 and est_proprietaire_vehicule,
    }


def r_l245_4(i):
    conduit_wf = i['conduit_wf']
    ivresse_manifeste = i['ivresse_manifeste']
    usage_stupefiants_manifeste = i['usage_stupefiants_manifeste']
    substances_psychoactives_manifeste = i['substances_psychoactives_manifeste']
    recidive = i['recidive']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    decision_motivee_ne_pas_confisquer = i['decision_motivee_ne_pas_confisquer']
    # Les quantums et les conditions du I de L. 235-4 ne figurent pas dans cet article.
    # Les sorties chiffrées sans valeur dans le paquet valent zéro par convention.
    ivresse = conduit_wf and ivresse_manifeste
    delit = conduit_wf and (ivresse_manifeste or usage_stupefiants_manifeste or substances_psychoactives_manifeste)
    return {
        'delit_wf': delit,
        'emprisonnement_ans': 0,
        'amende': Fraction(0),
        'tig_jours_amende_encourus': ivresse,
        'anti_demarrage_plafond_ans': 0,
        'confiscation_obligatoire': delit and recidive and est_proprietaire_vehicule and not decision_motivee_ne_pas_confisquer,
        'immobilisation_plafond_mois': 0,
        'articles_l234_16_et_17_applicables': ivresse,
    }


def r_l317_8(i):
    personne_morale_responsable = i['personne_morale_responsable']
    delit_l317_5 = i['delit_l317_5']
    return {
        'amende_personne_morale_selon_131_38': personne_morale_responsable and delit_l317_5,
        'peines_131_39_encourues': personne_morale_responsable and delit_l317_5,
    }


def r_l321_1_1(i):
    engin_vise = i['engin_vise']
    soumis_reception = i['soumis_reception']
    voie_publique = i['voie_publique']
    vitesse_construction = i['vitesse_construction']
    acquereur_mineur = i['acquereur_mineur']
    est_location = i['est_location']
    age_beneficiaire = i['age_beneficiaire']
    en_association_sportive_agreee = i['en_association_sportive_agreee']
    utilise = i['utilise']
    age_utilisateur = i['age_utilisateur']
    terrain_adapte = i['terrain_adapte']
    derogation_decret_terrain_prive = i['derogation_decret_terrain_prive']
    if min(vitesse_construction, age_beneficiaire, age_utilisateur) < 0:
        return None
    engin = engin_vise and not soumis_reception
    regime = engin and vitesse_construction > 25
    # L'interface ne distingue pas la location de la simple mise à disposition.
    transfert = (age_beneficiaire < 14 and not en_association_sportive_agreee) if est_location else acquereur_mineur
    usage_permis = derogation_decret_terrain_prive or (terrain_adapte and (age_utilisateur >= 14 or en_association_sportive_agreee))
    return {
        'infraction_circulation': engin and voie_publique,
        'regime_vente_professionnel': regime,
        'infraction_vente_location': regime and transfert,
        'infraction_usage': regime and utilise and not usage_permis,
    }


def r_l326_1(i):
    ressortissant_ue_ou_eee = i['ressortissant_ue_ou_eee']
    qualification_professionnelle_decret = i['qualification_professionnelle_decret']
    return {
        'qualite_expert_admise': ressortissant_ue_ou_eee and qualification_professionnelle_decret,
    }


def r_l326_6(i):
    charge_officier_public = i['charge_officier_public']
    activite_vehicules_ou_pieces = i['activite_vehicules_ou_pieces']
    profession_assureur = i['profession_assureur']
    appréciation_atteinte_independance = i['appréciation_atteinte_independance']
    return {
        'incompatibilite_expert': charge_officier_public or activite_vehicules_ou_pieces or profession_assureur,
        'exercice_independant': not appréciation_atteinte_independance,
    }


def r_l329_4(i):
    operateur_mis_produit_marche = i['operateur_mis_produit_marche']
    prestataire_service_information = i['prestataire_service_information']
    demande_autorite_cas_particulier = i['demande_autorite_cas_particulier']
    return {
        'cooperation_requise': operateur_mis_produit_marche or (prestataire_service_information and demande_autorite_cas_particulier),
    }


def r_l329_17(i):
    agent_recueil = i['agent_recueil']
    secret_affaires_invoque = i['secret_affaires_invoque']
    return {
        'secret_affaires_inopposable': agent_recueil and secret_affaires_invoque,
    }


def r_l329_29(i):
    agent_habilite = i['agent_habilite']
    appréciation_danger_grave = i['appréciation_danger_grave']
    # L'appréciation fournie représente le danger grave ou immédiat visé par le texte.
    return {
        'divulgation_permise': agent_habilite and appréciation_danger_grave,
    }


def r_l329_39(i):
    mesure_prononcee = i['mesure_prononcee']
    appréciation_incapacite_manifeste = i['appréciation_incapacite_manifeste']
    periode_injonction_mois = i['periode_injonction_mois']
    if periode_injonction_mois < 0:
        return None
    # La durée porte sur une période, initiale ou renouvelée.
    return {
        'injonction_possible': mesure_prononcee and appréciation_incapacite_manifeste and periode_injonction_mois == 2,
    }


def r_l330_2(i):
    destinataire_visé_au_I = i['destinataire_visé_au_I']
    information_gage_ou_opposition = i['information_gage_ou_opposition']
    destinataire_assurance_8 = i['destinataire_assurance_8']
    demandeur_chargé_indemnisation_ou_véhicule_assuré = i['demandeur_chargé_indemnisation_ou_véhicule_assuré']
    preuves_fournies_par_assureur = i['preuves_fournies_par_assureur']
    destinataire_eCall_19 = i['destinataire_eCall_19']
    donnée_demandée_hors_données_techniques = i['donnée_demandée_hors_données_techniques']
    ordinaire = not information_gage_ou_opposition
    assurance = ordinaire and destinataire_assurance_8 and demandeur_chargé_indemnisation_ou_véhicule_assuré and preuves_fournies_par_assureur
    ecall = ordinaire and destinataire_eCall_19 and not donnée_demandée_hors_données_techniques
    return {
        'communication_au_titre_du_I': ordinaire and (destinataire_visé_au_I or destinataire_assurance_8 or destinataire_eCall_19) and (not destinataire_assurance_8 or assurance) and (not destinataire_eCall_19 or ecall),
        'communication_assurance_8_admise': assurance,
        'communication_eCall_admise': ecall,
    }


def r_d214_2(i):
    designe_par_arrete_ministeriel = i['designe_par_arrete_ministeriel']
    annees_depuis_nomination = i['annees_depuis_nomination']
    if annees_depuis_nomination < 0:
        return None
    return {
        'nombre_representants_etat': 7,
        'mandat_echu': designe_par_arrete_ministeriel and annees_depuis_nomination >= 5,
    }


def r_r221_3_7(i):
    refus_selon_formation = i['refus_selon_formation']
    refus_selon_etablissement = i['refus_selon_etablissement']
    creneaux_proposes_en_ligne = i['creneaux_proposes_en_ligne']
    return {
        'egal_acces_respecte': not (refus_selon_formation or refus_selon_etablissement) and creneaux_proposes_en_ligne,
    }


def r_r221_5(i):
    age_revolus = i['age_revolus']
    vise_B = i['vise_B']
    vise_A2_C1_BE_C1E = i['vise_A2_C1_BE_C1E']
    tricycle_moteur_plus_15kw = i['tricycle_moteur_plus_15kw']
    vise_C_CE_D1_D1E = i['vise_C_CE_D1_D1E']
    vise_D_DE = i['vise_D_DE']
    premiere_obtention = i['premiere_obtention']
    attestation_sr_ou_scolaire = i['attestation_sr_ou_scolaire']
    vise_A = i['vise_A']
    ans_titulaire_A2 = i['ans_titulaire_A2']
    gendarme_brevet_conversion = i['gendarme_brevet_conversion']
    policier_formation = i['policier_formation']
    vise_avec_prerequis_titre = i['vise_avec_prerequis_titre']
    detient_categorie_prerequise = i['detient_categorie_prerequise']
    if min(age_revolus, ans_titulaire_A2) < 0:
        return None
    # Sans indicateur de catégorie, on applique le minimum A1/B1, sauf pour A.
    age_minimum = max(17 if vise_B else 0, 18 if vise_A2_C1_BE_C1E else 0,
                      21 if tricycle_moteur_plus_15kw or vise_C_CE_D1_D1E else 0, 24 if vise_D_DE else 0,
                      0 if vise_A else 16)
    dispense_a2 = age_revolus >= 24 and (gendarme_brevet_conversion or policier_formation)
    return {
        'age_conforme': age_revolus >= age_minimum,
        'attestation_conforme': not premiere_obtention or age_revolus >= 21 or attestation_sr_ou_scolaire,
        'prerequis_titre_conforme': (not vise_A or ans_titulaire_A2 >= 2 or dispense_a2) and (not vise_avec_prerequis_titre or detient_categorie_prerequise),
    }


def r_r223_3(i):
    infraction_constatee_retrait = i['infraction_constatee_retrait']
    info_retrait_donnee = i['info_retrait_donnee']
    info_traitement_donnee = i['info_traitement_donnee']
    info_droit_acces_donnee = i['info_droit_acces_donnee']
    mentions_sur_document_remis = i['mentions_sur_document_remis']
    realite_etablie = i['realite_etablie']
    points_avant_retrait = i['points_avant_retrait']
    points_retires = i['points_retires']
    envoi_lettre_simple = i['envoi_lettre_simple']
    envoi_lrar = i['envoi_lrar']
    jours_francs_depuis_reception = i['jours_francs_depuis_reception']
    if min(points_avant_retrait, points_retires, jours_francs_depuis_reception) < 0:
        return None
    retrait = realite_etablie and points_retires > 0
    solde_nul = retrait and points_retires >= points_avant_retrait
    return {
        'information_conforme': not infraction_constatee_retrait or (info_retrait_donnee and info_traitement_donnee and info_droit_acces_donnee and mentions_sur_document_remis),
        'solde_nul': solde_nul,
        'notification_conforme': not retrait or (envoi_lrar if solde_nul else envoi_lettre_simple),
        'restitution_dans_delai': solde_nul and envoi_lrar and jours_francs_depuis_reception <= 10,
    }


def r_r231_1(i):
    impliqué_accident = i['impliqué_accident']
    dégâts_matériels_seuls = i['dégâts_matériels_seuls']
    personne_blessée_ou_tuée = i['personne_blessée_ou_tuée']
    appréciation_arrêt_possible = i['appréciation_arrêt_possible']
    appréciation_mesure_compatible_sécurité = i['appréciation_mesure_compatible_sécurité']
    return {
        'doit_s_arrêter': impliqué_accident and appréciation_arrêt_possible,
        'doit_communiquer_identité': impliqué_accident and (dégâts_matériels_seuls or personne_blessée_ou_tuée),
        'doit_avertir_police': impliqué_accident and personne_blessée_ou_tuée,
        'doit_préserver_les_traces': impliqué_accident and personne_blessée_ou_tuée and appréciation_mesure_compatible_sécurité,
    }


def r_r235_3(i):
    recueil_urinaire = i['recueil_urinaire']
    recueil_salivaire = i['recueil_salivaire']
    auteur_médical_ou_étudiant = i['auteur_médical_ou_étudiant']
    auteur_OPJ_APJ_ou_garde = i['auteur_OPJ_APJ_ou_garde']
    requis_par_OPJ_ou_agent = i['requis_par_OPJ_ou_agent']
    sous_ordre_et_responsabilité_OPJ = i['sous_ordre_et_responsabilité_OPJ']
    matériel_fourni_par_OPJ = i['matériel_fourni_par_OPJ']
    # Le groupe OPJ/APJ/garde fusionne des agents soumis à des conditions différentes.
    # Pour le salivaire, on retient la qualité d'agent indiquée par cette entrée.
    return {
        'recueil_urinaire_régulier': recueil_urinaire and auteur_médical_ou_étudiant and (requis_par_OPJ_ou_agent or sous_ordre_et_responsabilité_OPJ) and matériel_fourni_par_OPJ,
        'recueil_salivaire_régulier': recueil_salivaire and auteur_OPJ_APJ_ou_garde,
    }


def r_r244_1(i):
    transport_en_commun = i['transport_en_commun']
    antidémarrage_imposé = i['antidémarrage_imposé']
    permis_probatoire_ou_apprentissage = i['permis_probatoire_ou_apprentissage']
    inférieur_seuils_L234_1 = i['inférieur_seuils_L234_1']
    alcool_dans_le_sang = i['alcool_dans_le_sang']
    alcool_dans_l_air_expiré = i['alcool_dans_l_air_expiré']
    interdiction_sans_éthylotest_prononcée = i['interdiction_sans_éthylotest_prononcée']
    composition_pénale_4bis_validée = i['composition_pénale_4bis_validée']
    interdiction_contrôle_judiciaire = i['interdiction_contrôle_judiciaire']
    conduit_véhicule_équipé = i['conduit_véhicule_équipé']
    démarrage_par_tiers = i['démarrage_par_tiers']
    dispositif_neutralisé_ou_détérioré = i['dispositif_neutralisé_ou_détérioré']
    usage_empêchant_mesure = i['usage_empêchant_mesure']
    facilite_sciemment = i['facilite_sciemment']
    if min(alcool_dans_le_sang, alcool_dans_l_air_expiré) < 0:
        return None
    seuil_reduit = transport_en_commun or antidémarrage_imposé or permis_probatoire_ou_apprentissage
    sang = Fraction('0.20' if seuil_reduit else '0.50')
    air = Fraction('0.10' if seuil_reduit else '0.25')
    # L'article vise l'assignation à résidence sous surveillance électronique.
    # L'entrée de peine aménagée n'identifie pas cette mesure.
    fraude = (interdiction_sans_éthylotest_prononcée or composition_pénale_4bis_validée or interdiction_contrôle_judiciaire) and conduit_véhicule_équipé and (démarrage_par_tiers or dispositif_neutralisé_ou_détérioré or usage_empêchant_mesure)
    return {
        'contravention_quatrième_classe': inférieur_seuils_L234_1 and (alcool_dans_le_sang >= sang or alcool_dans_l_air_expiré >= air),
        'contravention_cinquième_classe': fraude,
        'facilitation_punie': facilite_sciemment,
    }


def r_r313_23(i):
    traction_animale = i['traction_animale']
    voiture_à_bras = i['voiture_à_bras']
    nuit_ou_visibilité_insuffisante = i['nuit_ou_visibilité_insuffisante']
    arrêt_agglomération_éclairé = i['arrêt_agglomération_éclairé']
    feux_avant_présents = i['feux_avant_présents']
    feux_arrière_présents = i['feux_arrière_présents']
    feux_non_allumés = i['feux_non_allumés']
    # Les exceptions d'équipement sont limitées aux cas distingués par l'interface.
    traction = traction_animale and nuit_ou_visibilité_insuffisante and not arrêt_agglomération_éclairé
    requis = traction or (voiture_à_bras and nuit_ou_visibilité_insuffisante)
    equipement = requis and not (feux_avant_présents and feux_arrière_présents)
    return {
        'obligation_feux_traction': traction,
        'infraction_équipement_feux': equipement,
        'contravention_troisième_classe': equipement,
        'contravention_quatrième_classe': requis and feux_non_allumés,
    }


def r_r316_10(i):
    vitesse_construction_km_h = i['vitesse_construction_km_h']
    organes_conformes_arrêté = i['organes_conformes_arrêté']
    if vitesse_construction_km_h < 0:
        return None
    infraction = vitesse_construction_km_h <= 25 and not organes_conformes_arrêté
    return {
        'infraction_organes_engin': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r316_8(i):
    commande_utilisee_en_marche = i['commande_utilisee_en_marche']
    appreciation_commande_inaccessible = i['appreciation_commande_inaccessible']
    return {
        'infraction_commande': commande_utilisee_en_marche and appreciation_commande_inaccessible,
    }


def r_r317_10(i):
    vehicule_ou_materiel_agricole = i['vehicule_ou_materiel_agricole']
    reception_r321_6 = i['reception_r321_6']
    travaux_publics_soumis_reception = i['travaux_publics_soumis_reception']
    plaque_speciale_lieu_date_presente = i['plaque_speciale_lieu_date_presente']
    plaque = (vehicule_ou_materiel_agricole and not reception_r321_6) or travaux_publics_soumis_reception
    return {
        'obligation_plaque_speciale': plaque,
        'infraction_plaque_speciale': plaque and not plaque_speciale_lieu_date_presente,
    }


def r_r317_17(i):
    conducteur_engin_special = i['conducteur_engin_special']
    vitesse_max_construction_km_h = i['vitesse_max_construction_km_h']
    arrete_antivol_engin_viole = i['arrete_antivol_engin_viole']
    if vitesse_max_construction_km_h < 0:
        return None
    return {
        'infraction_antivol_engin_special': conducteur_engin_special and vitesse_max_construction_km_h <= 25 and arrete_antivol_engin_viole,
    }


def r_r317_27(i):
    vehicule_special_armees = i['vehicule_special_armees']
    appreciation_compatible_caracteristiques = i['appreciation_compatible_caracteristiques']
    return {
        'section_applicable_armees': vehicule_special_armees and appreciation_compatible_caracteristiques,
    }


def r_r318_3(i):
    appreciation_bruit_gene = i['appreciation_bruit_gene']
    dans_agglomeration = i['dans_agglomeration']
    vitesse_max_voie_km_h = i['vitesse_max_voie_km_h']
    niveau_sonore_depasse_arrete = i['niveau_sonore_depasse_arrete']
    echappement_silencieux_conforme = i['echappement_silencieux_conforme']
    echappement_interruptible_par_conducteur = i['echappement_interruptible_par_conducteur']
    operation_reduisant_echappement = i['operation_reduisant_echappement']
    emission_avertisseur_exclue = i['emission_avertisseur_exclue']
    arrete_non_respecte = i['arrete_non_respecte']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    if vitesse_max_voie_km_h < 0:
        return None
    limite = dans_agglomeration and vitesse_max_voie_km_h <= 50 and not emission_avertisseur_exclue
    niveau = limite and niveau_sonore_depasse_arrete
    echappement = not echappement_silencieux_conforme or echappement_interruptible_par_conducteur or operation_reduisant_echappement
    infraction = (not emission_avertisseur_exclue and (appreciation_bruit_gene or arrete_non_respecte)) or niveau or echappement
    return {
        'limite_sonore_arrete_applicable': limite,
        'manquement_niveau_sonore': niveau,
        'manquement_echappement': echappement,
        'infraction_bruit': infraction,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_r321_22(i):
    vehicule_conforme_type_avec_pv = i['vehicule_conforme_type_avec_pv']
    numero_ordre_serie = i['numero_ordre_serie']
    copie_pv_remise_acheteur = i['copie_pv_remise_acheteur']
    certificat_conformite_remis = i['certificat_conformite_remis']
    fabrique_hors_ue = i['fabrique_hors_ue']
    signature_representant_accredite = i['signature_representant_accredite']
    return {
        'manquement_remise': vehicule_conforme_type_avec_pv and not (numero_ordre_serie and copie_pv_remise_acheteur and certificat_conformite_remis),
        'manquement_signature': vehicule_conforme_type_avec_pv and fabrique_hors_ue and not signature_representant_accredite,
    }


def r_r322_5(i):
    jour_cession = i['jour_cession']
    jour_du_constat = i['jour_du_constat']
    assurance_conforme = i['assurance_conforme']
    declaration_cession_sans_transformation = i['declaration_cession_sans_transformation']
    personne_physique = i['personne_physique']
    permis_correspondant = i['permis_correspondant']
    domicile_declare = i['domicile_declare']
    ancien_certificat_barre_signe = i['ancien_certificat_barre_signe']
    visite_technique_requise = i['visite_technique_requise']
    conformite_visite_technique = i['conformite_visite_technique']
    maintien_en_circulation = i['maintien_en_circulation']
    certificat_obtenu_dans_conditions = i['certificat_obtenu_dans_conditions']
    if jour_du_constat < jour_cession:
        return None
    annee = jour_cession.year + (jour_cession.month == 12)
    mois = jour_cession.month % 12 + 1
    fin = datetime.date(annee, mois, min(jour_cession.day, calendar.monthrange(annee, mois)[1]))
    # Faute d'entrée sur le coupon ou le titre provisoire, on calcule la fenêtre temporelle.
    justificatifs = (assurance_conforme and declaration_cession_sans_transformation and (not personne_physique or permis_correspondant) and domicile_declare and ancien_certificat_barre_signe
                     and (not visite_technique_requise or conformite_visite_technique))
    provisoire = jour_du_constat <= fin
    return {
        'justificatifs_complets': justificatifs,
        'circulation_provisoire_possible': provisoire,
        'infraction_maintien_sans_certificat': maintien_en_circulation and not certificat_obtenu_dans_conditions and not provisoire,
    }


def r_r323_20(i):
    utilisation_hors_reglementation = i['utilisation_hors_reglementation']
    destinataire_autorise = i['destinataire_autorise']
    communication_historique_proprietaire = i['communication_historique_proprietaire']
    return {
        'utilisation_licite': not utilisation_hors_reglementation,
        'communication_licite': destinataire_autorise or communication_historique_proprietaire,
    }


def r_r325_1_2(i):
    emprise_aeroport_paris = i['emprise_aeroport_paris']
    return {
        'prefet_departement_competent': not emprise_aeroport_paris,
    }


def r_r325_5_1(i):
    infraction_vitres_r316_3 = i['infraction_vitres_r316_3']
    décision_prescrit_mise_en_conformité = i['décision_prescrit_mise_en_conformité']
    fiche_provisoire_établie = i['fiche_provisoire_établie']
    durée_fiche_jours = i['durée_fiche_jours']
    if durée_fiche_jours < 0:
        return None
    return {
        'décision_régulière': not infraction_vitres_r316_3 or décision_prescrit_mise_en_conformité,
        'fiche_provisoire_régulière': not fiche_provisoire_établie or (infraction_vitres_r316_3 and durée_fiche_jours <= 7),
    }


def r_r325_13(i):
    verification_vol_faite = i['verification_vol_faite']
    vehicule_vole_detecte = i['vehicule_vole_detecte']
    proprietaire_et_assureur_informes = i['proprietaire_et_assureur_informes']
    return {
        'prescription_irreguliere': not verification_vol_faite,
        'information_obligatoire_respectee': not vehicule_vole_detecte or proprietaire_et_assureur_informes,
    }


def r_r325_22(i):
    proprietaire_domicilie_dans_ressort = i['proprietaire_domicilie_dans_ressort']
    certificat_retire_immediatement = i['certificat_retire_immediatement']
    decision_par_maire_ou_apja_chef = i['decision_par_maire_ou_apja_chef']
    prescrit_article_l_325_1_2 = i['prescrit_article_l_325_1_2']
    residence_dans_departement_prefet = i['residence_dans_departement_prefet']
    ressort = residence_dans_departement_prefet if prescrit_article_l_325_1_2 else proprietaire_domicilie_dans_ressort
    garde = ressort and certificat_retire_immediatement
    return {
        'garde_par_proprietaire_applicable': garde,
        'autorite_maire': garde and decision_par_maire_ou_apja_chef and not prescrit_article_l_325_1_2,
        'autorite_prefet': garde and (prescrit_article_l_325_1_2 or not decision_par_maire_ou_apja_chef),
    }


def r_r325_49(i):
    identité_inconnue = i['identité_inconnue']
    demande_d_identification_jointe = i['demande_d_identification_jointe']
    recherches_ont_abouti = i['recherches_ont_abouti']
    expedition = identité_inconnue and demande_d_identification_jointe and recherches_ont_abouti
    return {
        'mise_en_demeure_expédiée': expedition,
        'frais_à_charge_du_requérant': expedition,
    }


def r_r326_13(i):
    changement_de_situation = i['changement_de_situation']
    liste_mise_à_jour = i['liste_mise_à_jour']
    décision_suspension_ou_radiation = i['décision_suspension_ou_radiation']
    décision_en_vigueur = i['décision_en_vigueur']
    décision_consultable = i['décision_consultable']
    return {
        'mise_à_jour_régulière': not (changement_de_situation or décision_suspension_ou_radiation) or liste_mise_à_jour,
        'décision_consultable_régulière': décision_consultable == (décision_suspension_ou_radiation and décision_en_vigueur),
    }


def r_r327_2(i):
    immobilisation_pour_dommages_graves = i['immobilisation_pour_dommages_graves']
    constat_informé_ministre = i['constat_informé_ministre']
    expert_r326_11_examen = i['expert_r326_11_examen']
    présomption_dangerosité_infirmée = i['présomption_dangerosité_infirmée']
    rapport_expert_envoyé_électroniquement = i['rapport_expert_envoyé_électroniquement']
    mois_depuis_rapport_expert = i['mois_depuis_rapport_expert']
    véhicule_techniquement_réparable = i['véhicule_techniquement_réparable']
    réparations_listées = i['réparations_listées']
    réparations_sécurité_attestées = i['réparations_sécurité_attestées']
    mois_depuis_rapport_attestation = i['mois_depuis_rapport_attestation']
    if min(mois_depuis_rapport_expert, mois_depuis_rapport_attestation) < 0:
        return None
    rapport = expert_r326_11_examen and rapport_expert_envoyé_électroniquement and mois_depuis_rapport_expert <= 6
    attestation = réparations_sécurité_attestées and mois_depuis_rapport_attestation <= 6
    # Le titre non remis déclenche une opposition, sans entrée sur son inscription.
    return {
        'informations_régulières': not immobilisation_pour_dommages_graves or constat_informé_ministre,
        'levée_après_infirmation': rapport and présomption_dangerosité_infirmée,
        'délai_rapport_expert_respecté': rapport,
        'délai_attestation_respecté': attestation,
        'liste_réparations_régulière': not (expert_r326_11_examen and not présomption_dangerosité_infirmée and véhicule_techniquement_réparable) or réparations_listées,
        'levée_après_attestation': attestation,
    }


def r_r342_4(i):
    agent_opj_ou_gendarme_ou_policier = i['agent_opj_ou_gendarme_ou_policier']
    volontaire_gendarmerie_ou_cadre_mahorais_assermente = i['volontaire_gendarmerie_ou_cadre_mahorais_assermente']
    fonctionnaire_ponts_chaussees_ou_eaux_forets = i['fonctionnaire_ponts_chaussees_ou_eaux_forets']
    inspecteur_douane_ou_travail_competence = i['inspecteur_douane_ou_travail_competence']
    infraction_prevue_immobilisation = i['infraction_prevue_immobilisation']
    appréciation_nécessité_faire_cesser_sans_delai = i['appréciation_nécessité_faire_cesser_sans_delai']
    urgence = infraction_prevue_immobilisation and appréciation_nécessité_faire_cesser_sans_delai
    agents = (agent_opj_ou_gendarme_ou_policier or volontaire_gendarmerie_ou_cadre_mahorais_assermente) and urgence
    inspecteurs = inspecteur_douane_ou_travail_competence and urgence
    return {
        'prescrit_par_agents_urgence': agents,
        'prescrit_par_ponts_chaussees_ou_eaux_forets': fonctionnaire_ponts_chaussees_ou_eaux_forets,
        'prescrit_par_inspecteurs_competence': inspecteurs,
        'peut_prescrire_immobilisation': agents or fonctionnaire_ponts_chaussees_ou_eaux_forets or inspecteurs,
    }


def r_r411_6(i):
    pouvoir_conféré_au_préfet = i['pouvoir_conféré_au_préfet']
    dans_paris = i['dans_paris']
    return {
        'exercé_par_préfet_de_police': pouvoir_conféré_au_préfet and dans_paris,
        'exercé_par_préfet_ordinaire': pouvoir_conféré_au_préfet and not dans_paris,
    }


def r_r411_8(i):
    dans_limite_des_pouvoirs = i['dans_limite_des_pouvoirs']
    appréciation_sécurité_circulation_exige = i['appréciation_sécurité_circulation_exige']
    autorité_préfet_ou_maire = i['autorité_préfet_ou_maire']
    appréciation_intérêt_ordre_public = i['appréciation_intérêt_ordre_public']
    arrêté_cd_ou_maire_fondé_premier_alinéa = i['arrêté_cd_ou_maire_fondé_premier_alinéa']
    voie_classée_grande_circulation = i['voie_classée_grande_circulation']
    avis_du_préfet_recueilli = i['avis_du_préfet_recueilli']
    return {
        'mesure_plus_rigoureuse_admise': dans_limite_des_pouvoirs and (appréciation_sécurité_circulation_exige or (autorité_préfet_ou_maire and appréciation_intérêt_ordre_public)),
        'procédure_avis_préfet_respectée': not (arrêté_cd_ou_maire_fondé_premier_alinéa and voie_classée_grande_circulation) or avis_du_préfet_recueilli,
    }


def r_r411_20(i):
    route_nationale = i['route_nationale']
    route_departementale = i['route_departementale']
    route_corse_l4424_30 = i['route_corse_l4424_30']
    route_forestiere_domaine_national = i['route_forestiere_domaine_national']
    route_forestiere_departemental = i['route_forestiere_departemental']
    route_forestiere_communale = i['route_forestiere_communale']
    forestiere = route_forestiere_domaine_national or route_forestiere_departemental or route_forestiere_communale
    return {
        'barrieres_prefet': route_forestiere_domaine_national or (not forestiere and route_nationale),
        'barrieres_president_conseil_departemental': route_forestiere_departemental or (not forestiere and route_departementale),
        'barrieres_president_conseil_executif_corse': not forestiere and route_corse_l4424_30,
        'barrieres_maire': route_forestiere_communale or not (forestiere or route_nationale or route_departementale or route_corse_l4424_30),
    }


def r_r411_27(i):
    mesure_temporaire_nationale = i['mesure_temporaire_nationale']
    mesure_categorie_vehicules = i['mesure_categorie_vehicules']
    publiee_au_journal_officiel = i['publiee_au_journal_officiel']
    mesure_r411_19_pollution = i['mesure_r411_19_pollution']
    return {
        'dispense_signalisation': mesure_r411_19_pollution or (publiee_au_journal_officiel and (mesure_temporaire_nationale or mesure_categorie_vehicules)),
    }


def r_r412_10(i):
    avertissement_non_donné = i['avertissement_non_donné']
    changement_de_direction = i['changement_de_direction']
    suspension_limitée_hors_activité_professionnelle = i['suspension_limitée_hors_activité_professionnelle']
    infraction = avertissement_non_donné and changement_de_direction
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'suspension_hors_activité_professionnelle': infraction and suspension_limitée_hors_activité_professionnelle,
        'réduction_de_points': 3 if infraction else None,
    }


def r_r412_6_3(i):
    activateur_titulaire_permis_catégorie = i['activateur_titulaire_permis_catégorie']
    contrôle_manoeuvre_et_capacité_arrêt = i['contrôle_manoeuvre_et_capacité_arrêt']
    élève_sous_surveillance_constante_conduite_accompagnée = i['élève_sous_surveillance_constante_conduite_accompagnée']
    activation_à_distance = i['activation_à_distance']
    contrôleur_hors_du_véhicule = i['contrôleur_hors_du_véhicule']
    distance_contrôleur_mètres = i['distance_contrôleur_mètres']
    contrôleur_champ_vision_réduit = i['contrôleur_champ_vision_réduit']
    seule_fin_contrôle_manoeuvre = i['seule_fin_contrôle_manoeuvre']
    if distance_contrôleur_mètres < 0:
        return None
    controle = contrôle_manoeuvre_et_capacité_arrêt and (activateur_titulaire_permis_catégorie or élève_sous_surveillance_constante_conduite_accompagnée)
    controle_exterieur = activation_à_distance and contrôleur_hors_du_véhicule
    infraction = not controle or (controle_exterieur and (distance_contrôleur_mètres > 6 or contrôleur_champ_vision_réduit))
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
        'téléphone_en_main_autorisé': contrôleur_hors_du_véhicule and seule_fin_contrôle_manoeuvre,
    }


def r_r412_30(i):
    feu_rouge_fixe_ou_clignotant = i['feu_rouge_fixe_ou_clignotant']
    arrêt_absolu_effectué = i['arrêt_absolu_effectué']
    dépasse_limite_arrêt = i['dépasse_limite_arrêt']
    transport_exceptionnel_escorte_engagé_au_vert = i['transport_exceptionnel_escorte_engagé_au_vert']
    piste_cycle_contiguë_passage_piétons_feu = i['piste_cycle_contiguë_passage_piétons_feu']
    feu_piétons_non_respecté = i['feu_piétons_non_respecté']
    signalisation_spécifique_cycles = i['signalisation_spécifique_cycles']
    ligne = feu_rouge_fixe_ou_clignotant and not transport_exceptionnel_escorte_engagé_au_vert and (not arrêt_absolu_effectué or dépasse_limite_arrêt)
    piste = piste_cycle_contiguë_passage_piétons_feu and not signalisation_spécifique_cycles and feu_piétons_non_respecté
    infraction = ligne or piste
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'réduction_de_points': 4 if infraction else None,
    }


def r_r413_15(i):
    appareil_de_nature_à_déceler_ou_perturber_contrôle = i['appareil_de_nature_à_déceler_ou_perturber_contrôle']
    dispositif_avertissant_localisation_contrôle = i['dispositif_avertissant_localisation_contrôle']
    détient_ou_transporte = i['détient_ou_transporte']
    fait_usage = i['fait_usage']
    appareil_placé_sur_véhicule = i['appareil_placé_sur_véhicule']
    infraction = (appareil_de_nature_à_déceler_ou_perturber_contrôle or dispositif_avertissant_localisation_contrôle) and (détient_ou_transporte or fait_usage)
    return {
        'infraction': infraction,
        'classe_de_contravention': 5 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'réduction_de_points': 6 if infraction else None,
        'confiscation_dispositif_de_plein_droit': infraction,
        'confiscation_véhicule_possible': infraction and appareil_placé_sur_véhicule,
    }


def r_r414_4(i):
    effectue_depassement = i['effectue_depassement']
    appréciation_retour_sans_gene = i['appréciation_retour_sans_gene']
    appréciation_vitesse_relative_suffisante = i['appréciation_vitesse_relative_suffisante']
    sur_le_point_d_etre_depasse = i['sur_le_point_d_etre_depasse']
    avertit_intention = i['avertit_intention']
    distance_laterale_metres = i['distance_laterale_metres']
    en_agglomeration = i['en_agglomeration']
    usager_liste_vulnerable = i['usager_liste_vulnerable']
    if distance_laterale_metres < 0:
        return None
    conditions = effectue_depassement and (not appréciation_retour_sans_gene or not appréciation_vitesse_relative_suffisante or sur_le_point_d_etre_depasse)
    avertissement = effectue_depassement and not avertit_intention
    distance = effectue_depassement and usager_liste_vulnerable and distance_laterale_metres < (1 if en_agglomeration else Fraction(3, 2))
    infraction = conditions or avertissement or distance
    return {
        'infraction_conditions_depassement': conditions,
        'infraction_avertissement': avertissement,
        'infraction_distance_laterale': distance,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
    }


def r_r416_11(i):
    vehicule_a_moteur = i['vehicule_a_moteur']
    de_nuit = i['de_nuit']
    appréciation_visibilite_insuffisante_jour = i['appréciation_visibilite_insuffisante_jour']
    eclairage_allume = i['eclairage_allume']
    signalisation_presente = i['signalisation_presente']
    lieu_sans_eclairage_public = i['lieu_sans_eclairage_public']
    infraction = vehicule_a_moteur and (de_nuit or appréciation_visibilite_insuffisante_jour) and not (eclairage_allume or signalisation_presente) and lieu_sans_eclairage_public
    return {
        'infraction_circulation_sombre': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r416_17(i):
    de_jour = i['de_jour']
    motocyclette_ou_cyclomoteur = i['motocyclette_ou_cyclomoteur']
    feux_croisement_ou_diurne_allumes = i['feux_croisement_ou_diurne_allumes']
    derogation_arrete = i['derogation_arrete']
    infraction = de_jour and motocyclette_ou_cyclomoteur and not (feux_croisement_ou_diurne_allumes or derogation_arrete)
    return {
        'infraction_feux_jour': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r417_11(i):
    vehicule_motorise_non_exclu = i['vehicule_motorise_non_exclu']
    voie_reservee_categorie = i['voie_reservee_categorie']
    necessite_absolue = i['necessite_absolue']
    surface_max_m2 = i['surface_max_m2']
    zone_touristique = i['zone_touristique']
    place_reservee_handicap = i['place_reservee_handicap']
    vehicule_porte_carte = i['vehicule_porte_carte']
    place_reservee_transport_fonds = i['place_reservee_transport_fonds']
    vehicule_transport_fonds = i['vehicule_transport_fonds']
    sur_passage_pietons = i['sur_passage_pietons']
    au_droit_bande_eveil = i['au_droit_bande_eveil']
    bande_signale_quai_transport_public = i['bande_signale_quai_transport_public']
    pres_feux_ou_panneaux = i['pres_feux_ou_panneaux']
    appréciation_gabarit_masque_signalisation = i['appréciation_gabarit_masque_signalisation']
    sur_trottoir = i['sur_trottoir']
    trottoir_motocyclette_tricycle_cyclomoteur = i['trottoir_motocyclette_tricycle_cyclomoteur']
    sur_voie_verte = i['sur_voie_verte']
    vehicule_autorise_voie_verte = i['vehicule_autorise_voie_verte']
    sur_bande_ou_piste_cyclable = i['sur_bande_ou_piste_cyclable']
    sur_5m_amont_passage_pietons = i['sur_5m_amont_passage_pietons']
    emplacement_materialise_passage = i['emplacement_materialise_passage']
    au_droit_bouche_incendie = i['au_droit_bouche_incendie']
    if surface_max_m2 < 0:
        return None
    general = ((voie_reservee_categorie and not necessite_absolue) or (surface_max_m2 > 20 and zone_touristique)
               or (place_reservee_handicap and not vehicule_porte_carte) or (place_reservee_transport_fonds and not vehicule_transport_fonds) or sur_passage_pietons
               or (au_droit_bande_eveil and not bande_signale_quai_transport_public) or (pres_feux_ou_panneaux and appréciation_gabarit_masque_signalisation))
    motorise = vehicule_motorise_non_exclu and ((sur_trottoir and not trottoir_motocyclette_tricycle_cyclomoteur) or (sur_voie_verte and not vehicule_autorise_voie_verte)
                      or sur_bande_ou_piste_cyclable or (sur_5m_amont_passage_pietons and not emplacement_materialise_passage) or au_droit_bouche_incendie)
    infraction = general or motorise
    return {
        'stationnement_tres_genant': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r431_6(i):
    conducteur = i['conducteur']
    vehicule_vise = i['vehicule_vise']
    roule_de_front = i['roule_de_front']
    return {
        'contravention_deuxieme_classe': conducteur and vehicule_vise and roule_de_front,
    }


def r_r432_3(i):
    autoroute_ou_route_express = i['autoroute_ou_route_express']
    vehicule_facilites_passage = i['vehicule_facilites_passage']
    avertisseurs_speciaux = i['avertisseurs_speciaux']
    mission_necessite = i['mission_necessite']
    mise_en_danger = i['mise_en_danger']
    regle_visee_r432_3 = i['regle_visee_r432_3']
    return {
        'exemption_r432_3': autoroute_ou_route_express and vehicule_facilites_passage and avertisseurs_speciaux and mission_necessite and not mise_en_danger and regle_visee_r432_3,
    }


def r_r433_7(i):
    vehicule_vise = i['vehicule_vise']
    besoins_locaux_personnes = i['besoins_locaux_personnes']
    securite_personnes_environnement = i['securite_personnes_environnement']
    autorisation_prefectorale = i['autorisation_prefectorale']
    autorisation_presentee = i['autorisation_presentee']
    prescriptions_respectees = i['prescriptions_respectees']
    non_respect_poids = i['non_respect_poids']
    non_respect_charge_essieu = i['non_respect_charge_essieu']
    non_respect_itineraire = i['non_respect_itineraire']
    non_respect_passage_niveau = i['non_respect_passage_niveau']
    non_respect_autre = i['non_respect_autre']
    depassement_dimensions_ou_personnes_pct = i['depassement_dimensions_ou_personnes_pct']
    autorise = vehicule_vise and autorisation_prefectorale
    hors_limite = depassement_dimensions_ou_personnes_pct > 20
    autre = non_respect_autre or depassement_dimensions_ou_personnes_pct > 0
    violation = not prescriptions_respectees or any((non_respect_poids, non_respect_charge_essieu, non_respect_itineraire, non_respect_passage_niveau, autre))
    return {
        'autorisation_possible': vehicule_vise and besoins_locaux_personnes and securite_personnes_environnement,
        'contravention_cinquieme_sans_autorisation': vehicule_vise and not autorisation_prefectorale,
        'contravention_quatrieme_poids_essieu': autorise and (non_respect_poids or non_respect_charge_essieu),
        'contravention_cinquieme_itineraire_pn': autorise and (non_respect_itineraire or non_respect_passage_niveau),
        'contravention_quatrieme_autre': autorise and autre and not hors_limite,
        'contravention_cinquieme_dimensions_personnes': autorise and hors_limite,
        'immobilisation_possible': vehicule_vise and (not autorisation_prefectorale or not autorisation_presentee or violation),
    }
