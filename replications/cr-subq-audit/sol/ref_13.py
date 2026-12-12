import datetime
from fractions import Fraction
import calendar


def r_l130_2(i):
    qualite_opj_l130_1 = i['qualite_opj_l130_1']
    conditions_art16_cpp = i['conditions_art16_cpp']
    return {
        'decision_garde_a_vue_possible': False,
        'visite_vehicule_possible': False,
        'attributions_opj_exercees': qualite_opj_l130_1 and conditions_art16_cpp,
    }


def r_l130_6(i):
    agent_transports_terrestres = i['agent_transports_terrestres']
    infraction_listee_l130_6 = i['infraction_listee_l130_6']
    vehicule_transport_routier = i['vehicule_transport_routier']
    vehicule_soumis_chronotachygraphe = i['vehicule_soumis_chronotachygraphe']
    return {
        'competence_constatation_transport': agent_transports_terrestres and infraction_listee_l130_6 and vehicule_transport_routier,
        'acces_chronotachygraphe': agent_transports_terrestres and vehicule_soumis_chronotachygraphe,
    }


def r_l211_1_a(i):
    # Les sorties judiciaires supposent une interdiction administrative existante. Si les deux qualifications sont présentes, la violence fixe le plafond.
    faits_violence_222_9_a_222_13 = i['faits_violence_222_9_a_222_13']
    faits_outrage_433_5 = i['faits_outrage_433_5']
    personne_protegee_l211_1a_i = i['personne_protegee_l211_1a_i']
    heures_depuis_transmission = i['heures_depuis_transmission']
    duree_interdiction_mois = i['duree_interdiction_mois']
    non_lieu_ou_relaxe = i['non_lieu_ou_relaxe']
    peine_interdiction_prononcee = i['peine_interdiction_prononcee']
    decision_judiciaire_executoire = i['decision_judiciaire_executoire']
    if min(heures_depuis_transmission,duree_interdiction_mois)<0:
        return None
    possible=personne_protegee_l211_1a_i and (faits_violence_222_9_a_222_13 or faits_outrage_433_5) and heures_depuis_transmission<=24
    return {
        'interdiction_prefectorale_possible': possible,
        'duree_interdiction_conforme': possible and duree_interdiction_mois<=(6 if faits_violence_222_9_a_222_13 else 2),
        'interdiction_non_avenue': non_lieu_ou_relaxe or (decision_judiciaire_executoire and not peine_interdiction_prononcee),
        'interdiction_cesse': decision_judiciaire_executoire and peine_interdiction_prononcee,
    }


def r_l213_4(i):
    dispense_en_etablissement = i['dispense_en_etablissement']
    programme_conforme_autorite = i['programme_conforme_autorite']
    return {
        'ecart_programme': dispense_en_etablissement and not programme_conforme_autorite,
    }


def r_l213_9(i):
    agree_l213_1_ou_7 = i['agree_l213_1_ou_7']
    transmission_annuelle_faite = i['transmission_annuelle_faite']
    return {
        'transmission_annuelle_manquante': agree_l213_1_ou_7 and not transmission_annuelle_faite,
    }


def r_l223_5(i):
    # L’anniversaire clôt le délai. Le résultat « respecté » englobe l’aptitude, et les faits de refus ou de conduite impliquent une injonction.
    retrait_total_points = i['retrait_total_points']
    permis_remis_prefet = i['permis_remis_prefet']
    appréciation_aptitude_reconnue = i['appréciation_aptitude_reconnue']
    precedent_retrait_total = i['precedent_retrait_total']
    date_remise_permis = i['date_remise_permis']
    date_demande_nouveau_permis = i['date_demande_nouveau_permis']
    date_precedent_retrait = i['date_precedent_retrait']
    date_nouveau_retrait = i['date_nouveau_retrait']
    refus_injonction = i['refus_injonction']
    conduit_malgre_injonction = i['conduit_malgre_injonction']
    def ajouter_mois(date_initiale, mois):
        annee, mois_zero = divmod(date_initiale.year*12+date_initiale.month-1+mois,12)
        mois_final = mois_zero+1
        return datetime.date(annee,mois_final,min(date_initiale.day,calendar.monthrange(annee,mois_final)[1]))
    if date_precedent_retrait is not None and date_nouveau_retrait is not None and date_nouveau_retrait<date_precedent_retrait:
        return None
    if date_remise_permis is not None and date_nouveau_retrait is not None and date_remise_permis<date_nouveau_retrait:
        return None
    dates_recidive_connues=date_precedent_retrait is not None and date_nouveau_retrait is not None
    recidive=precedent_retrait_total and dates_recidive_connues and date_nouveau_retrait<=ajouter_mois(date_precedent_retrait,60)
    indetermine=retrait_total_points and (date_remise_permis is None or date_demande_nouveau_permis is None or (precedent_retrait_total and not dates_recidive_connues))
    respecte=retrait_total_points and not indetermine and permis_remis_prefet and appréciation_aptitude_reconnue and date_demande_nouveau_permis>=ajouter_mois(date_remise_permis,12 if recidive else 6)
    delit=retrait_total_points and (refus_injonction or conduit_malgre_injonction)
    return {
        'delai_nouveau_permis_applicable': retrait_total_points,
        'delai_nouveau_permis_indetermine': indetermine,
        'delai_nouveau_permis_respecte': respecte,
        'emprisonnement_maximal_ans': 2 if delit else 0,
        'amende': Fraction(4500 if delit else 0),
        'peines_complementaires_eligibles': delit,
        'suspension_permis_maximale_ans': 3 if delit else None,
        'interdiction_conduite_maximale_ans': 5 if delit else None,
    }


def r_l232_3(i):
    infraction_homicide_blessures_routieres = i['infraction_homicide_blessures_routieres']
    return {
        'reduction_moitie_points': infraction_homicide_blessures_routieres,
    }


def r_l234_15(i):
    vehicule_entreprise_transport = i['vehicule_entreprise_transport']
    categorie_taux_alcoolemie = i['categorie_taux_alcoolemie']
    personne_designee_par_chef_entreprise = i['personne_designee_par_chef_entreprise']
    return {
        'traitement_autorise': vehicule_entreprise_transport,
        'interdit_usage_taux': vehicule_entreprise_transport and categorie_taux_alcoolemie,
        'consultation_autorisee_autres': vehicule_entreprise_transport and not categorie_taux_alcoolemie and personne_designee_par_chef_entreprise,
    }


def r_l234_4(i):
    presume_etat_alcoolique = i['presume_etat_alcoolique']
    refus_depistage = i['refus_depistage']
    incapacite_physique_attestee = i['incapacite_physique_attestee']
    agent_article_21_cpp = i['agent_article_21_cpp']
    appareil_homologue = i['appareil_homologue']
    preuve=presume_etat_alcoolique or refus_depistage or incapacite_physique_attestee
    return {
        'preuve_etat_alcoolique_requise': preuve,
        'signalement_immediat_requis': preuve and agent_article_21_cpp,
        'prise_de_sang_possible': preuve,
        'air_expire_valide': preuve and appareil_homologue,
    }


def r_l244_4(i):
    # Les peines renvoient à des articles absents du paquet. None signale une sortie indéterminée faute de source.
    conduit_pf = i['conduit_pf']
    ivresse_manifeste = i['ivresse_manifeste']
    usage_stupefiants_manifeste = i['usage_stupefiants_manifeste']
    substances_psychoactives_manifeste = i['substances_psychoactives_manifeste']
    appréciation_immobilisation = i['appréciation_immobilisation']
    recidive = i['recidive']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    decision_motivee_ne_pas_confisquer = i['decision_motivee_ne_pas_confisquer']
    alcool=conduit_pf and ivresse_manifeste
    delit=conduit_pf and (ivresse_manifeste or usage_stupefiants_manifeste or substances_psychoactives_manifeste)
    recidive=delit and recidive
    return {
        'delit_pf': delit,
        'emprisonnement_ans': None if delit else 0,
        'amende': None if delit else Fraction(0),
        'immobilisation_prescrite': delit and appréciation_immobilisation,
        'tig_jours_amende_encourus': None if alcool or (conduit_pf and usage_stupefiants_manifeste) else False,
        'anti_demarrage_plafond_ans': None if alcool else 0,
        'confiscation_obligatoire': None if recidive and est_proprietaire_vehicule and not decision_motivee_ne_pas_confisquer else False,
        'immobilisation_plafond_mois': None if recidive and est_proprietaire_vehicule else 0,
        'articles_l234_16_et_17_applicables': alcool,
    }


def r_l318_1(i):
    vente_ou_location = i['vente_ou_location']
    vehicule_a_moteur = i['vehicule_a_moteur']
    controle_technique_realise = i['controle_technique_realise']
    return {
        'affichage_consommation_requis': vente_ou_location,
        'identification_pollution_requise': vehicule_a_moteur,
        'renouvellement_identification_ct': vehicule_a_moteur and controle_technique_realise,
    }


def r_l324_2(i):
    met_ou_maintient_en_circulation = i['met_ou_maintient_en_circulation']
    vehicule_moteur_ou_remorque = i['vehicule_moteur_ou_remorque']
    sans_couverture_rc = i['sans_couverture_rc']
    autres_infractions_conduite = i['autres_infractions_conduite']
    proprietaire_du_vehicule = i['proprietaire_du_vehicule']
    amende_minoree = i['amende_minoree']
    amende_majoree = i['amende_majoree']
    duree_suspension_permis_ans = i['duree_suspension_permis_ans']
    duree_annulation_permis_ans = i['duree_annulation_permis_ans']
    duree_interdiction_conduite_ans = i['duree_interdiction_conduite_ans']
    if min(duree_suspension_permis_ans,duree_annulation_permis_ans,duree_interdiction_conduite_ans)<0 or (amende_minoree and amende_majoree):
        return None
    delit=met_ou_maintient_en_circulation and vehicule_moteur_ou_remorque and sans_couverture_rc
    return {
        'delit_absence_assurance': delit,
        'amende_forfaitaire_applicable': Fraction((400 if amende_minoree else 1000 if amende_majoree else 500) if delit else 0),
        'peines_complementaires_valides': delit and duree_suspension_permis_ans<=3 and duree_annulation_permis_ans<=3 and duree_interdiction_conduite_ans<=5,
        'cumul_sans_confusion': delit and autres_infractions_conduite,
        'confiscation_encourue': delit and proprietaire_du_vehicule,
        'plafond_amende': Fraction(3750 if delit else 0),
    }


def r_l328_1(i):
    publicite_vehicule_moteur = i['publicite_vehicule_moteur']
    appréciation_message_encourage_mobilite = i['appréciation_message_encourage_mobilite']
    return {
        'manquement_message_publicite': publicite_vehicule_moteur and not appréciation_message_encourage_mobilite,
    }


def r_l329_7(i):
    agent_habilité_par_ministre_des_transports = i['agent_habilité_par_ministre_des_transports']
    agent_appartient_à_organisme_public_ou_privé = i['agent_appartient_à_organisme_public_ou_privé']
    organisme_privé_agit_par_huissier = i['organisme_privé_agit_par_huissier']
    return {
        'délégation_de_prélèvement_régulière': (agent_habilité_par_ministre_des_transports and agent_appartient_à_organisme_public_ou_privé) or organisme_privé_agit_par_huissier,
    }


def r_l329_21(i):
    prelevement_chez_operateur = i['prelevement_chez_operateur']
    non_conformite_etablie = i['non_conformite_etablie']
    acquisition_par_autorite = i['acquisition_par_autorite']
    acquisition_necessaire = i['acquisition_necessaire']
    return {
        'remboursement_du': prelevement_chez_operateur and not non_conformite_etablie,
        'acquisition_autorisee': acquisition_par_autorite and acquisition_necessaire,
    }


def r_l329_38(i):
    risque_grave = i['risque_grave']
    appréciation_moyen_efficace = i['appréciation_moyen_efficace']
    interface_en_ligne = i['interface_en_ligne']
    return {
        'retrait_ou_mise_en_garde_possible': risque_grave and not appréciation_moyen_efficace and interface_en_ligne,
    }


def r_l329_46(i):
    action_publique_mise_en_mouvement = i['action_publique_mise_en_mouvement']
    accord_du_procureur = i['accord_du_procureur']
    infraction_titres_I_et_II_livre_III = i['infraction_titres_I_et_II_livre_III']
    peine_d_emprisonnement_mois = i['peine_d_emprisonnement_mois']
    if peine_d_emprisonnement_mois<0:
        return None
    return {
        'transaction_possible': not action_publique_mise_en_mouvement and accord_du_procureur and infraction_titres_I_et_II_livre_III and 0<peine_d_emprisonnement_mois<36,
    }


def r_l344_1(i):
    # Faute d’entrée dédiée, le constat d’impossibilité d’identifier le propriétaire ne peut déclencher le délai.
    nc_mise_en_demeure_notifiée = i['nc_mise_en_demeure_notifiée']
    nc_jours_depuis_mise_en_demeure = i['nc_jours_depuis_mise_en_demeure']
    nc_véhicule_valeur_inférieure_seuil = i['nc_véhicule_valeur_inférieure_seuil']
    nc_véhicule_hors_d_état_de_circuler = i['nc_véhicule_hors_d_état_de_circuler']
    nc_véhicule_ayant_servi_infraction_236_1 = i['nc_véhicule_ayant_servi_infraction_236_1']
    nc_délit_ou_contravention_5e_classe_confiscation_encourue = i['nc_délit_ou_contravention_5e_classe_confiscation_encourue']
    nc_procureur_a_autorisé = i['nc_procureur_a_autorisé']
    nc_relaxe = i['nc_relaxe']
    nc_frais_de_fourrière_payés_par_propriétaire = i['nc_frais_de_fourrière_payés_par_propriétaire']
    nc_communication_demandée_par_APJA = i['nc_communication_demandée_par_APJA']
    nc_infraction_code_route_constatable = i['nc_infraction_code_route_constatable']
    nc_gage_ou_opposition = i['nc_gage_ou_opposition']
    if nc_jours_depuis_mise_en_demeure<0:
        return None
    delai=7 if nc_véhicule_ayant_servi_infraction_236_1 else 10 if nc_véhicule_valeur_inférieure_seuil and nc_véhicule_hors_d_état_de_circuler else 45
    return {
        'nc_véhicule_réputé_abandonné': nc_mise_en_demeure_notifiée and nc_jours_depuis_mise_en_demeure>=delai,
        'nc_demande_remboursement_frais_recevable': nc_délit_ou_contravention_5e_classe_confiscation_encourue and nc_procureur_a_autorisé and nc_relaxe and nc_frais_de_fourrière_payés_par_propriétaire,
        'nc_communication_admise': nc_communication_demandée_par_APJA and nc_infraction_code_route_constatable and not nc_gage_ou_opposition,
    }


def r_r221_1(i):
    # Le texte fourni ne règle pas la compétence du préfet. Le justificatif de séjour est supposé acquis si aucun n’est exigé.
    examen_permis_reussi = i['examen_permis_reussi']
    conversion_brevet_militaire = i['conversion_brevet_militaire']
    echange_permis_etranger = i['echange_permis_etranger']
    formation_ou_diplome_reconnu = i['formation_ou_diplome_reconnu']
    certificat_examen_permis = i['certificat_examen_permis']
    attestation_L5e_L6e = i['attestation_L5e_L6e']
    date_naissance = i['date_naissance']
    recepisse_perte_vol = i['recepisse_perte_vol']
    jours_en_france_annee = i['jours_en_france_annee']
    attaches_en_france = i['attaches_en_france']
    attaches_personnelles_en_france = i['attaches_personnelles_en_france']
    etabli_etranger_temporaire_etudes_mission = i['etabli_etranger_temporaire_etudes_mission']
    sejour_justifie = i['sejour_justifie']
    etudiant_etranger_titre_sejour = i['etudiant_etranger_titre_sejour']
    etudes_en_france_6_mois = i['etudes_en_france_6_mois']
    if not 0<=jours_en_france_annee<=366:
        return None
    residence=(jours_en_france_annee>=185 and (attaches_en_france or attaches_personnelles_en_france)) or (attaches_personnelles_en_france and etabli_etranger_temporaire_etudes_mission)
    return {
        'mode_obtention_reconnu': any((examen_permis_reussi,conversion_brevet_militaire,echange_permis_etranger,formation_ou_diplome_reconnu)),
        'titre_assimile_valide': certificat_examen_permis or (attestation_L5e_L6e and date_naissance>datetime.date(1987,12,31)) or recepisse_perte_vol,
        'residence_normale_france': residence,
        'justificatifs_suffisants': (residence and sejour_justifie) or (etudiant_etranger_titre_sejour and etudes_en_france_6_mois),
        'prefet_competent': None,
    }


def r_r221_10(i):
    # Le II exclut BE, mais l’interface ne permet pas de reconnaître BE parmi les catégories légères.
    categorie_legere_A1_A2_A_B1_B_BE = i['categorie_legere_A1_A2_A_B1_B_BE']
    visite_imposee_par_arrete = i['visite_imposee_par_arrete']
    amenagee_handicap = i['amenagee_handicap']
    categorie_C_ou_D = i['categorie_C_ou_D']
    categorie_B = i['categorie_B']
    categorie_A = i['categorie_A']
    taxi_voiture_avec_chauffeur = i['taxi_voiture_avec_chauffeur']
    ambulance = i['ambulance']
    ramassage_scolaire = i['ramassage_scolaire']
    transport_public_personnes = i['transport_public_personnes']
    ambulance_incendie_secours_ou_securite_civile = i['ambulance_incendie_secours_ou_securite_civile']
    transport_onereux_deux_trois_roues = i['transport_onereux_deux_trois_roues']
    attestation_prefet_aptitude = i['attestation_prefet_aptitude']
    amenagement=categorie_legere_A1_A2_A_B1_B_BE and amenagee_handicap
    public=categorie_B and transport_public_personnes and not attestation_prefet_aptitude
    b=categorie_B and not attestation_prefet_aptitude and (taxi_voiture_avec_chauffeur or (ambulance and not ambulance_incendie_secours_ou_securite_civile) or ramassage_scolaire or transport_public_personnes)
    return {
        'visite_medicale_requise_legere': categorie_legere_A1_A2_A_B1_B_BE and (visite_imposee_par_arrete or amenagement),
        'avis_medical_favorable_requis': amenagement or categorie_C_ou_D,
        'conduite_B_non_permise': b,
        'conduite_B_transport_public_sans_attestation': public,
        'conduite_A_transport_sans_attestation': categorie_A and transport_onereux_deux_trois_roues and not attestation_prefet_aptitude,
    }


def r_r223_3_1(i):
    adresse_electronique_fournie = i['adresse_electronique_fournie']
    conditions_generales_souscrites = i['conditions_generales_souscrites']
    modalites_delai_recours_attestees = i['modalites_delai_recours_attestees']
    decision_deposee = i['decision_deposee']
    alerte_courriel_envoyee = i['alerte_courriel_envoyee']
    consultation_effectuee = i['consultation_effectuee']
    jours_depuis_mise_a_disposition = i['jours_depuis_mise_a_disposition']
    if jours_depuis_mise_a_disposition<0:
        return None
    return {
        'compte_attribuable': adresse_electronique_fournie and conditions_generales_souscrites and modalites_delai_recours_attestees,
        'alerte_conforme': not decision_deposee or alerte_courriel_envoyee,
        'notification_reputee_faite': decision_deposee and (consultation_effectuee or jours_depuis_mise_a_disposition>=15),
    }


def r_r225_5(i):
    # L’interface ne distingue pas les agents adjoints et gardes champêtres sans accès direct.
    besoin_d_en_connaitre = i['besoin_d_en_connaitre']
    enquete_preliminaire_pj = i['enquete_preliminaire_pj']
    agent_pj_adjoint_garde_champetre_designe = i['agent_pj_adjoint_garde_champetre_designe']
    agent_organisme_cartes_conducteur = i['agent_organisme_cartes_conducteur']
    personnel_entreprise_transport_designe = i['personnel_entreprise_transport_designe']
    autorite_ue_authentification = i['autorite_ue_authentification']
    agent_caisse_depots_cpf = i['agent_caisse_depots_cpf']
    autorite_outremer_ou_etrangere_authentification = i['autorite_outremer_ou_etrangere_authentification']
    autorite_employeur_via_prefet = i['autorite_employeur_via_prefet']
    assureur_garantie_via_prefet = i['assureur_garantie_via_prefet']
    controleur_routier_hors_acces_direct = i['controleur_routier_hors_acces_direct']
    controleur_transport_hors_acces_direct = i['controleur_transport_hors_acces_direct']
    return {
        'acces_direct_autorise': besoin_d_en_connaitre and any((enquete_preliminaire_pj,agent_pj_adjoint_garde_champetre_designe,agent_organisme_cartes_conducteur,personnel_entreprise_transport_designe,autorite_ue_authentification,agent_caisse_depots_cpf)),
        'acces_sur_demande_autorise': besoin_d_en_connaitre and any((autorite_outremer_ou_etrangere_authentification,autorite_employeur_via_prefet,assureur_garantie_via_prefet,controleur_routier_hors_acces_direct,controleur_transport_hors_acces_direct)),
    }


def r_r312_5(i):
    # Une tranche commencée compte. Les deux indications redondantes sont recalculées depuis la charge.
    charge_essieu = i['charge_essieu']
    ensemble_articulé_ou_train_double = i['ensemble_articulé_ou_train_double']
    circulant_plus_de_40t = i['circulant_plus_de_40t']
    dérogation_arrêté_travaux_publics = i['dérogation_arrêté_travaux_publics']
    tranches_0_3_entamées = i['tranches_0_3_entamées']
    if min(charge_essieu,tranches_0_3_entamées)<0:
        return None
    limite=12 if ensemble_articulé_ou_train_double and circulant_plus_de_40t else 13
    exces=charge_essieu-limite
    infraction=exces>0 and not dérogation_arrêté_travaux_publics
    tranches=exces/Fraction('0.3')
    return {
        'infraction_essieu': infraction,
        'amendes_quatrième_classe': -(-tranches.numerator//tranches.denominator) if infraction else 0,
        'immobilisation_possible': infraction and exces>Fraction(limite,20),
    }


def r_r312_17(i):
    engin_spécial = i['engin_spécial']
    contrevient_arrêté_dimensions = i['contrevient_arrêté_dimensions']
    dépassement_plus_20_pour_cent_limite = i['dépassement_plus_20_pour_cent_limite']
    infraction=engin_spécial and contrevient_arrêté_dimensions
    return {
        'contravention_quatrième_classe': infraction and not dépassement_plus_20_pour_cent_limite,
        'contravention_cinquième_classe': infraction and dépassement_plus_20_pour_cent_limite,
    }


def r_r312_22_1(i):
    véhicule_exploitation_routes = i['véhicule_exploitation_routes']
    outillage_pour_mission = i['outillage_pour_mission']
    exigences_arrêté_respectées = i['exigences_arrêté_respectées']
    return {
        'dépassement_aplomb_avant_permis': véhicule_exploitation_routes and outillage_pour_mission and exigences_arrêté_respectées,
    }


def r_r313_1(i):
    véhicule_moteur_ou_traction_animale = i['véhicule_moteur_ou_traction_animale']
    engin_déplacement_personnel_ou_cycle = i['engin_déplacement_personnel_ou_cycle']
    dispositif_hors_prévisions_code = i['dispositif_hors_prévisions_code']
    installation_non_conforme = i['installation_non_conforme']
    éclairage_intérieur = i['éclairage_intérieur']
    éclairage_intérieur_gênant = i['éclairage_intérieur_gênant']
    infraction=éclairage_intérieur_gênant if éclairage_intérieur else (dispositif_hors_prévisions_code or installation_non_conforme)
    return {
        'infraction_dispositifs': infraction,
        'contravention_troisième_classe': infraction and véhicule_moteur_ou_traction_animale and not engin_déplacement_personnel_ou_cycle,
        'contravention_première_classe': infraction and engin_déplacement_personnel_ou_cycle,
        'immobilisation_possible': infraction,
    }


def r_r313_24(i):
    connexion_non_conforme_arrêté = i['connexion_non_conforme_arrêté']
    équipements_non_conformes = i['équipements_non_conformes']
    nuit_ou_visibilité_insuffisante = i['nuit_ou_visibilité_insuffisante']
    return {
        'contravention_troisième_classe': connexion_non_conforme_arrêté,
        'immobilisation_possible': équipements_non_conformes and nuit_ou_visibilité_insuffisante,
    }


def r_r313_3(i):
    # La catégorie agricole ou travaux publics et la qualité des feux ne sont pas représentées.
    motocyclette_ou_cyclomoteur_deux_roues = i['motocyclette_ou_cyclomoteur_deux_roues']
    tricycle_quadricycle_ou_cyclomoteur_trois_roues = i['tricycle_quadricycle_ou_cyclomoteur_trois_roues']
    largeur_m = i['largeur_m']
    feux_croisement_avant = i['feux_croisement_avant']
    nuit_ou_visibilité_insuffisante = i['nuit_ou_visibilité_insuffisante']
    if min(largeur_m,feux_croisement_avant)<0:
        return None
    minimum=1 if motocyclette_ou_cyclomoteur_deux_roues or (tricycle_quadricycle_ou_cyclomoteur_trois_roues and largeur_m<=Fraction('1.30')) else 2
    infraction=feux_croisement_avant<minimum or ((motocyclette_ou_cyclomoteur_deux_roues or tricycle_quadricycle_ou_cyclomoteur_trois_roues) and feux_croisement_avant>2)
    return {
        'seuil_requis_feux_croisement': minimum,
        'infraction_feux_croisement': infraction,
        'contravention_troisième_classe': infraction,
        'immobilisation_possible': infraction and nuit_ou_visibilité_insuffisante,
    }


def r_r315_4(i):
    traction_animale = i['traction_animale']
    appréciation_relief_exige_frein = i['appréciation_relief_exige_frein']
    frein_ou_enrayage_présent = i['frein_ou_enrayage_présent']
    infraction=traction_animale and appréciation_relief_exige_frein and not frein_ou_enrayage_présent
    return {
        'infraction_frein_traction': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r316_3_1(i):
    conducteur_circule = i['conducteur_circule']
    violation_transparence_vitre = i['violation_transparence_vitre']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    infraction=conducteur_circule and violation_transparence_vitre
    return {
        'infraction_transparence': infraction,
        'points_retires': 3 if infraction else 0,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_r317_5(i):
    # Le seuil de 25 km/h qualifie les seuls EDPM. L’arrêté cyclomoteur peut créer un manquement distinct.
    vehicule_agricole_ou_tp = i['vehicule_agricole_ou_tp']
    cyclomoteur = i['cyclomoteur']
    tricycle_ou_quadricycle = i['tricycle_ou_quadricycle']
    edpm = i['edpm']
    vitesse_max_construction_km_h = i['vitesse_max_construction_km_h']
    compteur_km_present = i['compteur_km_present']
    vehicule_special_armees = i['vehicule_special_armees']
    appreciation_compatible_caracteristiques = i['appreciation_compatible_caracteristiques']
    arrete_cyclomoteur_non_respecte = i['arrete_cyclomoteur_non_respecte']
    if vitesse_max_construction_km_h<0:
        return None
    incompatible=vehicule_special_armees and not appreciation_compatible_caracteristiques
    exclu=vehicule_agricole_ou_tp or cyclomoteur or tricycle_ou_quadricycle or (edpm and vitesse_max_construction_km_h<=25) or incompatible
    return {
        'exclu_compteur_km': exclu,
        'obligation_compteur_km': not exclu,
        'infraction_compteur_km': (not exclu and not compteur_km_present) or (cyclomoteur and arrete_cyclomoteur_non_respecte and not incompatible),
    }


def r_r317_23(i):
    # L’exception agricole ou TP est rattachée à l’aménagement de la première phrase.
    agricole_ou_tp = i['agricole_ou_tp']
    appreciation_amenagement_reduit_risque = i['appreciation_amenagement_reduit_risque']
    coussin_reemploi_installe = i['coussin_reemploi_installe']
    arrete_non_respecte = i['arrete_non_respecte']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    obligation=not agricole_ou_tp
    manquement=obligation and not appreciation_amenagement_reduit_risque
    infraction=manquement or coussin_reemploi_installe or arrete_non_respecte
    return {
        'obligation_amenagement': obligation,
        'manquement_amenagement': manquement,
        'infraction_amenagement': infraction,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_r321_4_1(i):
    vehicule_categorie_visee = i['vehicule_categorie_visee']
    action_vente_ou_mise_service = i['action_vente_ou_mise_service']
    appreciation_risque_important = i['appreciation_risque_important']
    piece_autorisee_autorite = i['piece_autorisee_autorite']
    piece_marquee = i['piece_marquee']
    champ=vehicule_categorie_visee and appreciation_risque_important
    return {
        'vente_irreguliere': champ and action_vente_ou_mise_service and not piece_autorisee_autorite,
        'marquage_manquant': champ and piece_autorisee_autorite and not piece_marquee,
    }


def r_r321_16(i):
    vehicule_isole_ou_element = i['vehicule_isole_ou_element']
    transformation_notable_arrete = i['transformation_notable_arrete']
    demande_reception_prefet = i['demande_reception_prefet']
    obligation=vehicule_isole_ou_element and transformation_notable_arrete
    return {
        'obligation_nouvelle_reception': obligation,
        'manquement_demande_prefet': obligation and not demande_reception_prefet,
    }


def r_r321_24(i):
    cession_realisee = i['cession_realisee']
    cession_notifiee_sans_delai = i['cession_notifiee_sans_delai']
    fabricant_hors_ue = i['fabricant_hors_ue']
    representant_accredite = i['representant_accredite']
    agrement_accorde = i['agrement_accorde']
    non_conforme_type_agree = i['non_conforme_type_agree']
    commission_propose_retrait = i['commission_propose_retrait']
    retrait_decide = i['retrait_decide']
    vente_dispositifs_numero_type = i['vente_dispositifs_numero_type']
    return {
        'manquement_cession': cession_realisee and not cession_notifiee_sans_delai,
        'agrement_irregulier': fabricant_hors_ue and agrement_accorde and not representant_accredite,
        'retrait_agrement_possible': agrement_accorde and non_conforme_type_agree and commission_propose_retrait,
        'vente_suspendue_apres_retrait': retrait_decide and vente_dispositifs_numero_type,
    }


def r_r323_13_1(i):
    # La modification est supposée envisagée. Le délai mesure le moment de communication.
    premiere_proposition_prestations = i['premiere_proposition_prestations']
    heures_depuis_entree_en_vigueur = i['heures_depuis_entree_en_vigueur']
    intention_modification_annoncee = i['intention_modification_annoncee']
    precise_date_heure_entree_en_vigueur = i['precise_date_heure_entree_en_vigueur']
    if heures_depuis_entree_en_vigueur<0:
        return None
    return {
        'delai_premiere_communication_respecte': not premiere_proposition_prestations or heures_depuis_entree_en_vigueur<=48,
        'modification_conforme': intention_modification_annoncee and precise_date_heure_entree_en_vigueur,
    }


def r_r323_18(i):
    # La suspension immédiate d’urgence suit la procédure dérogatoire.
    conditions_delivrance_non_respectees = i['conditions_delivrance_non_respectees']
    manquement_constate = i['manquement_constate']
    personne_entendue = i['personne_entendue']
    droit_de_se_taire_notifie = i['droit_de_se_taire_notifie']
    urgence = i['urgence']
    duree_suspension_mois = i['duree_suspension_mois']
    retrait_prononce = i['retrait_prononce']
    jour_retrait = i['jour_retrait']
    jour_nouvelle_demande = i['jour_nouvelle_demande']
    if duree_suspension_mois<0 or (retrait_prononce and jour_nouvelle_demande<jour_retrait):
        return None
    sanction=(conditions_delivrance_non_respectees or manquement_constate) and personne_entendue and droit_de_se_taire_notifie
    annee=jour_retrait.year+5
    jour=min(jour_retrait.day,calendar.monthrange(annee,jour_retrait.month)[1])
    return {
        'sanction_administrative_possible': sanction,
        'plafond_amende_controleur': Fraction(1500 if sanction else 0),
        'suspension_urgence_valide': urgence and 0<duree_suspension_mois<=2,
        'nouvelle_demande_recevable': not retrait_prononce or jour_nouvelle_demande>=jour_retrait.replace(year=annee,day=jour),
    }


def r_r325_14(i):
    opj_police_gendarmerie_competent = i['opj_police_gendarmerie_competent']
    apja_chef_police_municipale_competent = i['apja_chef_police_municipale_competent']
    apja_paris_controleur_voie_publique = i['apja_paris_controleur_voie_publique']
    vehicule_vole_proprietaire_inconnu_ou_fausses_plaques = i['vehicule_vole_proprietaire_inconnu_ou_fausses_plaques']
    accord_prealable_expres = i['accord_prealable_expres']
    habilite=opj_police_gendarmerie_competent or apja_chef_police_municipale_competent or apja_paris_controleur_voie_publique
    return {
        'prescription_par_habilite': habilite,
        'prescription_valide_cas_restreint': habilite and (not vehicule_vole_proprietaire_inconnu_ou_fausses_plaques or opj_police_gendarmerie_competent or accord_prealable_expres),
    }


def r_r325_32(i):
    # L’injonction de remettre le certificat est supposée applicable, faute d’entrée sur l’immatriculation.
    jours_ouvrables_depuis_mise_en_fourrière = i['jours_ouvrables_depuis_mise_en_fourrière']
    lettre_recommandée_avec_ar = i['lettre_recommandée_avec_ar']
    mention_auteur_et_motif = i['mention_auteur_et_motif']
    mention_décision_de_classement = i['mention_décision_de_classement']
    mention_autorité_de_mainlevée = i['mention_autorité_de_mainlevée']
    mention_justificatifs_assurance_permis = i['mention_justificatifs_assurance_permis']
    mention_injonction_certificat = i['mention_injonction_certificat']
    mention_mise_en_demeure = i['mention_mise_en_demeure']
    mention_avertissement_abandon = i['mention_avertissement_abandon']
    mention_frais = i['mention_frais']
    mention_copie_fiche = i['mention_copie_fiche']
    mention_voies_de_recours = i['mention_voies_de_recours']
    gage_inscrit = i['gage_inscrit']
    copie_adressée_au_créancier_rar = i['copie_adressée_au_créancier_rar']
    if jours_ouvrables_depuis_mise_en_fourrière<0:
        return None
    return {
        'notification_régulière': jours_ouvrables_depuis_mise_en_fourrière<=5 and all((lettre_recommandée_avec_ar,mention_auteur_et_motif,mention_décision_de_classement,mention_autorité_de_mainlevée,mention_justificatifs_assurance_permis,mention_injonction_certificat,mention_mise_en_demeure,mention_avertissement_abandon,mention_frais,mention_copie_fiche,mention_voies_de_recours)),
        'copie_créancier_régulière': not gage_inscrit or copie_adressée_au_créancier_rar,
    }


def r_r329_4(i):
    retrait_proposé_par_autorité = i['retrait_proposé_par_autorité']
    appréciation_motif_retrait = i['appréciation_motif_retrait']
    agent_mis_à_même_d_observer = i['agent_mis_à_même_d_observer']
    urgence = i['urgence']
    return {
        'retrait_régulier': retrait_proposé_par_autorité and appréciation_motif_retrait and (agent_mis_à_même_d_observer or urgence),
    }


def r_r329_11(i):
    pv_immédiat = i['pv_immédiat']
    numéro_ordre_pv = i['numéro_ordre_pv']
    date_heure_lieu_pv = i['date_heure_lieu_pv']
    mention_agent = i['mention_agent']
    mention_personne_prélevée = i['mention_personne_prélevée']
    mention_description_produit = i['mention_description_produit']
    mention_identité_produit = i['mention_identité_produit']
    numéro_prélèvement = i['numéro_prélèvement']
    signature_agent = i['signature_agent']
    renonciation_au_remboursement = i['renonciation_au_remboursement']
    renonciation_remboursement_mentionnée = i['renonciation_remboursement_mentionnée']
    renonciation_reguliere=not renonciation_au_remboursement or renonciation_remboursement_mentionnée
    return {
        'pv_régulier': all((pv_immédiat,numéro_ordre_pv,date_heure_lieu_pv,mention_agent,mention_personne_prélevée,mention_description_produit,mention_identité_produit,numéro_prélèvement,signature_agent,renonciation_reguliere)),
        'renonciation_mentionnée_régulière': renonciation_reguliere,
    }


def r_r343_3(i):
    # L’appréciation de danger inclut la menace pour la chaussée. Un dépassement de poids doit aussi franchir 5 %.
    ivresse_presumee = i['ivresse_presumee']
    permis_absent = i['permis_absent']
    appréciation_danger_important = i['appréciation_danger_important']
    mauvais_etat_ou_equipement_non_conforme = i['mauvais_etat_ou_equipement_non_conforme']
    depassement_poids_ou_essieu_pourcent = i['depassement_poids_ou_essieu_pourcent']
    transport_exceptionnel_sans_document = i['transport_exceptionnel_sans_document']
    vehicule_deteriore_route = i['vehicule_deteriore_route']
    infraction_matieres_dangereuses_restrictions = i['infraction_matieres_dangereuses_restrictions']
    infraction_organes_moteurs = i['infraction_organes_moteurs']
    infraction_manoeuvres_visibilite = i['infraction_manoeuvres_visibilite']
    infraction_autorisation_mise_circulation = i['infraction_autorisation_mise_circulation']
    infraction_conditions_travail_ou_documents = i['infraction_conditions_travail_ou_documents']
    infraction_assurance = i['infraction_assurance']
    infraction_cyclomoteur_casque = i['infraction_cyclomoteur_casque']
    infraction_visite_technique = i['infraction_visite_technique']
    infraction_arret_stationnement = i['infraction_arret_stationnement']
    refus_faire_cesser_malgre_injonction = i['refus_faire_cesser_malgre_injonction']
    motif=ivresse_presumee or permis_absent or infraction_conditions_travail_ou_documents
    danger=appréciation_danger_important and (mauvais_etat_ou_equipement_non_conforme or depassement_poids_ou_essieu_pourcent>5)
    return {
        'immobilisation_possible': motif or danger or any((transport_exceptionnel_sans_document,vehicule_deteriore_route,infraction_matieres_dangereuses_restrictions,infraction_organes_moteurs,infraction_manoeuvres_visibilite,infraction_autorisation_mise_circulation,infraction_assurance,infraction_cyclomoteur_casque,infraction_visite_technique,(infraction_arret_stationnement and refus_faire_cesser_malgre_injonction))),
        'motif_1_2_10': motif,
        'motif_13_visite_technique': infraction_visite_technique,
    }


def r_r411_21(i):
    infraction_barriere_degel = i['infraction_barriere_degel']
    recidive = i['recidive']
    limitation_prononcee = i['limitation_prononcee']
    return {
        'contravention_5e_classe': infraction_barriere_degel,
        'regime_recidive_132_11': infraction_barriere_degel and recidive,
        'suspension_permis_possible': infraction_barriere_degel,
        'suspension_limitee_hors_activite_pro': infraction_barriere_degel and limitation_prononcee,
        'immobilisation_possible': infraction_barriere_degel,
    }


def r_r411_28(i):
    agent_regle_circulation_present = i['agent_regle_circulation_present']
    indication_agent_non_respectee = i['indication_agent_non_respectee']
    return {
        'indication_agent_prevaut': agent_regle_circulation_present,
        'contravention_4e_classe': agent_regle_circulation_present and indication_agent_non_respectee,
    }


def r_r412_2(i):
    # Les exemptions du III visent le dispositif enfant, tandis que le I conserve son champ et ses propres obligations.
    véhicule_9_places_ou_moins = i['véhicule_9_places_ou_moins']
    passager_moins_18_ans = i['passager_moins_18_ans']
    maintenu_par_retenue_ou_ceinture = i['maintenu_par_retenue_ou_ceinture']
    siège_sans_ceinture = i['siège_sans_ceinture']
    enfant_moins_3_ans_transporté_sur_siège = i['enfant_moins_3_ans_transporté_sur_siège']
    enfant_moins_10_ans = i['enfant_moins_10_ans']
    enfant_retenu_par_système_homologué = i['enfant_retenu_par_système_homologué']
    appréciation_système_adapté_morphologie_poids = i['appréciation_système_adapté_morphologie_poids']
    morphologie_adaptée_ceinture = i['morphologie_adaptée_ceinture']
    certificat_exemption_valide = i['certificat_exemption_valide']
    transporté_taxi_ou_transport_commun = i['transporté_taxi_ou_transport_commun']
    general=véhicule_9_places_ou_moins and ((passager_moins_18_ans and not maintenu_par_retenue_ou_ceinture and not siège_sans_ceinture) or (siège_sans_ceinture and enfant_moins_3_ans_transporté_sur_siège))
    special=enfant_moins_10_ans and not (morphologie_adaptée_ceinture or certificat_exemption_valide or transporté_taxi_ou_transport_commun) and not (enfant_retenu_par_système_homologué and appréciation_système_adapté_morphologie_poids)
    return {
        'classe_de_contravention': 4 if general or special else None,
    }


def r_r412_9(i):
    # Les dérogations au maintien à droite sont distinctes de la circulation sur la moitié gauche d’une chaussée à double sens.
    marche_normale = i['marche_normale']
    véhicule_près_bord_droit = i['véhicule_près_bord_droit']
    appréciation_état_profil_empêche = i['appréciation_état_profil_empêche']
    giratoire_plusieurs_voies_sortie_à_gauche = i['giratoire_plusieurs_voies_sortie_à_gauche']
    edp_cyclomobile_léger_ou_cycle = i['edp_cyclomobile_léger_ou_cycle']
    trajectoire_cycle_matérialisée_permet = i['trajectoire_cycle_matérialisée_permet']
    vitesse_maximale_autorisée_km_h = i['vitesse_maximale_autorisée_km_h']
    écart_véhicule_stationné_nécessaire = i['écart_véhicule_stationné_nécessaire']
    circule_partie_gauche_double_sens = i['circule_partie_gauche_double_sens']
    exemption_R411_31_ou_R414_3_1 = i['exemption_R411_31_ou_R414_3_1']
    exemption_R412_11_1_ou_R412_11_3 = i['exemption_R412_11_1_ou_R412_11_3']
    if vitesse_maximale_autorisée_km_h<0:
        return None
    champ=marche_normale and not (exemption_R411_31_ou_R414_3_1 or exemption_R412_11_1_ou_R412_11_3)
    ecart_permis=appréciation_état_profil_empêche or giratoire_plusieurs_voies_sortie_à_gauche or (edp_cyclomobile_léger_ou_cycle and (trajectoire_cycle_matérialisée_permet or (vitesse_maximale_autorisée_km_h<=50 and écart_véhicule_stationné_nécessaire)))
    bord=champ and not véhicule_près_bord_droit and not ecart_permis
    gauche=champ and circule_partie_gauche_double_sens
    return {
        'infraction_bord_droit': bord,
        'infraction_partie_gauche': gauche,
        'classe_bord_droit': 2 if bord else None,
        'classe_partie_gauche': 4 if gauche else None,
        'suspension_partie_gauche_années': 3 if gauche else None,
        'réduction_de_points_partie_gauche': 3 if gauche else None,
    }


def r_r412_46(i):
    animaux_entrave_circulation_publique = i['animaux_entrave_circulation_publique']
    appréciation_croisement_dépassement_satisfaisants = i['appréciation_croisement_dépassement_satisfaisants']
    infraction=animaux_entrave_circulation_publique or not appréciation_croisement_dépassement_satisfaisants
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_11(i):
    # L’interface regroupe poids et dimensions par « ou », alors que le texte les joint par « et ».
    engin_service_hivernal = i['engin_service_hivernal']
    poids_ou_dimensions_excèdent_limites = i['poids_ou_dimensions_excèdent_limites']
    return {
        'vitesse_maximale_km_h': 50 if engin_service_hivernal and poids_ou_dimensions_excèdent_limites else None,
    }


def r_r413_4(i):
    # Une règle d’abaissement conserve une limite ordinaire déjà inférieure à 50.
    visibilite_metres = i['visibilite_metres']
    vitesse_normale_km_h = i['vitesse_normale_km_h']
    if min(visibilite_metres,vitesse_normale_km_h)<0:
        return None
    applicable=visibilite_metres<50
    return {
        'vitesse_maximale_km_h': Fraction(min(vitesse_normale_km_h,50) if applicable else vitesse_normale_km_h),
        'regle_applicable': applicable,
    }


def r_r413_9(i):
    # Zéro est la valeur conventionnelle hors champ. Le périphérique prime sur la règle d’agglomération.
    matieres_dangereuses = i['matieres_dangereuses']
    transport_exceptionnel = i['transport_exceptionnel']
    poids_total_tonnes = i['poids_total_tonnes']
    en_agglomeration = i['en_agglomeration']
    boulevard_peripherique_paris = i['boulevard_peripherique_paris']
    est_autoroute = i['est_autoroute']
    prioritaire_signalee = i['prioritaire_signalee']
    vehicule_caracteristiques_arrete = i['vehicule_caracteristiques_arrete']
    if poids_total_tonnes<0:
        return None
    applicable=(matieres_dangereuses and poids_total_tonnes>12) or transport_exceptionnel
    vitesse=70 if boulevard_peripherique_paris else 50 if en_agglomeration else 80 if est_autoroute else 70 if prioritaire_signalee and vehicule_caracteristiques_arrete else 60
    return {
        'vitesse_matieres_dangereuses_km_h': Fraction(vitesse if applicable else 0),
        'regle_applicable': applicable,
    }


def r_r414_12(i):
    depassement_au_passage_a_niveau = i['depassement_au_passage_a_niveau']
    passage_a_niveau_barrieres = i['passage_a_niveau_barrieres']
    infraction=depassement_au_passage_a_niveau and not passage_a_niveau_barrieres
    return {
        'infraction_depassement_passage_a_niveau': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r414_5(i):
    approche_passage_pietons = i['approche_passage_pietons']
    effectue_depassement = i['effectue_depassement']
    conducteur_s_est_assure_aucun_pieton_engage = i['conducteur_s_est_assure_aucun_pieton_engage']
    infraction=approche_passage_pietons and effectue_depassement and not conducteur_s_est_assure_aucun_pieton_engage
    return {
        'infraction_depassement_passage_pietons': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r415_11(i):
    pieton_engage_regulierement = i['pieton_engage_regulierement']
    appréciation_intention_claire = i['appréciation_intention_claire']
    pieton_aire_pietonne_ou_zone_rencontre = i['pieton_aire_pietonne_ou_zone_rencontre']
    cede_passage = i['cede_passage']
    infraction=(pieton_engage_regulierement or appréciation_intention_claire or pieton_aire_pietonne_ou_zone_rencontre) and not cede_passage
    return {
        'infraction_cession_pieton': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 6 if infraction else 0,
    }


def r_r416_10(i):
    cycle_ou_remorque_circule = i['cycle_ou_remorque_circule']
    feu_position_allume = i['feu_position_allume']
    feu_rouge_arriere_allume = i['feu_rouge_arriere_allume']
    infraction=cycle_ou_remorque_circule and not (feu_position_allume and feu_rouge_arriere_allume)
    return {
        'infraction_eclairage_cycle': infraction,
        'classe_contravention': 1 if infraction else 0,
    }


def r_r416_14(i):
    remorque_non_accouplee_arret_ou_stationnement = i['remorque_non_accouplee_arret_ou_stationnement']
    feux_r416_12_presents = i['feux_r416_12_presents']
    feu_blanc_avant_et_rouge_arriere_cote_oppose = i['feu_blanc_avant_et_rouge_arriere_cote_oppose']
    infraction=remorque_non_accouplee_arret_ou_stationnement and not (feux_r416_12_presents or feu_blanc_avant_et_rouge_arriere_cote_oppose)
    return {
        'infraction_remorque_non_signalee': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r417_2(i):
    # Sans heure ni règle locale, on applique les côtés du II pendant toute la journée.
    stationnement_alterne_arrete = i['stationnement_alterne_arrete']
    stationne = i['stationne']
    cote_numeros_impairs = i['cote_numeros_impairs']
    jour_du_mois = i['jour_du_mois']
    if not 1<=jour_du_mois<=31:
        return None
    infraction=stationnement_alterne_arrete and stationne and (cote_numeros_impairs!=(jour_du_mois<=15))
    return {
        'infraction_stationnement_alterne': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r418_4(i):
    publicite_ou_enseigne = i['publicite_ou_enseigne']
    appréciation_reduit_visibilite_ou_efficacite = i['appréciation_reduit_visibilite_ou_efficacite']
    appréciation_eblouissement = i['appréciation_eblouissement']
    appréciation_attention_dangereuse = i['appréciation_attention_dangereuse']
    return {
        'interdiction_publicite_securite': publicite_ou_enseigne and (appréciation_reduit_visibilite_ou_efficacite or appréciation_eblouissement or appréciation_attention_dangereuse),
    }


def r_r421_1(i):
    sur_autoroute = i['sur_autoroute']
    sur_bretelle_raccordement = i['sur_bretelle_raccordement']
    return {
        'regime_autoroutier_applicable': sur_autoroute or sur_bretelle_raccordement,
    }


def r_r421_4(i):
    # « Avant signaux » comprend l’instant où le conducteur les atteint.
    conducteur = i['conducteur']
    sur_autoroute = i['sur_autoroute']
    bretelle_sortie_annoncee = i['bretelle_sortie_annoncee']
    bifurcation_annoncee = i['bifurcation_annoncee']
    veut_bretelle_sortie = i['veut_bretelle_sortie']
    veut_branche_bifurcation = i['veut_branche_bifurcation']
    voie_atteinte_avant_signaux = i['voie_atteinte_avant_signaux']
    obligation=conducteur and sur_autoroute and ((bretelle_sortie_annoncee and veut_bretelle_sortie) or (bifurcation_annoncee and veut_branche_bifurcation))
    return {
        'obligation_changer_voie': obligation,
        'contravention_deuxieme_classe': obligation and not voie_atteinte_avant_signaux,
    }


def r_r431_1_3(i):
    # « Sans casque » inclut un casque non conforme ou détaché.
    age_occupant_ans = i['age_occupant_ans']
    age_accompagnateur_ans = i['age_accompagnateur_ans']
    transporte_enfant_moins_12 = i['transporte_enfant_moins_12']
    accompagne_cycliste_moins_12 = i['accompagne_cycliste_moins_12']
    autorite_droit_ou_fait = i['autorite_droit_ou_fait']
    enfant_sans_casque = i['enfant_sans_casque']
    if min(age_occupant_ans,age_accompagnateur_ans)<0:
        return None
    return {
        'obligation_casque_occupant': age_occupant_ans<12,
        'contravention_quatrieme_classe': age_accompagnateur_ans>=18 and (transporte_enfant_moins_12 or (accompagne_cycliste_moins_12 and autorite_droit_ou_fait)) and enfant_sans_casque,
    }


def r_r432_7(i):
    # Les exemptions désignent le droit d’accès effectif, sous réserve de l’autorisation requise au II.
    materiel_non_immatricule_ou_non_motorise = i['materiel_non_immatricule_ou_non_motorise']
    services_prioritaires = i['services_prioritaires']
    services_autres = i['services_autres']
    personnel_pied_velo_cyclomoteur = i['personnel_pied_velo_cyclomoteur']
    autorisation_speciale = i['autorisation_speciale']
    materiel=materiel_non_immatricule_ou_non_motorise and (services_prioritaires or services_autres)
    personnel=personnel_pied_velo_cyclomoteur and (services_prioritaires or services_autres)
    autorise=services_prioritaires or autorisation_speciale
    return {
        'exemption_acces_materiel': materiel and autorise,
        'exemption_acces_personnel': personnel and autorise,
        'manquement_autorisation_speciale': (materiel or personnel) and not autorise,
    }


def r_r434_2(i):
    # L’interface ne décrit ni l’attelage de front ni l’écart latéral, supposé couvert par l’entrée d’attache.
    nombre_vehicules = i['nombre_vehicules']
    animaux_premier = i['animaux_premier']
    animaux_second = i['animaux_second']
    animaux_troisieme = i['animaux_troisieme']
    attaches_arriere_precedent = i['attaches_arriere_precedent']
    if min(nombre_vehicules,animaux_premier,animaux_second,animaux_troisieme)<0:
        return None
    deux=nombre_vehicules==2 and (animaux_premier>4 or animaux_second>2)
    trois=nombre_vehicules==3 and (animaux_premier>2 or animaux_second!=1 or animaux_troisieme!=1)
    attache=nombre_vehicules in (2,3) and not attaches_arriere_precedent
    return {
        'non_conforme_deux_vehicules': deux,
        'non_conforme_trois_vehicules': trois,
        'non_conforme_attache': attache,
        'contravention_deuxieme_classe': deux or trois or attache,
    }
