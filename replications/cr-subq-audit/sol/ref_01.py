import calendar
import datetime
from fractions import Fraction


def r_l110_3(i):
    route_grande_circulation = i['route_grande_circulation']
    projet_modification_caracteristiques = i['projet_modification_caracteristiques']
    communique_avant_mise_en_oeuvre = i['communique_avant_mise_en_oeuvre']
    return {
        'obligation_communication_respectee': not (route_grande_circulation and projet_modification_caracteristiques) or communique_avant_mise_en_oeuvre,
    }


def r_l130_9_1(i):
    # Un délai nul représente la destruction immédiate, sans exception pénale fournie.
    voie_reservee = i['voie_reservee']
    arrete_representant_etat_autorise = i['arrete_representant_etat_autorise']
    agents_habilites = i['agents_habilites']
    duree_conservation_jours_ouvres = i['duree_conservation_jours_ouvres']
    vehicule_verifie = i['vehicule_verifie']
    if duree_conservation_jours_ouvres < 0:
        return None
    return {
        'dispositif_autorise': voie_reservee and arrete_representant_etat_autorise and agents_habilites,
        'conservation_conforme': (duree_conservation_jours_ouvres == 0 if vehicule_verifie else duree_conservation_jours_ouvres <= 8),
    }


def r_l224_6(i):
    permis_non_presentable = i['permis_non_presentable']
    heures_mise_a_disposition = i['heures_mise_a_disposition']
    if heures_mise_a_disposition is not None and heures_mise_a_disposition < 0:
        return None
    return {
        'obligation_24h_respectee': not permis_non_presentable or (heures_mise_a_disposition is not None and heures_mise_a_disposition <= 24),
    }


def r_l225_2(i):
    # Le cas d'interdiction définitive suit l'échéance spécifique du IV pour les informations du I.
    nouvelle_decision_avant_evaluation = i['nouvelle_decision_avant_evaluation']
    condamnation_ou_composition = i['condamnation_ou_composition']
    amende_forfaitaire = i['amende_forfaitaire']
    mesure_administrative = i['mesure_administrative']
    info_7_points = i['info_7_points']
    permis_sollicite_non_delivre = i['permis_sollicite_non_delivre']
    interdiction_definitive = i['interdiction_definitive']
    mesure_administrative_annulee = i['mesure_administrative_annulee']
    date_depart_condamnation_ou_composition = i['date_depart_condamnation_ou_composition']
    date_depart_amende = i['date_depart_amende']
    date_depart_mesure_administrative = i['date_depart_mesure_administrative']
    date_depart_info_7 = i['date_depart_info_7']
    date_enregistrement_demande = i['date_enregistrement_demande']
    date_annulation = i['date_annulation']
    date_naissance = i['date_naissance']
    date_evaluation = i['date_evaluation']

    def echeance_atteinte(depart, annees):
        if depart is None or depart > date_evaluation or depart.year + annees > 9999:
            return False
        annee = depart.year + annees
        jour = min(depart.day, calendar.monthrange(annee, depart.month)[1])
        return date_evaluation >= datetime.date(annee, depart.month, jour)

    if date_naissance is not None and date_naissance > date_evaluation:
        return None
    sans_interruption = not interdiction_definitive and not nouvelle_decision_avant_evaluation
    ordinaire = sans_interruption and not info_7_points and (
        (condamnation_ou_composition and echeance_atteinte(date_depart_condamnation_ou_composition, 10))
        or (amende_forfaitaire and echeance_atteinte(date_depart_amende, 10))
        or (mesure_administrative and echeance_atteinte(date_depart_mesure_administrative, 10))
    )
    reduit = (
        sans_interruption and info_7_points and echeance_atteinte(date_depart_info_7, 3)
    ) or (
        permis_sollicite_non_delivre and echeance_atteinte(date_enregistrement_demande, 2)
    )
    return {
        'effacement_a_echeance': ordinaire or reduit,
        'effacement_annulation': mesure_administrative_annulee and date_annulation is not None and date_annulation <= date_evaluation,
        'effacement_80_ans': interdiction_definitive and echeance_atteinte(date_naissance, 80),
    }


def r_l235_1(i):
    # La condition de propriété du 8° est lue comme applicable à la confiscation obligatoire.
    conduit_ou_accompagne = i['conduit_ou_accompagne']
    usage_stupefiants_analyse = i['usage_stupefiants_analyse']
    seuil_alcool_du_code_atteint = i['seuil_alcool_du_code_atteint']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    decision_motivee_ne_pas_confisquer = i['decision_motivee_ne_pas_confisquer']
    appréciation_immobilisation = i['appréciation_immobilisation']
    delit = conduit_ou_accompagne and usage_stupefiants_analyse
    aggrave = delit and seuil_alcool_du_code_atteint
    return {
        'delit_stupefiants': delit,
        'delit_stupefiants_alcool': aggrave,
        'emprisonnement_ans': 5 if aggrave else 3 if delit else 0,
        'amende': Fraction(15000 if aggrave else 9000 if delit else 0),
        'suspension_plafond_ans': 5 if delit else 0,
        'confiscation_obligatoire': aggrave and est_proprietaire_vehicule and not decision_motivee_ne_pas_confisquer,
        'immobilisation_prescrite': delit and appréciation_immobilisation,
        'reduction_points_pour_cent': 75 if aggrave else 50 if delit else 0,
    }


def r_l317_4(i):
    plaque_ne_correspond_pas = i['plaque_ne_correspond_pas']
    limitation_suspension_hors_pro = i['limitation_suspension_hors_pro']
    return {
        'delit': plaque_ne_correspond_pas,
        'emprisonnement_ans': 5 if plaque_ne_correspond_pas else 0,
        'amende': Fraction(3750 if plaque_ne_correspond_pas else 0),
        'suspension_plafond_ans': 3 if plaque_ne_correspond_pas else 0,
        'suspension_limitee_hors_pro': plaque_ne_correspond_pas and limitation_suspension_hors_pro,
        'confiscation_encourue': plaque_ne_correspond_pas,
        'reduction_points_moitie': plaque_ne_correspond_pas,
    }


def r_l321_2(i):
    # Les peines de L. 321-1 ne figurent pas dans le paquet. Zéro signale un montant ou une durée non renseignés.
    tentative_commise = i['tentative_commise']
    infraction_visee = i['infraction_visee']
    return {
        'tentative_punissable': tentative_commise and infraction_visee,
        'emprisonnement_applicable_mois': 0,
        'amende_applicable': Fraction(0),
    }


def r_l322_1(i):
    amende_majoree_emise = i['amende_majoree_emise']
    amende_payee = i['amende_payee']
    reclamation_recevable = i['reclamation_recevable']
    adresse_nouvelle_declaree = i['adresse_nouvelle_declaree']
    titre_executoire_emis = i['titre_executoire_emis']
    titre_paye = i['titre_paye']
    delit_confiscation_encourue = i['delit_confiscation_encourue']
    autorisation_procureur = i['autorisation_procureur']
    return {
        'opposition_amende_possible': amende_majoree_emise,
        'opposition_levee_amende': amende_majoree_emise and (amende_payee or (reclamation_recevable and adresse_nouvelle_declaree)),
        'opposition_titre_possible': titre_executoire_emis and not titre_paye,
        'inscription_opposition_delit': delit_confiscation_encourue and autorisation_procureur,
    }


def r_l326_2(i):
    condamnation_infraction_listee = i['condamnation_infraction_listee']
    appréciation_delit_assimile = i['appréciation_delit_assimile']
    return {
        'exclusion_qualite_expert': condamnation_infraction_listee or appréciation_delit_assimile,
    }


def r_l327_2(i):
    cession_acceptee = i['cession_acceptee']
    acheteur_professionnel = i['acheteur_professionnel']
    voiture_ou_camionnette = i['voiture_ou_camionnette']
    destination_destruction_ou_pieces = i['destination_destruction_ou_pieces']
    reparation = i['reparation']
    rapport_expert_securite = i['rapport_expert_securite']
    return {
        'transmission_certificat_requise': cession_acceptee,
        'vente_professionnel_conforme': not cession_acceptee or acheteur_professionnel,
        'remise_centre_vhu_requise': cession_acceptee and voiture_ou_camionnette and destination_destruction_ou_pieces,
        'remise_en_circulation_permise': cession_acceptee and reparation and rapport_expert_securite,
    }


def r_l329_15(i):
    agent_habilite = i['agent_habilite']
    documents_informatises = i['documents_informatises']
    donnees_a_exploiter = i['donnees_a_exploiter']
    return {
        'acces_logiciels_algorithmes': agent_habilite and documents_informatises,
        'assistance_operateur_demandable': agent_habilite and documents_informatises and donnees_a_exploiter,
    }


def r_l329_33(i):
    manquement_reception = i['manquement_reception']
    manquement_tromperie = i['manquement_tromperie']
    manquement_etiquetage_pneus = i['manquement_etiquetage_pneus']
    manquement_eclairage = i['manquement_eclairage']
    return {
        'mesures_sanctions_decidables': manquement_reception or manquement_tromperie or manquement_etiquetage_pneus or manquement_eclairage,
    }


def r_l329_47(i):
    obstacle_aux_fonctions_des_agents = i['obstacle_aux_fonctions_des_agents']
    violation_article_329_11 = i['violation_article_329_11']
    delit = obstacle_aux_fonctions_des_agents and violation_article_329_11
    return {
        'délit_obstacle_constitué': delit,
        'emprisonnement_obstacle_mois': 6 if delit else 0,
        'amende_obstacle': Fraction(100000 if delit else 0),
    }


def r_l330_7(i):
    usage_de_faux_nom_ou_fausse_qualité = i['usage_de_faux_nom_ou_fausse_qualité']
    relevé_concernant_un_tiers = i['relevé_concernant_un_tiers']
    donnée_personnelle_non_prévue_obtenue = i['donnée_personnelle_non_prévue_obtenue']
    return {
        'infraction_constituée': (usage_de_faux_nom_ou_fausse_qualité and relevé_concernant_un_tiers) or donnée_personnelle_non_prévue_obtenue,
    }


def r_l411_5(i):
    département_hauts_de_seine_seine_saint_denis_ou_val_de_marne = i['département_hauts_de_seine_seine_saint_denis_ou_val_de_marne']
    route_à_grande_circulation = i['route_à_grande_circulation']
    return {
        'police_de_la_voie_relève_du_représentant_de_l_état': département_hauts_de_seine_seine_saint_denis_ou_val_de_marne and route_à_grande_circulation,
    }


def r_l413_3(i):
    # Les peines de L. 413-2 ne figurent pas dans le paquet. Zéro signale un montant ou une durée non renseignés.
    return {
        'peine_tentative_emprisonnement_ans': 0,
        'amende_tentative': Fraction(0),
    }


def r_l419_1(i):
    conducteur_de_véhicule = i['conducteur_de_véhicule']
    contraventions_péage_sur_période_12_mois = i['contraventions_péage_sur_période_12_mois']
    dont_transigées_529_6 = i['dont_transigées_529_6']
    if not 0 <= dont_transigées_529_6 <= contraventions_péage_sur_période_12_mois:
        return None
    habituel = conducteur_de_véhicule and contraventions_péage_sur_période_12_mois - dont_transigées_529_6 > 5
    return {
        'élusion_habituelle_constatée': habituel,
        'amende_élusion_péage': Fraction(7500 if habituel else 0),
    }


def r_r121_1(i):
    employeur_de_conducteur_routier = i['employeur_de_conducteur_routier']
    employeur_de_conducteurs_intérêt_général_en_urgence = i['employeur_de_conducteurs_intérêt_général_en_urgence']
    instruction_incompatible_avec_vitesses_maximales = i['instruction_incompatible_avec_vitesses_maximales']
    instruction_donnée_directement_ou_indirectement = i['instruction_donnée_directement_ou_indirectement']
    return {
        'contravention_5e_classe_encourue': employeur_de_conducteur_routier and not employeur_de_conducteurs_intérêt_général_en_urgence and instruction_incompatible_avec_vitesses_maximales and instruction_donnée_directement_ou_indirectement,
    }


def r_r130_1_1(i):
    opj_adjoint_art_21_1_1_bis_1_ter = i['opj_adjoint_art_21_1_1_bis_1_ter']
    contravention_exclue_de_la_liste_r130_1_1 = i['contravention_exclue_de_la_liste_r130_1_1']
    return {
        'constat_par_opj_adjoint_admis': opj_adjoint_art_21_1_1_bis_1_ter and not contravention_exclue_de_la_liste_r130_1_1,
    }


def r_r130_10(i):
    réserviste_ou_élève_gendarme_sous_commandement = i['réserviste_ou_élève_gendarme_sous_commandement']
    réserviste_ou_policier_auxiliaire_sous_commandement = i['réserviste_ou_policier_auxiliaire_sous_commandement']
    militaire_habilité_acheminement = i['militaire_habilité_acheminement']
    agent_police_municipale_ou_garde_champêtre_sur_territoire_communal = i['agent_police_municipale_ou_garde_champêtre_sur_territoire_communal']
    voie_est_autoroute = i['voie_est_autoroute']
    return {
        'peut_régler_la_circulation': réserviste_ou_élève_gendarme_sous_commandement or réserviste_ou_policier_auxiliaire_sous_commandement or militaire_habilité_acheminement or (agent_police_municipale_ou_garde_champêtre_sur_territoire_communal and not voie_est_autoroute),
    }


def r_r211_2(i):
    conduit_cyclomoteur_ou_quadricycle = i['conduit_cyclomoteur_ou_quadricycle']
    age = i['age']
    date_naissance = i['date_naissance']
    titre_conduite_valide = i['titre_conduite_valide']
    appréciation_immobilisation = i['appréciation_immobilisation']
    if age < 0:
        return None
    infraction = conduit_cyclomoteur_ou_quadricycle and (age < 14 or (date_naissance > datetime.date(1987, 12, 31) and not titre_conduite_valide))
    return {
        'contravention_R211_2': infraction,
        'sanction_amende_2e_classe': infraction,
        'immobilisation_prescrite': infraction and appréciation_immobilisation,
    }


def r_r212_3_1(i):
    # L'équivalence du titre de pays tiers suppose que l'État réglemente la profession. Le délai vise la mesure imposée par le préfet.
    etat_reglemente_profession = i['etat_reglemente_profession']
    attestation_competences_ou_titre = i['attestation_competences_ou_titre']
    experience_pro_1_an_sur_10_ans = i['experience_pro_1_an_sur_10_ans']
    titre_formation_reconnu_UE = i['titre_formation_reconnu_UE']
    difference_substantielle = i['difference_substantielle']
    experience_couvre_difference = i['experience_couvre_difference']
    duree_stage_mois = i['duree_stage_mois']
    delai_mise_en_oeuvre_mois = i['delai_mise_en_oeuvre_mois']
    titre_pays_tiers_reconnu_equivalence = i['titre_pays_tiers_reconnu_equivalence']
    experience_3_ans_etat_equivalence = i['experience_3_ans_etat_equivalence']
    if min(duree_stage_mois, delai_mise_en_oeuvre_mois) < 0:
        return None
    general = (attestation_competences_ou_titre or titre_formation_reconnu_UE) and (etat_reglemente_profession or experience_pro_1_an_sur_10_ans)
    tiers = titre_pays_tiers_reconnu_equivalence and experience_3_ans_etat_equivalence
    compensation = (general or tiers) and difference_substantielle and not experience_couvre_difference
    return {
        'reconnaissance_qualification': general or tiers,
        'reconnaissance_pays_tiers': tiers,
        'mesure_compensation_requise': compensation,
        'stage_dans_limite': not compensation or duree_stage_mois <= 12,
        'delai_mise_en_oeuvre_respecte': not compensation or delai_mise_en_oeuvre_mois <= 6,
    }


def r_r221_14(i):
    appréciation_etat_sante_incompatible = i['appréciation_etat_sante_incompatible']
    accident_corporel_implique = i['accident_corporel_implique']
    mesure_alcool_stup_avant_restitution = i['mesure_alcool_stup_avant_restitution']
    return {
        'controle_medical_enjoignable': appréciation_etat_sante_incompatible or accident_corporel_implique or mesure_alcool_stup_avant_restitution,
    }


def r_r223_2(i):
    retraits_simultanes = i['retraits_simultanes']
    if any(points < 0 for points in retraits_simultanes):
        return None
    total = sum(retraits_simultanes)
    return {
        'retrait_retenu_points': min(total, 8),
        'plafond_huit_points_applique': total > 8,
    }


def r_r223_5(i):
    jours_consecutifs = i['jours_consecutifs']
    if jours_consecutifs < 0:
        return None
    return {
        'duree_stage_conforme': jours_consecutifs == 2,
    }


def r_r224_14(i):
    mesure_suspension_ou_retrait = i['mesure_suspension_ou_retrait']
    categorie_detenue = i['categorie_detenue']
    return {
        'mesure_applicable_categorie': mesure_suspension_ou_retrait and categorie_detenue,
    }


def r_r224_19(i):
    suspension_ordonnee = i['suspension_ordonnee']
    contravention_peine_suspension = i['contravention_peine_suspension']
    return {
        'avertissement_possible': not suspension_ordonnee and contravention_peine_suspension,
    }


def r_r224_22(i):
    aptitude_medicale_constatee = i['aptitude_medicale_constatee']
    examen_psychotechnique_realise = i['examen_psychotechnique_realise']
    resultats_transmis_avant_avis = i['resultats_transmis_avant_avis']
    avis_emis = i['avis_emis']
    return {
        'psychotechnique_conforme': not aptitude_medicale_constatee or (examen_psychotechnique_realise and resultats_transmis_avant_avis),
        'avis_apres_resultats': avis_emis and (not aptitude_medicale_constatee or (examen_psychotechnique_realise and resultats_transmis_avant_avis)),
    }


def r_r225_6(i):
    # L'entrée de communication désigne l'autorité compétente selon le domicile.
    communication_par_prefet_ou_consulat = i['communication_par_prefet_ou_consulat']
    mois_depuis_emission = i['mois_depuis_emission']
    if mois_depuis_emission < 0:
        return None
    return {
        'communication_releve_conforme': communication_par_prefet_ou_consulat,
        'attestation_valide_titre_conduite': mois_depuis_emission <= 4,
    }


def r_r235_9(i):
    résultats_dépistage_joints = i['résultats_dépistage_joints']
    destinataire_habilité = i['destinataire_habilité']
    tube_R235_7_conservé = i['tube_R235_7_conservé']
    return {
        'envoi_conforme': résultats_dépistage_joints and destinataire_habilité,
        'tube_conservé_par_destinataire': destinataire_habilité and tube_R235_7_conservé,
    }


def r_r311_3(i):
    infraction_au_titre = i['infraction_au_titre']
    mauvais_état_véhicule = i['mauvais_état_véhicule']
    appréciation_danger_important = i['appréciation_danger_important']
    appréciation_menace_intégrité_chaussée = i['appréciation_menace_intégrité_chaussée']
    return {
        'immobilisation_possible': infraction_au_titre and mauvais_état_véhicule and (appréciation_danger_important or appréciation_menace_intégrité_chaussée),
    }


def r_r312_4(i):
    # Les codes de configuration suivent la numérotation des I et II. Les dérogations d'équipement sont absentes de l'interface.
    configuration = i['configuration']
    poids_total_autorisé = i['poids_total_autorisé']
    ensemble_routier = i['ensemble_routier']
    poids_total_roulant_autorisé = i['poids_total_roulant_autorisé']
    ptra_configuration = i['ptra_configuration']
    transport_national = i['transport_national']
    cyclomoteur_trois_roues = i['cyclomoteur_trois_roues']
    poids_à_vide_kg = i['poids_à_vide_kg']
    charge_utile_kg = i['charge_utile_kg']
    dépassement_plus_5_pourcent = i['dépassement_plus_5_pourcent']
    dépassement_plus_20_pourcent_cyclo = i['dépassement_plus_20_pourcent_cyclo']
    tranches_entamées = i['tranches_entamées']
    if min(poids_total_autorisé, poids_total_roulant_autorisé, poids_à_vide_kg, charge_utile_kg, tranches_entamées) < 0:
        return None
    limite_ptac = {1: 19, 2: 26, 3: 32, 4: 32, 5: 38, 6: 28}.get(configuration)
    limite_ptra = {1: 38, 2: 40, 3: 42, 4: 44}.get(ptra_configuration)
    if transport_national and ptra_configuration in (2, 3, 4):
        limite_ptra = 44
    ptac = limite_ptac is not None and poids_total_autorisé > limite_ptac
    ptra = ensemble_routier and limite_ptra is not None and poids_total_roulant_autorisé > limite_ptra
    cyclo = cyclomoteur_trois_roues and (poids_à_vide_kg > 270 or charge_utile_kg > 300)
    cinquieme = cyclo and (dépassement_plus_20_pourcent_cyclo or poids_à_vide_kg > 324 or charge_utile_kg > 360)
    return {
        'infraction_ptac': ptac,
        'infraction_ptra': ptra,
        'infraction_cyclomoteur': cyclo,
        'amende_cinquième_classe_cyclomoteur': cinquieme,
        'immobilisation_possible': dépassement_plus_5_pourcent and (ptac or ptra or cyclo),
        'amendes_quatrième_classe': (max(1, tranches_entamées) if ptac or ptra else 0) + int(cyclo and not cinquieme),
    }


def r_r313_29(i):
    acte_sur_feux_réservés = i['acte_sur_feux_réservés']
    return {
        'contravention_quatrième_classe': acte_sur_feux_réservés,
        'saisie_confiscation_possible': acte_sur_feux_réservés,
        'immobilisation_possible': acte_sur_feux_réservés,
    }


def r_d314_8(i):
    commune_listee = i['commune_listee']
    section_derogatoire = i['section_derogatoire']
    dispositif_inamovible_arrete = i['dispositif_inamovible_arrete']
    date_circulation = i['date_circulation']
    categorie_m1_n1 = i['categorie_m1_n1']
    categorie_m2_m3 = i['categorie_m2_m3']
    categorie_n2_n3 = i['categorie_n2_n3']
    avec_remorque = i['avec_remorque']
    dispositif_amovible_2_roues_motrices = i['dispositif_amovible_2_roues_motrices']
    pneus_hiver_2_roues_par_essieu = i['pneus_hiver_2_roues_par_essieu']
    pneus_hiver_roues_directrices_et_motrices = i['pneus_hiver_roues_directrices_et_motrices']
    marquage_hiver_present = i['marquage_hiver_present']
    hiver = date_circulation.month >= 11 or date_circulation.month <= 3
    applicable = commune_listee and not section_derogatoire and not dispositif_inamovible_arrete and hiver and (categorie_m1_n1 or categorie_m2_m3 or categorie_n2_n3)
    pneus = marquage_hiver_present and (not categorie_m1_n1 or pneus_hiver_2_roues_par_essieu) and (not (categorie_m2_m3 or categorie_n2_n3) or pneus_hiver_roues_directrices_et_motrices)
    return {
        'obligation_hivernale_applicable': applicable,
        'equipement_hivernal_conforme': not applicable or dispositif_amovible_2_roues_motrices or (not (categorie_n2_n3 and avec_remorque) and pneus),
    }


def r_r317_6(i):
    transport_en_commun_personnes = i['transport_en_commun_personnes']
    vehicule_matieres_dangereuses = i['vehicule_matieres_dangereuses']
    ptac_tonnes = i['ptac_tonnes']
    date_premiere_mise_en_circulation = i['date_premiere_mise_en_circulation']
    vitesse_max_construite_km_h = i['vitesse_max_construite_km_h']
    if min(ptac_tonnes, vitesse_max_construite_km_h) < 0:
        return None
    limite_100 = transport_en_commun_personnes and ptac_tonnes > 10 and date_premiere_mise_en_circulation >= datetime.date(1985, 1, 1)
    limite_90 = (not transport_en_commun_personnes and ptac_tonnes > 12 and date_premiere_mise_en_circulation >= datetime.date(1984, 10, 1)) or (vehicule_matieres_dangereuses and date_premiere_mise_en_circulation >= datetime.date(1980, 5, 1))
    return {
        'limite_100_exigee': limite_100,
        'limite_90_exigee': limite_90,
        'manquement_limiteur': (limite_100 and vitesse_max_construite_km_h > 100) or (limite_90 and vitesse_max_construite_km_h > 90),
    }


def r_r317_20(i):
    conducteur_engin_special = i['conducteur_engin_special']
    vitesse_max_construction_km_h = i['vitesse_max_construction_km_h']
    arrete_attelage_engin_viole = i['arrete_attelage_engin_viole']
    if vitesse_max_construction_km_h < 0:
        return None
    return {
        'infraction_attelage_engin_special': conducteur_engin_special and vitesse_max_construction_km_h <= 25 and arrete_attelage_engin_viole,
    }


def r_r318_1(i):
    appreciation_emission_incommodante = i['appreciation_emission_incommodante']
    arrete_non_respecte = i['arrete_non_respecte']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    infraction = appreciation_emission_incommodante or arrete_non_respecte
    return {
        'infraction_emission': infraction,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_d321_5_2(i):
    copie_declaration_conservee = i['copie_declaration_conservee']
    vente_effectuee = i['vente_effectuee']
    document_vente_conserve = i['document_vente_conserve']
    duree_conservation_ans = i['duree_conservation_ans']
    if duree_conservation_ans < 0:
        return None
    return {
        'conservation_conforme': copie_declaration_conservee and (not vente_effectuee or document_vente_conserve) and duree_conservation_ans >= 5,
    }


def r_r321_13(i):
    non_conformite_etablie = i['non_conformite_etablie']
    certificat_ou_marque_present = i['certificat_ou_marque_present']
    return {
        'demande_verification_etat': non_conformite_etablie and certificat_ou_marque_present,
    }


def r_r321_19(i):
    notice_descriptive_jointe = i['notice_descriptive_jointe']
    notice_conforme_modalites = i['notice_conforme_modalites']
    return {
        'demande_complete': notice_descriptive_jointe and notice_conforme_modalites,
    }


def r_r321_27(i):
    # L'urgence et l'information distincte de l'autorité de réception ne sont pas représentées.
    reception_nationale_type = i['reception_nationale_type']
    categorie_rappel = i['categorie_rappel']
    appreciation_risque_grave_systeme = i['appreciation_risque_grave_systeme']
    rappel_engage = i['rappel_engage']
    information_autorite_faite = i['information_autorite_faite']
    appreciation_mesures_correctrices_adequates = i['appreciation_mesures_correctrices_adequates']
    rappel = reception_nationale_type and categorie_rappel and appreciation_risque_grave_systeme
    return {
        'obligation_rappel': rappel,
        'manquement_rappel': rappel and not rappel_engage,
        'manquement_information': rappel and not information_autorite_faite,
        'mesures_restrictives_possibles': rappel and not appreciation_mesures_correctrices_adequates,
    }


def r_r323_1(i):
    # La validité du contrôle sert de seul indicateur disponible du passage du contrôle.
    vehicule_du_chapitre = i['vehicule_du_chapitre']
    vehicule_en_circulation = i['vehicule_en_circulation']
    controle_technique_valide = i['controle_technique_valide']
    vehicule_rappel_non_execute = i['vehicule_rappel_non_execute']
    presentation_controle_obligatoire_absente = i['presentation_controle_obligatoire_absente']
    reparations_prescrites_non_executees = i['reparations_prescrites_non_executees']
    autorisee = not vehicule_du_chapitre or controle_technique_valide
    return {
        'circulation_autorisee': autorisee,
        'mention_pv_rappel': vehicule_du_chapitre and controle_technique_valide and vehicule_rappel_non_execute,
        'infraction_quatrieme_classe': vehicule_en_circulation and not autorisee,
        'fourriere_possible': vehicule_du_chapitre and (presentation_controle_obligatoire_absente or reparations_prescrites_non_executees),
    }


def r_r323_8(i):
    nombre_departements_vl = i['nombre_departements_vl']
    exploite_ses_centres_vh = i['exploite_ses_centres_vh']
    nombre_centres_vh = i['nombre_centres_vh']
    nombre_collectivites_vh = i['nombre_collectivites_vh']
    nombre_departements_2_3 = i['nombre_departements_2_3']
    autre_activite = i['autre_activite']
    if min(nombre_departements_vl, nombre_centres_vh, nombre_collectivites_vh, nombre_departements_2_3) < 0:
        return None
    exclusive = not autre_activite
    return {
        'agrement_vl_possible': exclusive and nombre_departements_vl >= 90,
        'agrement_vh_possible': exclusive and exploite_ses_centres_vh and nombre_centres_vh >= 30 and nombre_collectivites_vh >= 13,
        'agrement_2_3_roues_possible': exclusive and nombre_departements_2_3 >= 90,
        'activite_exclusive_respectee': exclusive,
    }


def r_r325_5(i):
    infraction_état_ou_équipement = i['infraction_état_ou_équipement']
    appréciation_moyens_de_mise_en_conformité = i['appréciation_moyens_de_mise_en_conformité']
    appréciation_accompagnement_satisfaisant = i['appréciation_accompagnement_satisfaisant']
    remorquage_autorisé_pour_réparation = i['remorquage_autorisé_pour_réparation']
    return {
        'lieu_différé_permis': infraction_état_ou_équipement and ((appréciation_moyens_de_mise_en_conformité and appréciation_accompagnement_satisfaisant) or remorquage_autorisé_pour_réparation),
        'immobilisation_au_lieu_de_réparation': infraction_état_ou_équipement and remorquage_autorisé_pour_réparation,
    }


def r_r325_17(i):
    commencement_execution = i['commencement_execution']
    frais_payes_ou_engagement_ecrit = i['frais_payes_ou_engagement_ecrit']
    engagement_usage_normal_voie_publique = i['engagement_usage_normal_voie_publique']
    immediate = commencement_execution and frais_payes_ou_engagement_ecrit and engagement_usage_normal_voie_publique
    return {
        'reprise_immediate_autorisee': immediate,
        'restitution_selon_r325_38': commencement_execution and not immediate,
    }


def r_r325_28(i):
    personnel_habilite_l_325_2 = i['personnel_habilite_l_325_2']
    professionnel_agree_designe = i['professionnel_agree_designe']
    tiers_requis = i['tiers_requis']
    proprietaire_ou_conducteur_requis = i['proprietaire_ou_conducteur_requis']
    return {
        'transfert_autorise': personnel_habilite_l_325_2 or professionnel_agree_designe or tiers_requis or proprietaire_ou_conducteur_requis,
    }


def r_r325_40(i):
    remis_pour_aliénation_ou_destruction = i['remis_pour_aliénation_ou_destruction']
    date_remise_véhicule = i['date_remise_véhicule']
    date_autorisation_sortie = i['date_autorisation_sortie']
    enlèvement_par_professionnel = i['enlèvement_par_professionnel']
    autorisation_mentionne_enlèvement = i['autorisation_mentionne_enlèvement']
    return {
        'date_effet_mainlevée': date_remise_véhicule if remis_pour_aliénation_ou_destruction else date_autorisation_sortie,
        'autorisation_régulière': date_autorisation_sortie is not None and (not enlèvement_par_professionnel or autorisation_mentionne_enlèvement),
    }


def r_r326_3(i):
    nom_expert_indiqué = i['nom_expert_indiqué']
    opérations_rappelées_avec_moment = i['opérations_rappelées_avec_moment']
    personnes_présentes_indiquées = i['personnes_présentes_indiquées']
    documents_du_propriétaire_listés = i['documents_du_propriétaire_listés']
    conclusions_indiquées = i['conclusions_indiquées']
    copie_du_rapport_adressée = i['copie_du_rapport_adressée']
    rapport_complémentaire_établi = i['rapport_complémentaire_établi']
    copie_rapport_complémentaire_adressée = i['copie_rapport_complémentaire_adressée']
    return {
        'rapport_complet': nom_expert_indiqué and opérations_rappelées_avec_moment and personnes_présentes_indiquées and documents_du_propriétaire_listés and conclusions_indiquées,
        'copie_régulière': copie_du_rapport_adressée and (not rapport_complémentaire_établi or copie_rapport_complémentaire_adressée),
    }


def r_r327_1(i):
    # La présence d'un délai d'information est présumée indiquer que l'information a été envoyée.
    cession_acceptée_par_propriétaire = i['cession_acceptée_par_propriétaire']
    achat_déclaré = i['achat_déclaré']
    refus_de_cession = i['refus_de_cession']
    délai_information_jours = i['délai_information_jours']
    véhicule_réparable = i['véhicule_réparable']
    réparations_listées = i['réparations_listées']
    rapport_qualifié = i['rapport_qualifié']
    rapport_envoyé_électroniquement = i['rapport_envoyé_électroniquement']
    mois_depuis_établissement_rapport = i['mois_depuis_établissement_rapport']
    pas_de_transformation_notable_attestée = i['pas_de_transformation_notable_attestée']
    if min(délai_information_jours, mois_depuis_établissement_rapport) < 0 or (cession_acceptée_par_propriétaire and refus_de_cession):
        return None
    return {
        'déclaration_achat_régulière': not cession_acceptée_par_propriétaire or achat_déclaré,
        'information_refus_régulière': not refus_de_cession or délai_information_jours <= 15,
        'liste_réparations_régulière': not véhicule_réparable or réparations_listées,
        'rapport_régulier': rapport_qualifié and rapport_envoyé_électroniquement and mois_depuis_établissement_rapport <= 6 and pas_de_transformation_notable_attestée,
    }


def r_r329_12(i):
    information_risques_communiquée = i['information_risques_communiquée']
    matériel_mis_à_disposition = i['matériel_mis_à_disposition']
    appréciation_epi_adéquats = i['appréciation_epi_adéquats']
    return {
        'obligations_détenteur_respectées': information_risques_communiquée and matériel_mis_à_disposition and appréciation_epi_adéquats,
    }


def r_r329_21(i):
    publication_presse = i['publication_presse']
    publication_électronique = i['publication_électronique']
    affichage = i['affichage']
    communiqué_motifs_et_dispositif = i['communiqué_motifs_et_dispositif']
    support = publication_presse or publication_électronique or affichage
    return {
        'support_de_publication_valide': support,
        'communiqué_régulier': support and communiqué_motifs_et_dispositif,
    }


def r_r343_1_1(i):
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


def r_r411_10(i):
    decision_autorisation_manifestation_sportive = i['decision_autorisation_manifestation_sportive']
    decision_agrement_gardien_ou_fourriere = i['decision_agrement_gardien_ou_fourriere']
    sujet_securite_routiere = i['sujet_securite_routiere']
    obligatoire = decision_autorisation_manifestation_sportive or decision_agrement_gardien_ou_fourriere
    return {
        'consultation_obligatoire': obligatoire,
        'consultation_facultative_possible': sujet_securite_routiere and not obligatoire,
    }


def r_r411_21_1(i):
    interdiction_temporaire_non_respectee = i['interdiction_temporaire_non_respectee']
    descente_dangereuse_ou_tunnel_sans_evitement = i['descente_dangereuse_ou_tunnel_sans_evitement']
    limitation_prononcee = i['limitation_prononcee']
    return {
        'contravention_4e_classe': interdiction_temporaire_non_respectee and not descente_dangereuse_ou_tunnel_sans_evitement,
        'contravention_5e_classe': interdiction_temporaire_non_respectee and descente_dangereuse_ou_tunnel_sans_evitement,
        'suspension_permis_possible': interdiction_temporaire_non_respectee,
        'suspension_limitee_hors_activite_pro': interdiction_temporaire_non_respectee and limitation_prononcee,
        'reduction_3_points_de_plein_droit': interdiction_temporaire_non_respectee,
    }


def r_r411_29(i):
    vehicule_non_conforme_reception = i['vehicule_non_conforme_reception']
    vehicule_destine_manifestation_sportive = i['vehicule_destine_manifestation_sportive']
    parcours_liaison = i['parcours_liaison']
    inscription_manifestation_autorisee = i['inscription_manifestation_autorisee']
    date_et_itineraire_arrete = i['date_et_itineraire_arrete']
    return {
        'circulation_derogatoire_admise': vehicule_non_conforme_reception and vehicule_destine_manifestation_sportive and parcours_liaison and inscription_manifestation_autorisee and date_et_itineraire_arrete,
    }


def r_r412_15(i):
    colonne_militaire_police_ou_cortège_en_marche = i['colonne_militaire_police_ou_cortège_en_marche']
    conducteur_s_insère_entre_éléments = i['conducteur_s_insère_entre_éléments']
    infraction = colonne_militaire_police_ou_cortège_en_marche and conducteur_s_insère_entre_éléments
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_8(i):
    circule_sur_bande_arrêt_urgence = i['circule_sur_bande_arrêt_urgence']
    à_l_occasion_conduite_véhicule = i['à_l_occasion_conduite_véhicule']
    return {
        'infraction': circule_sur_bande_arrêt_urgence,
        'classe_de_contravention': 4 if circule_sur_bande_arrêt_urgence else None,
        'suspension_permis_maximale_années': 3 if circule_sur_bande_arrêt_urgence else None,
        'réduction_de_points': 3 if circule_sur_bande_arrêt_urgence and à_l_occasion_conduite_véhicule else None,
    }


def r_r412_23(i):
    voies_générales_non_spécialisées = i['voies_générales_non_spécialisées']
    marche_normale = i['marche_normale']
    occupe_voie_la_plus_à_droite = i['occupe_voie_la_plus_à_droite']
    franchit_ou_chevauche_ligne = i['franchit_ou_chevauche_ligne']
    dépassement_conforme_chapitre_IV = i['dépassement_conforme_chapitre_IV']
    nécessité_de_traverser_chaussée = i['nécessité_de_traverser_chaussée']
    voie_réservée_à_certaines_catégories = i['voie_réservée_à_certaines_catégories']
    véhicule_hors_catégorie_réservée = i['véhicule_hors_catégorie_réservée']
    quitte_ou_aborde_chaussée = i['quitte_ou_aborde_chaussée']
    cas_inter_files_R412_11_3 = i['cas_inter_files_R412_11_3']
    generale = voies_générales_non_spécialisées and ((marche_normale and not occupe_voie_la_plus_à_droite) or (franchit_ou_chevauche_ligne and not (dépassement_conforme_chapitre_IV or nécessité_de_traverser_chaussée)))
    reservee = voie_réservée_à_certaines_catégories and véhicule_hors_catégorie_réservée and franchit_ou_chevauche_ligne and not quitte_ou_aborde_chaussée
    infraction = not cas_inter_files_R412_11_3 and (generale or reservee)
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_42(i):
    # La portée et le placement des deux feux sont représentés par les seules entrées arrière.
    troupe_militaire_police_en_formation_ou_groupement = i['troupe_militaire_police_en_formation_ou_groupement']
    marche_en_colonne_par_un = i['marche_en_colonne_par_un']
    hors_agglomération = i['hors_agglomération']
    appréciation_compromet_sécurité = i['appréciation_compromet_sécurité']
    circonstances_particulières = i['circonstances_particulières']
    longueur_élément_colonne_mètres = i['longueur_élément_colonne_mètres']
    distance_entre_éléments_mètres = i['distance_entre_éléments_mètres']
    colonne_empruntant_chaussée = i['colonne_empruntant_chaussée']
    nuit_ou_visibilité_insuffisante = i['nuit_ou_visibilité_insuffisante']
    à_l_arrêt_ou_stationnement_en_agglomération = i['à_l_arrêt_ou_stationnement_en_agglomération']
    éclairage_permet_voir_distinctement = i['éclairage_permet_voir_distinctement']
    feu_avant_blanc_ou_jaune_allumé = i['feu_avant_blanc_ou_jaune_allumé']
    feu_arrière_rouge_allumé = i['feu_arrière_rouge_allumé']
    visibilité_feu_arrière_mètres = i['visibilité_feu_arrière_mètres']
    feu_arrière_côté_opposé_au_bord = i['feu_arrière_côté_opposé_au_bord']
    if min(longueur_élément_colonne_mètres, distance_entre_éléments_mètres, visibilité_feu_arrière_mètres) < 0:
        return None
    elements = troupe_militaire_police_en_formation_ou_groupement and not marche_en_colonne_par_un
    signalisation = colonne_empruntant_chaussée and nuit_ou_visibilité_insuffisante and not (à_l_arrêt_ou_stationnement_en_agglomération and éclairage_permet_voir_distinctement)
    return {
        'bord_gauche_colonne_requis': troupe_militaire_police_en_formation_ou_groupement and marche_en_colonne_par_un and hors_agglomération and not (appréciation_compromet_sécurité or circonstances_particulières),
        'élément_de_colonne_trop_long': elements and longueur_élément_colonne_mètres > 20,
        'distance_entre_éléments_insuffisante': elements and distance_entre_éléments_mètres < 50,
        'signalisation_colonne_requise': signalisation,
        'manque_signalisation_colonne': signalisation and not (feu_avant_blanc_ou_jaune_allumé and feu_arrière_rouge_allumé and visibilité_feu_arrière_mètres >= 150 and feu_arrière_côté_opposé_au_bord),
    }


def r_r413_19(i):
    sur_autoroute = i['sur_autoroute']
    voie_la_plus_a_gauche = i['voie_la_plus_a_gauche']
    vitesse_km_h = i['vitesse_km_h']
    appréciation_vitesse_anormalement_reduite = i['appréciation_vitesse_anormalement_reduite']
    appréciation_marche_normale_genee = i['appréciation_marche_normale_genee']
    appréciation_raison_valable = i['appréciation_raison_valable']
    appréciation_circulation_fluide = i['appréciation_circulation_fluide']
    appréciation_visibilite_adherence_suffisantes = i['appréciation_visibilite_adherence_suffisantes']
    if vitesse_km_h < 0:
        return None
    reduit = appréciation_vitesse_anormalement_reduite and appréciation_marche_normale_genee and not appréciation_raison_valable
    gauche = sur_autoroute and voie_la_plus_a_gauche and appréciation_circulation_fluide and appréciation_visibilite_adherence_suffisantes and vitesse_km_h < 80
    return {
        'infraction_vitesse_reduite': reduit,
        'infraction_voie_gauche_autoroute': gauche,
        'classe_contravention': 2 if reduit or gauche else 0,
    }


def r_r414_17(i):
    voie_couverte_neige_verglas = i['voie_couverte_neige_verglas']
    depassement_ou_changement_de_file = i['depassement_ou_changement_de_file']
    poids_total_tonnes = i['poids_total_tonnes']
    est_ensemble_vehicules = i['est_ensemble_vehicules']
    longueur_totale_metres = i['longueur_totale_metres']
    depasse_engin_hivernal_en_action = i['depasse_engin_hivernal_en_action']
    if min(poids_total_tonnes, longueur_totale_metres) < 0:
        return None
    lourd = voie_couverte_neige_verglas and depassement_ou_changement_de_file and (poids_total_tonnes > Fraction(7, 2) or (est_ensemble_vehicules and longueur_totale_metres > 7))
    engin = voie_couverte_neige_verglas and depasse_engin_hivernal_en_action
    return {
        'infraction_depassement_poids_lourd': lourd,
        'infraction_depassement_engin_hivernal': engin,
        'classe_contravention': 4 if lourd or engin else 0,
        'suspension_max_ans_si_infraction': 3 if lourd or engin else 0,
    }


def r_r415_3(i):
    quitte_route_droite = i['quitte_route_droite']
    serre_bord_droit = i['serre_bord_droit']
    emprunte_partie_gauche = i['emprunte_partie_gauche']
    appréciation_impossibilite_tenir_droite = i['appréciation_impossibilite_tenir_droite']
    appréciation_manoeuvre_moderee = i['appréciation_manoeuvre_moderee']
    appréciation_sans_danger = i['appréciation_sans_danger']
    usager_piste_traversante_present = i['usager_piste_traversante_present']
    cede_passage = i['cede_passage']
    derogation = appréciation_impossibilite_tenir_droite and appréciation_manoeuvre_moderee and appréciation_sans_danger
    position = quitte_route_droite and (not derogation if emprunte_partie_gauche else not serre_bord_droit)
    priorite = quitte_route_droite and usager_piste_traversante_present and not cede_passage
    return {
        'infraction_serrage_droite': position,
        'infraction_priorite_pistes': priorite,
        'classe_contravention': 4 if position or priorite else 0,
    }


def r_r416_6(i):
    # Le croisement ou le suivi rapproché représentent le risque d'éblouissement.
    cyclomoteur_ou_quadricycle_leger = i['cyclomoteur_ou_quadricycle_leger']
    feux_croisement_allumes = i['feux_croisement_allumes']
    vehicule_moteur_non_cyclo_ni_quadri = i['vehicule_moteur_non_cyclo_ni_quadri']
    croisement_autre_vehicule = i['croisement_autre_vehicule']
    suit_vehicule_faible_distance = i['suit_vehicule_faible_distance']
    depassement_en_cours = i['depassement_en_cours']
    en_agglomeration = i['en_agglomeration']
    route_suffisamment_eclairee = i['route_suffisamment_eclairee']
    route_eclairee_en_continu = i['route_eclairee_en_continu']
    eclairage_permet_voir_distance = i['eclairage_permet_voir_distance']
    visibilite_reduite_atmospherique = i['visibilite_reduite_atmospherique']
    motocyclette = i['motocyclette']
    feux_position_allumes = i['feux_position_allumes']
    eblouissement = croisement_autre_vehicule or (suit_vehicule_faible_distance and not depassement_en_cours)
    eclairage = eclairage_permet_voir_distance and (route_suffisamment_eclairee if en_agglomeration else route_eclairee_en_continu)
    exception = en_agglomeration and route_suffisamment_eclairee and eclairage_permet_voir_distance and not motocyclette and feux_position_allumes
    cyclo = cyclomoteur_ou_quadricycle_leger and not feux_croisement_allumes
    moteur = vehicule_moteur_non_cyclo_ni_quadri and not feux_croisement_allumes and (eblouissement or eclairage or (visibilite_reduite_atmospherique and not exception))
    return {
        'infraction_feux_croisement_cyclo': cyclo,
        'infraction_feux_croisement_vehicule': moteur,
        'classe_contravention': 4 if cyclo or moteur else 0,
    }


def r_r418_6(i):
    hors_agglomeration = i['hors_agglomeration']
    publicite_visible_route_nationale_departementale_communale = i['publicite_visible_route_nationale_departementale_communale']
    distance_bord_chaussee_metres = i['distance_bord_chaussee_metres']
    enseigne_ou_prepublicite = i['enseigne_ou_prepublicite']
    appréciation_ne_gene_ni_danger = i['appréciation_ne_gene_ni_danger']
    respecte_arrete_surface_implantation = i['respecte_arrete_surface_implantation']
    if distance_bord_chaussee_metres < 0:
        return None
    return {
        'interdiction_hors_agglomeration_20m': hors_agglomeration and publicite_visible_route_nationale_departementale_communale and distance_bord_chaussee_metres <= 20 and not (enseigne_ou_prepublicite and appréciation_ne_gene_ni_danger and respecte_arrete_surface_implantation),
    }


def r_r421_6(i):
    conducteur = i['conducteur']
    demi_tour_sur_autoroute = i['demi_tour_sur_autoroute']
    marche_arriere_sur_autoroute = i['marche_arriere_sur_autoroute']
    appreciation_limitation_suspension = i['appreciation_limitation_suspension']
    infraction = conducteur and (demi_tour_sur_autoroute or marche_arriere_sur_autoroute)
    return {
        'contravention_quatrieme_classe': infraction,
        'suspension_permis_max_ans': 3 if infraction else 0,
        'points_retires': 4 if infraction else 0,
        'suspension_limitee_hors_activite': infraction and appreciation_limitation_suspension,
    }


def r_r431_11(i):
    # Le premier alinéa est interprété comme une règle d'équipement du siège présent.
    conducteur = i['conducteur']
    siege_passager_present = i['siege_passager_present']
    tandem = i['tandem']
    courroie_attache = i['courroie_attache']
    poignee = i['poignee']
    nombre_repose_pieds = i['nombre_repose_pieds']
    enfant_moins_5_ans = i['enfant_moins_5_ans']
    siege_enfant_retenue = i['siege_enfant_retenue']
    enfant_passager = i['enfant_passager']
    pieds_enfants_proteges = i['pieds_enfants_proteges']
    if nombre_repose_pieds < 0:
        return None
    conforme = tandem or (siege_passager_present and (courroie_attache or (poignee and nombre_repose_pieds >= 2)))
    passager = siege_passager_present and not conforme
    enfant = enfant_passager and enfant_moins_5_ans and not siege_enfant_retenue
    pieds = conducteur and enfant_passager and not pieds_enfants_proteges
    return {
        'siege_passager_conforme': conforme,
        'manquement_siege_passager': passager,
        'manquement_siege_enfant': enfant,
        'manquement_pieds': pieds,
        'contravention_deuxieme_classe': conducteur and (passager or enfant or pieds),
    }


def r_r433_1(i):
    # Le récépissé tient lieu d'indicateur du dépôt. Les catégories listées valent indication du caractère exceptionnel.
    charge_indivisible = i['charge_indivisible']
    materiel_agricole_forestier = i['materiel_agricole_forestier']
    longueur_m = i['longueur_m']
    largeur_m = i['largeur_m']
    vehicule_forain = i['vehicule_forain']
    ensemble_forain = i['ensemble_forain']
    longueur_ensemble_forain_m = i['longueur_ensemble_forain_m']
    engin_special = i['engin_special']
    travaux_publics = i['travaux_publics']
    depasse_limites_r435 = i['depasse_limites_r435']
    vehicule_declaration_ibis = i['vehicule_declaration_ibis']
    autorisation_prefectorale = i['autorisation_prefectorale']
    autorisation_presentee = i['autorisation_presentee']
    prescriptions_autorisation_respectees = i['prescriptions_autorisation_respectees']
    recepisse_presente = i['recepisse_presente']
    non_respect_poids = i['non_respect_poids']
    non_respect_charge_essieu = i['non_respect_charge_essieu']
    non_respect_itineraire = i['non_respect_itineraire']
    non_respect_passage_niveau = i['non_respect_passage_niveau']
    non_respect_autre = i['non_respect_autre']
    depassement_dimensions_pct = i['depassement_dimensions_pct']
    if min(longueur_m, largeur_m, longueur_ensemble_forain_m, depassement_dimensions_pct) < 0:
        return None
    categorie = charge_indivisible or (materiel_agricole_forestier and (longueur_m > 25 or largeur_m > Fraction(9, 2))) or vehicule_forain or (ensemble_forain and longueur_ensemble_forain_m > 30) or engin_special or travaux_publics or depasse_limites_r435
    declaration = vehicule_declaration_ibis
    autorisation = categorie and not declaration
    absence = (autorisation and not autorisation_prefectorale) or (declaration and not recepisse_presente)
    regime = declaration or (autorisation and autorisation_prefectorale)
    dimensions = regime and depassement_dimensions_pct > 20
    return {
        'autorisation_prealable': autorisation,
        'declaration_prealable_requise': declaration,
        'contravention_cinquieme_absence': absence,
        'contravention_quatrieme_poids_essieu': regime and (non_respect_poids or non_respect_charge_essieu),
        'contravention_cinquieme_itineraire_pn': regime and (non_respect_itineraire or non_respect_passage_niveau),
        'contravention_quatrieme_autre': regime and (non_respect_autre or depassement_dimensions_pct > 0) and not dimensions,
        'contravention_cinquieme_dimensions': dimensions,
        'immobilisation_possible': (autorisation and (not autorisation_presentee or not prescriptions_autorisation_respectees)) or (declaration and (not recepisse_presente or non_respect_poids or non_respect_charge_essieu or non_respect_itineraire or non_respect_passage_niveau or non_respect_autre or depassement_dimensions_pct > 0)),
    }
