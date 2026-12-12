import datetime
from fractions import Fraction
import calendar


def r_l130_1(i):
    # L’exclusion liée aux manifestations est appliquée aux deux catégories.
    designe_par_arrete_conjoint = i['designe_par_arrete_conjoint']
    affecte_circonscription_ressort_cour_appel = i['affecte_circonscription_ressort_cour_appel']
    vise_3e_article_16_cpp = i['vise_3e_article_16_cpp']
    infraction_code_route = i['infraction_code_route']
    atteinte_involontaire_accident_circulation = i['atteinte_involontaire_accident_circulation']
    liee_manifestation_voie_publique = i['liee_manifestation_voie_publique']
    return {
        'qualite_opj_limitee': designe_par_arrete_conjoint and affecte_circonscription_ressort_cour_appel and not vise_3e_article_16_cpp and (infraction_code_route or atteinte_involontaire_accident_circulation) and not liee_manifestation_voie_publique,
    }


def r_l130_9_2(i):
    # Zéro représente la destruction immédiate. Procédure pénale et pesée homologuée absentes de l’interface.
    arrete_representant_etat_autorise = i['arrete_representant_etat_autorise']
    poids_conforme = i['poids_conforme']
    duree_conservation_jours_ouvres = i['duree_conservation_jours_ouvres']
    agents_habilites_transport = i['agents_habilites_transport']
    if duree_conservation_jours_ouvres<0:
        return None
    return {
        'dispositif_autorise': arrete_representant_etat_autorise and agents_habilites_transport,
        'conservation_conforme': duree_conservation_jours_ouvres == 0 if poids_conforme else duree_conservation_jours_ouvres <= 8,
    }


def r_l221_2_1(i):
    conduit_sans_permis_correspondant = i['conduit_sans_permis_correspondant']
    usage_permis_faux_ou_falsifie = i['usage_permis_faux_ou_falsifie']
    vehicule_du_condamne = i['vehicule_du_condamne']
    dispense_motivee = i['dispense_motivee']
    delit=conduit_sans_permis_correspondant and usage_permis_faux_ou_falsifie
    return {
        'infraction': delit,
        'emprisonnement_en_mois': 60 if delit else 0,
        'amende': Fraction(75000 if delit else 0),
        'confiscation_obligatoire': delit and vehicule_du_condamne and not dispense_motivee,
        'peines_complementaires_eligibles': delit,
    }


def r_l224_13(i):
    peine_permis_prononcee = i['peine_permis_prononcee']
    return {
        'eligible_execution_provisoire': peine_permis_prononcee,
    }


def r_l224_3(i):
    brevet_militaire = i['brevet_militaire']
    motif_cas_i_3_7 = i['motif_cas_i_3_7']
    return {
        'transmission_militaire_requise': brevet_militaire and motif_cas_i_3_7,
    }


def r_l224_9(i):
    # La durée administrative peut avoir été exécutée avant le jugement. « Ne prononce pas » suppose une décision rendue.
    mesure_administrative_en_cours = i['mesure_administrative_en_cours']
    mesure_judiciaire_restrictive_executoire = i['mesure_judiciaire_restrictive_executoire']
    non_lieu_ou_relaxe = i['non_lieu_ou_relaxe']
    juridiction_prononce_mesure = i['juridiction_prononce_mesure']
    meme_ordre = i['meme_ordre']
    longueur_administrative_mois = i['longueur_administrative_mois']
    longueur_judiciaire_mois = i['longueur_judiciaire_mois']
    if min(longueur_administrative_mois,longueur_judiciaire_mois)<0:
        return None
    non_avenue=mesure_administrative_en_cours and (non_lieu_ou_relaxe or not juridiction_prononce_mesure)
    return {
        'mesure_administrative_cesse': mesure_administrative_en_cours and mesure_judiciaire_restrictive_executoire,
        'mesure_administrative_non_avenue': non_avenue,
        'longueur_judiciaire_restante_mois': max(0,longueur_judiciaire_mois-longueur_administrative_mois) if juridiction_prononce_mesure and meme_ordre and not non_lieu_ou_relaxe else longueur_judiciaire_mois,
    }


def r_l234_12(i):
    recidive = i['recidive']
    infraction_l234_1_ou_l234_8 = i['infraction_l234_1_ou_l234_8']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    decision_motivee_ne_pas_confisquer = i['decision_motivee_ne_pas_confisquer']
    detournement_vehicule_confisque = i['detournement_vehicule_confisque']
    eligible=recidive and infraction_l234_1_ou_l234_8 and est_proprietaire_vehicule
    return {
        'confiscation_obligatoire': eligible and not decision_motivee_ne_pas_confisquer,
        'immobilisation_plafond_mois': 12 if eligible else 0,
        'delit_detournement_vehicule': detournement_vehicule_confisque,
    }


def r_l234_8(i):
    refus_verification_alcool = i['refus_verification_alcool']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    interdiction_anti_demarrage_prononcee = i['interdiction_anti_demarrage_prononcee']
    peine_annulation_ou_suspension_prononcee = i['peine_annulation_ou_suspension_prononcee']
    return {
        'delit': refus_verification_alcool,
        'emprisonnement_ans': 3 if refus_verification_alcool else 0,
        'amende': Fraction(9000 if refus_verification_alcool else 0),
        'suspension_plafond_ans': 3 if refus_verification_alcool else 0,
        'suspension_sans_sursis': refus_verification_alcool,
        'annulation_permis_plafond_ans': 3 if refus_verification_alcool else 0,
        'interdiction_vehicules_plafond_ans': 5 if refus_verification_alcool else 0,
        'anti_demarrage_plafond_ans': 5 if refus_verification_alcool else 0,
        'anti_demarrage_apres_peine': refus_verification_alcool and interdiction_anti_demarrage_prononcee and peine_annulation_ou_suspension_prononcee,
        'confiscation_encourue': refus_verification_alcool and est_proprietaire_vehicule,
        'tig_jours_amende_encourus': refus_verification_alcool,
        'stage_securite_routiere_encourue': refus_verification_alcool,
        'reduction_points_moitie': refus_verification_alcool,
    }


def r_l317_11(i):
    vehicule_risque_passage_niveau = i['vehicule_risque_passage_niveau']
    responsable_exploitation = i['responsable_exploitation']
    transport_public_collectif_personnes = i['transport_public_collectif_personnes']
    itineraire_alternatif_possible = i['itineraire_alternatif_possible']
    trajet_regime_declaration_autorisation = i['trajet_regime_declaration_autorisation']
    trajet_realise = i['trajet_realise']
    champ=vehicule_risque_passage_niveau and not transport_public_collectif_personnes
    return {
        'obligation_equipement_passage_niveau': champ and responsable_exploitation,
        'itineraire_alternatif_proposable': champ and itineraire_alternatif_possible and not trajet_regime_declaration_autorisation,
        'maintenance_dispositif_requise': champ and responsable_exploitation and trajet_realise,
        'activation_conducteur_requise': champ and trajet_realise,
    }


def r_l321_4(i):
    appréciation_responsabilité = i['appréciation_responsabilité']
    infraction_l321_1 = i['infraction_l321_1']
    return {
        'peines_applicables': appréciation_responsabilité and infraction_l321_1,
    }


def r_l322_4(i):
    # La levée suppose une suspension existante et, pour l’absence de confiscation, une décision rendue. Ces états manquent.
    pv_declaration_mensongere = i['pv_declaration_mensongere']
    heures_depuis_constat = i['heures_depuis_constat']
    classement_sans_suite = i['classement_sans_suite']
    non_lieu = i['non_lieu']
    relaxe = i['relaxe']
    confiscation_prononcee = i['confiscation_prononcee']
    regularisee = i['regularisee']
    if heures_depuis_constat<0:
        return None
    return {
        'suspension_possible': pv_declaration_mensongere and heures_depuis_constat<=24,
        'levee_suspension': pv_declaration_mensongere and (classement_sans_suite or non_lieu or relaxe or not confiscation_prononcee or regularisee),
    }


def r_l325_3_1(i):
    fait_obstacle_immobilisation = i['fait_obstacle_immobilisation']
    conducteur_du_vehicule = i['conducteur_du_vehicule']
    personne_physique = i['personne_physique']
    suspension_ans = i['suspension_ans']
    if suspension_ans<0:
        return None
    delit=fait_obstacle_immobilisation and conducteur_du_vehicule
    return {
        'delit_obstacle_fourriere': delit,
        'peines_complementaires_valides': delit and personne_physique and suspension_ans<=3,
        'reduction_points_permis': delit,
        'plafond_emprisonnement_mois': 3 if delit else 0,
        'plafond_amende': Fraction(3750 if delit else 0),
    }


def r_l326_7(i):
    exerce_activite_expert = i['exerce_activite_expert']
    contrat_rc_activites = i['contrat_rc_activites']
    garanties_minimales_arrete = i['garanties_minimales_arrete']
    return {
        'manquement_assurance_expert': exerce_activite_expert and not (contrat_rc_activites and garanties_minimales_arrete),
    }


def r_l329_1(i):
    vehicule_controle_categorie = i['vehicule_controle_categorie']
    mis_a_disposition_territoire = i['mis_a_disposition_territoire']
    exclu_article_18_reglement_167_2013 = i['exclu_article_18_reglement_167_2013']
    piece_ou_equipement_controle = i['piece_ou_equipement_controle']
    feux_speciaux_avertissement = i['feux_speciaux_avertissement']
    return {
        'dans_champ_controle': (vehicule_controle_categorie and mis_a_disposition_territoire and not exclu_article_18_reglement_167_2013) or piece_ou_equipement_controle or feux_speciaux_avertissement,
    }


def r_l329_27(i):
    autorite_ue_ou_commission = i['autorite_ue_ou_commission']
    champ_reglementation_europeenne = i['champ_reglementation_europeenne']
    return {
        'communication_ue_permise': autorite_ue_ou_commission and champ_reglementation_europeenne,
    }


def r_l329_40(i):
    # Les montants proposés sont plafonnés. Zéro représente une sanction pécuniaire non retenue.
    mesure_non_exécutée = i['mesure_non_exécutée']
    appréciation_montant_de_l_amende = i['appréciation_montant_de_l_amende']
    appréciation_astreinte_journalière = i['appréciation_astreinte_journalière']
    appréciation_restriction_accès = i['appréciation_restriction_accès']
    if min(appréciation_montant_de_l_amende,appréciation_astreinte_journalière)<0:
        return None
    return {
        'sanction_possible': mesure_non_exécutée,
        'amende_retenue': Fraction(min(appréciation_montant_de_l_amende,100000) if mesure_non_exécutée else 0),
        'astreinte_retenue_par_jour': Fraction(min(appréciation_astreinte_journalière,10000) if mesure_non_exécutée else 0),
        'restriction_accès_ordonnée': mesure_non_exécutée and appréciation_restriction_accès,
    }


def r_l330_6(i):
    prend_nom_d_une_personne = i['prend_nom_d_une_personne']
    circonstances_d_enregistrement_déterminées_ou_possibles = i['circonstances_d_enregistrement_déterminées_ou_possibles']
    return {
        'infraction_usurpation_de_nom': prend_nom_d_une_personne and circonstances_d_enregistrement_déterminées_ou_possibles,
    }


def r_l411_4(i):
    président_empêché = i['président_empêché']
    conseiller_suppléant_dans_l_ordre = i['conseiller_suppléant_dans_l_ordre']
    délégation_par_arrêté = i['délégation_par_arrêté']
    délégation_rapportée = i['délégation_rapportée']
    return {
        'intérim_admis': président_empêché and conseiller_suppléant_dans_l_ordre,
        'délégation_subsistante': délégation_par_arrêté and not délégation_rapportée,
    }


def r_a325_13(i):
    gardien_identifie = i['gardien_identifie']
    autorite_renseignee = i['autorite_renseignee']
    date_constatation_renseignee = i['date_constatation_renseignee']
    motivation_renseignee = i['motivation_renseignee']
    auteur_fiche_renseigne = i['auteur_fiche_renseigne']
    lieu_enlevement_renseigne = i['lieu_enlevement_renseigne']
    vehicule_identifie = i['vehicule_identifie']
    etat_vehicule_renseigne = i['etat_vehicule_renseigne']
    coordonnees_fourriere_renseignees = i['coordonnees_fourriere_renseignees']
    observations_renseignees = i['observations_renseignees']
    date_heure_entree_renseignee = i['date_heure_entree_renseignee']
    date_heure_sortie_renseignee = i['date_heure_sortie_renseignee']
    vehicule_detruit = i['vehicule_detruit']
    entreprise_destruction_renseignee = i['entreprise_destruction_renseignee']
    return {
        'donnees_d_entree_completes': all((gardien_identifie,autorite_renseignee,date_constatation_renseignee,motivation_renseignee,auteur_fiche_renseigne,lieu_enlevement_renseigne,vehicule_identifie,etat_vehicule_renseigne,coordonnees_fourriere_renseignees,observations_renseignees,date_heure_entree_renseignee)),
        'donnees_de_sortie_completes': date_heure_sortie_renseignee and (not vehicule_detruit or entreprise_destruction_renseignee),
    }


def r_r130_6(i):
    agent_transport_terrestre = i['agent_transport_terrestre']
    infraction_du_1_liste = i['infraction_du_1_liste']
    infraction_vitesse_max = i['infraction_vitesse_max']
    vehicule_chronotachygraphe_oblige = i['vehicule_chronotachygraphe_oblige']
    connexe_professions_transport = i['connexe_professions_transport']
    infraction_R130_1_1_2 = i['infraction_R130_1_1_2']
    infraction_R211_14_assurances = i['infraction_R211_14_assurances']
    return {
        'peut_constater': agent_transport_terrestre and (infraction_du_1_liste or (infraction_vitesse_max and vehicule_chronotachygraphe_oblige) or (connexe_professions_transport and infraction_R130_1_1_2) or infraction_R211_14_assurances),
    }


def r_r212_3(i):
    titre_professionnel_enseignant_ou_cc = i['titre_professionnel_enseignant_ou_cc']
    bepecaser_obtenu = i['bepecaser_obtenu']
    date_obtention_bepecaser = i['date_obtention_bepecaser']
    mention_obtenue = i['mention_obtenue']
    date_obtention_mention = i['date_obtention_mention']
    titre_III_enumere = i['titre_III_enumere']
    qualification_IV = i['qualification_IV']
    diplome_etat_tiers_reconnu = i['diplome_etat_tiers_reconnu']
    return {
        'titre_ou_diplome_reconnu': titre_professionnel_enseignant_ou_cc or (bepecaser_obtenu and date_obtention_bepecaser < datetime.date(2016,12,31)) or (mention_obtenue and date_obtention_mention < datetime.date(2019,12,31)) or titre_III_enumere or qualification_IV or diplome_etat_tiers_reconnu,
    }


def r_r221_3_11(i):
    publie_liste_sites = i['publie_liste_sites']
    recueille_donnees_ministre = i['recueille_donnees_ministre']
    verifie_eligibilite_candidat = i['verifie_eligibilite_candidat']
    transmet_reponses_candidats = i['transmet_reponses_candidats']
    communique_resultats_candidats = i['communique_resultats_candidats']
    garanties_et_cahier_respectes = i['garanties_et_cahier_respectes']
    rapport_exploitation_annuel_transmis = i['rapport_exploitation_annuel_transmis']
    demande_information_statistique = i['demande_information_statistique']
    information_statistique_fournie = i['information_statistique_fournie']
    demande_audit_securite = i['demande_audit_securite']
    audit_securite_realise = i['audit_securite_realise']
    rapport_audits_internes_rendu = i['rapport_audits_internes_rendu']
    demande_donnees_fraude = i['demande_donnees_fraude']
    donnees_fraude_transmises = i['donnees_fraude_transmises']
    cooperation_controles = i['cooperation_controles']
    return {
        'respecte_obligations_organisateur': all((publie_liste_sites,recueille_donnees_ministre,verifie_eligibilite_candidat,transmet_reponses_candidats,communique_resultats_candidats,garanties_et_cahier_respectes,rapport_exploitation_annuel_transmis,not demande_information_statistique or information_statistique_fournie,not demande_audit_securite or audit_securite_realise,rapport_audits_internes_rendu,not demande_donnees_fraude or donnees_fraude_transmises,cooperation_controles)),
    }


def r_r221_12(i):
    affection_compatible_aggravable = i['affection_compatible_aggravable']
    appréciation_limitation_validite = i['appréciation_limitation_validite']
    return {
        'validite_limitee': affection_compatible_aggravable and appréciation_limitation_validite,
    }


def r_r221_17(i):
    test_concluant = i['test_concluant']
    age_conforme_arrete = i['age_conforme_arrete']
    return {
        'participation_autorisee': test_concluant and age_conforme_arrete,
    }


def r_r222_3(i):
    # À la date anniversaire, le délai est expiré. Le 29 février est ramené au dernier jour de février.
    permis_hors_ue_eee_valide = i['permis_hors_ue_eee_valide']
    date_residence_normale = i['date_residence_normale']
    date_du_jour = i['date_du_jour']
    annee=date_residence_normale.year+1
    jour=min(date_residence_normale.day,calendar.monthrange(annee,date_residence_normale.month)[1])
    fin=date_residence_normale.replace(year=annee,day=jour)
    encore=date_du_jour<fin
    return {
        'reconnu_pays_tiers': permis_hors_ue_eee_valide and encore,
        'perte_droit_conduire_pays_tiers': permis_hors_ue_eee_valide and not encore,
        'echange_pays_tiers_possible': permis_hors_ue_eee_valide and date_residence_normale<=date_du_jour and encore,
    }


def r_r224_1(i):
    retention_decidee = i['retention_decidee']
    avis_remis_immediatement = i['avis_remis_immediatement']
    return {
        'avis_retention_conforme': not retention_decidee or avis_remis_immediatement,
    }


def r_r224_17(i):
    # L’entrée « peine suspension » désigne une infraction passible de suspension.
    decision_executoire_ou_definitive = i['decision_executoire_ou_definitive']
    decision_peine_suspension = i['decision_peine_suspension']
    decision_atteinte_involontaire_conduite = i['decision_atteinte_involontaire_conduite']
    communiquee_prefet_sans_delai = i['communiquee_prefet_sans_delai']
    return {
        'communication_procureur_conforme': not (decision_executoire_ou_definitive and (decision_peine_suspension or decision_atteinte_involontaire_conduite)) or communiquee_prefet_sans_delai,
    }


def r_r224_24(i):
    mesure_suspension = i['mesure_suspension']
    licence_circulation_avant_1958 = i['licence_circulation_avant_1958']
    return {
        'licence_remplacee_par_permis': mesure_suspension and licence_circulation_avant_1958,
    }


def r_r225_3(i):
    mesure_L225_1_3_a_6 = i['mesure_L225_1_3_a_6']
    communiquee_ministere_interieur_sans_delai = i['communiquee_ministere_interieur_sans_delai']
    return {
        'communication_ministere_public_conforme': not mesure_L225_1_3_a_6 or communiquee_ministere_interieur_sans_delai,
    }


def r_d227_1(i):
    # Validité temporelle séparée de l’usage. L’anniversaire clôt la période.
    residence_normale_france = i['residence_normale_france']
    permis_francais_monegasque_suisse = i['permis_francais_monegasque_suisse']
    permis_etat_eee = i['permis_etat_eee']
    etat_partie_convention_vienne = i['etat_partie_convention_vienne']
    date_delivrance = i['date_delivrance']
    date_controle = i['date_controle']
    en_dehors_du_territoire = i['en_dehors_du_territoire']
    permis_national_en_cours_validite = i['permis_national_en_cours_validite']
    if date_controle<date_delivrance:
        return None
    annee=date_delivrance.year+3
    jour=min(date_delivrance.day,calendar.monthrange(annee,date_delivrance.month)[1])
    valide=date_controle<date_delivrance.replace(year=annee,day=jour)
    return {
        'peut_demander': residence_normale_france and (permis_francais_monegasque_suisse or (permis_etat_eee and etat_partie_convention_vienne)),
        'valide_a_la_date': valide,
        'utilisable_a_l_etranger': valide and en_dehors_du_territoire and permis_national_en_cours_validite,
    }


def r_r235_7(i):
    prélèvement_sanguin_R235_6_I = i['prélèvement_sanguin_R235_6_I']
    prélèvement_sanguin_R235_6_II = i['prélèvement_sanguin_R235_6_II']
    nombre_tubes = i['nombre_tubes']
    tubes_étiquetés_scellés_OPJ = i['tubes_étiquetés_scellés_OPJ']
    if nombre_tubes<0:
        return None
    return {
        'conservation_I_conforme': prélèvement_sanguin_R235_6_I and nombre_tubes==1 and tubes_étiquetés_scellés_OPJ,
        'conservation_II_conforme': prélèvement_sanguin_R235_6_II and nombre_tubes==2 and tubes_étiquetés_scellés_OPJ,
    }


def r_r243_3(i):
    # L’habilitation locale de l’infirmier et le contexte de l’examen sont supposés acquis.
    prélèvement_sanguin_fait = i['prélèvement_sanguin_fait']
    auteur_médecin_ou_biologiste = i['auteur_médecin_ou_biologiste']
    auteur_infirmier = i['auteur_infirmier']
    auteur_étudiant_remplaçant = i['auteur_étudiant_remplaçant']
    opj_assiste = i['opj_assiste']
    examen_par_médecin = i['examen_par_médecin']
    résultats_joints = i['résultats_joints']
    expert_toxicologie_cour_appel_ou_LPTS = i['expert_toxicologie_cour_appel_ou_LPTS']
    return {
        'prélèvement_sanguin_NC_régulier': prélèvement_sanguin_fait and (auteur_médecin_ou_biologiste or auteur_infirmier) and not auteur_étudiant_remplaçant and opj_assiste,
        'examen_clinique_NC_régulier': examen_par_médecin,
        'envoi_expert_NC_régulier': résultats_joints and expert_toxicologie_cour_appel_ou_LPTS,
    }


def r_r312_11(i):
    # Limites ordinaires. L’interface ne décrit ni les dérogations ni les deux mesures propres aux semi-remorques.
    catégorie_traitée = i['catégorie_traitée']
    longueur_mètres = i['longueur_mètres']
    cyclomoteur_moto_tricycle_quadricycle_ordinaire = i['cyclomoteur_moto_tricycle_quadricycle_ordinaire']
    quadricycle_léger_L6eB = i['quadricycle_léger_L6eB']
    quadricycle_lourd_L7eC = i['quadricycle_lourd_L7eC']
    cyclomobile_léger = i['cyclomobile_léger']
    engin_déplacement_personnel_motorisé = i['engin_déplacement_personnel_motorisé']
    remorque_O = i['remorque_O']
    remorque_R_ou_S = i['remorque_R_ou_S']
    véhicule_articulé = i['véhicule_articulé']
    autobus_articulé_plusieurs_sections = i['autobus_articulé_plusieurs_sections']
    autobus_articulé = i['autobus_articulé']
    train_routier_urbain_double = i['train_routier_urbain_double']
    véhicule_travaux_publics = i['véhicule_travaux_publics']
    ensemble_travaux_publics = i['ensemble_travaux_publics']
    ensemble_autobus_et_remorque = i['ensemble_autobus_et_remorque']
    autre_ensemble = i['autre_ensemble']
    autobus_autocar_plus_deux_essieux = i['autobus_autocar_plus_deux_essieux']
    autobus_autocar_deux_essieux = i['autobus_autocar_deux_essieux']
    if longueur_mètres<0:
        return None
    limites=(((quadricycle_léger_L6eB,3),(quadricycle_lourd_L7eC,Fraction('3.7')),(cyclomobile_léger or engin_déplacement_personnel_motorisé,Fraction('1.65')),(cyclomoteur_moto_tricycle_quadricycle_ordinaire,4),(autobus_articulé_plusieurs_sections,Fraction('24.5')),(autobus_articulé or train_routier_urbain_double or ensemble_autobus_et_remorque,Fraction('18.75')),(véhicule_articulé,Fraction('16.5')),(ensemble_travaux_publics,22),(véhicule_travaux_publics,15),(autre_ensemble,18),(autobus_autocar_plus_deux_essieux,15),(autobus_autocar_deux_essieux,Fraction('13.50')),(remorque_O or remorque_R_ou_S,12)))
    limite=next((valeur for cas,valeur in limites if cas),12)
    return {
        'longueur_excessive': catégorie_traitée and longueur_mètres>limite,
        'amende_cinquième_classe': catégorie_traitée and longueur_mètres>limite*Fraction(6,5),
    }


def r_r314_5(i):
    bandage_métallique_traction_animale = i['bandage_métallique_traction_animale']
    saillie_surface_contact_sol = i['saillie_surface_contact_sol']
    return {
        'infraction_bandage_traction': bandage_métallique_traction_animale and saillie_surface_contact_sol,
        'contravention_troisième_classe': bandage_métallique_traction_animale and saillie_surface_contact_sol,
    }


def r_r315_3(i):
    cycle = i['cycle']
    freins_efficaces_présents = i['freins_efficaces_présents']
    if freins_efficaces_présents<0:
        return None
    infraction=cycle and freins_efficaces_présents<2
    return {
        'infraction_freinage_cycle': infraction,
        'contravention_première_classe': infraction,
    }


def r_r316_1(i):
    véhicule_moteur = i['véhicule_moteur']
    agricole = i['agricole']
    tp = i['tp']
    vitesse_maximale_km_h = i['vitesse_maximale_km_h']
    appréciation_champ_visibilité_suffisant = i['appréciation_champ_visibilité_suffisant']
    if vitesse_maximale_km_h<0:
        return None
    obligation=véhicule_moteur and not (tp or (agricole and vitesse_maximale_km_h<=40))
    infraction=obligation and not appréciation_champ_visibilité_suffisant
    return {
        'obligation_visibilité': obligation,
        'infraction_visibilité': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r317_4(i):
    vehicule_devant_appareil = i['vehicule_devant_appareil']
    infraction_conditions_travail = i['infraction_conditions_travail']
    documents_renseignes_non_presentes = i['documents_renseignes_non_presentes']
    appareil_absent_ou_deteriore_ou_modifie = i['appareil_absent_ou_deteriore_ou_modifie']
    controle_en_service_non_fait = i['controle_en_service_non_fait']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    cas=vehicule_devant_appareil and any((infraction_conditions_travail,documents_renseignes_non_presentes,appareil_absent_ou_deteriore_ou_modifie,controle_en_service_non_fait))
    return {
        'cas_immobilisation': cas,
        'immobilisation_possible': cas and appreciation_immobilisation_justifiee,
    }


def r_r317_19(i):
    vehicule_special_armees = i['vehicule_special_armees']
    appreciation_compatible_caracteristiques = i['appreciation_compatible_caracteristiques']
    return {
        'section_applicable_armees': not vehicule_special_armees or appreciation_compatible_caracteristiques,
    }


def r_r317_24(i):
    destine_transport_personnes = i['destine_transport_personnes']
    transport_en_commun = i['transport_en_commun']
    manquement_solidite_poids_chargement = i['manquement_solidite_poids_chargement']
    manquement_nombre_surete_voyageurs = i['manquement_nombre_surete_voyageurs']
    manquement_indication_places_prix = i['manquement_indication_places_prix']
    manquement_nom_proprietaire = i['manquement_nom_proprietaire']
    arrete_relatif_liste_non_respecte = i['arrete_relatif_liste_non_respecte']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    return {
        'infraction_transport_personnes': (destine_transport_personnes or transport_en_commun) and any((manquement_solidite_poids_chargement,manquement_nombre_surete_voyageurs,manquement_indication_places_prix,manquement_nom_proprietaire,arrete_relatif_liste_non_respecte)),
        'immobilisation_possible': transport_en_commun and appreciation_immobilisation_justifiee,
    }


def r_r321_4(i):
    vehicule_avec_reception = i['vehicule_avec_reception']
    action_vente_vehicule = i['action_vente_vehicule']
    vehicule_moteur_ou_remorque_circule = i['vehicule_moteur_ou_remorque_circule']
    dispositif_non_conforme = i['dispositif_non_conforme']
    agrement_impose = i['agrement_impose']
    action_vente_dispositif = i['action_vente_dispositif']
    usage_dispositif = i['usage_dispositif']
    recidive = i['recidive']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    vente=action_vente_vehicule and not vehicule_avec_reception
    circulation=vehicule_moteur_ou_remorque_circule and not vehicule_avec_reception
    usage=dispositif_non_conforme and agrement_impose and usage_dispositif
    return {
        'infraction_vente_sans_reception': vente,
        'infraction_circulation_sans_reception': circulation,
        'infraction_vente_dispositif': dispositif_non_conforme and agrement_impose and action_vente_dispositif,
        'infraction_usage_dispositif': usage,
        'recidive_reprimee': vente and recidive,
        'immobilisation_possible': (circulation or usage) and appreciation_immobilisation_justifiee,
    }


def r_r322_3(i):
    titre_provisoire_ou_coupon = i['titre_provisoire_ou_coupon']
    certificat_w_garage = i['certificat_w_garage']
    certificat_ww_dptc = i['certificat_ww_dptc']
    certificat_transit_ou_ue = i['certificat_transit_ou_ue']
    utilisation_titre_provisoire = i['utilisation_titre_provisoire']
    utilisation_conforme = i['utilisation_conforme']
    return {
        'circulation_sous_titre_provisoire': (titre_provisoire_ou_coupon or certificat_w_garage or certificat_ww_dptc or certificat_transit_ou_ue) and utilisation_conforme,
        'infraction_quatrieme_classe': utilisation_titre_provisoire and not utilisation_conforme,
    }


def r_r323_11(i):
    personne_activite_reparation_commerce = i['personne_activite_reparation_commerce']
    salarie_entreprise_liee = i['salarie_entreprise_liee']
    return {
        'independance_respectee': not (personne_activite_reparation_commerce or salarie_entreprise_liee),
    }


def r_r323_16(i):
    locaux_reparation_ou_communicants = i['locaux_reparation_ou_communicants']
    donnees_non_transmises_dans_delai = i['donnees_non_transmises_dans_delai']
    installations_non_conformes = i['installations_non_conformes']
    controleur_non_qualifie = i['controleur_non_qualifie']
    return {
        'infraction_cinquieme_classe': any((locaux_reparation_ou_communicants,donnees_non_transmises_dans_delai,installations_non_conformes,controleur_non_qualifie)),
    }


def r_r325_1_1(i):
    confiscation_prononcee = i['confiscation_prononcee']
    information_donnee_acquereur = i['information_donnee_acquereur']
    return {
        'information_acquereur_conforme': not confiscation_prononcee or information_donnee_acquereur,
    }


def r_r325_11(i):
    # Le double de la fiche est supposé disponible pour le trajet. Le II distingue cessation et justification.
    circonstance_persiste = i['circonstance_persiste']
    cessation_justifiee = i['cessation_justifiee']
    heures_ecoulees_depuis_immobilisation = i['heures_ecoulees_depuis_immobilisation']
    if heures_ecoulees_depuis_immobilisation<0:
        return None
    return {
        'immobilisation_levable': not circonstance_persiste,
        'transformation_en_fourriere_possible': not cessation_justifiee and heures_ecoulees_depuis_immobilisation>=48,
        'circulation_vers_residence_autorisee': not circonstance_persiste,
    }


def r_r325_31(i):
    vehicule_identifiable = i['vehicule_identifiable']
    notification_faite = i['notification_faite']
    mention_portee_pv_ou_rapport = i['mention_portee_pv_ou_rapport']
    return {
        'notification_conforme': notification_faite if vehicule_identifiable else not notification_faite and mention_portee_pv_ou_rapport,
        'mention_manquante': not vehicule_identifiable and not mention_portee_pv_ou_rapport,
    }


def r_r325_46(i):
    véhicule_militaire = i['véhicule_militaire']
    return {
        'mise_en_fourrière_applicable': not véhicule_militaire,
    }


def r_r325_51(i):
    propriétaire_identifié = i['propriétaire_identifié']
    opj_vérifié_non_signalé_volé = i['opj_vérifié_non_signalé_volé']
    return {
        'prescription_régulière': not propriétaire_identifié and opj_vérifié_non_signalé_volé,
    }


def r_r326_4(i):
    contestation_connue = i['contestation_connue']
    parties_intéressées_informées = i['parties_intéressées_informées']
    return {
        'information_régulière': not contestation_connue or parties_intéressées_informées,
    }


def r_r326_6(i):
    première_ou_changement_matériel = i['première_ou_changement_matériel']
    identité_nationalité_fournie = i['identité_nationalité_fournie']
    attestation_établissement_ue_fournie = i['attestation_établissement_ue_fournie']
    qualifications_fournies = i['qualifications_fournies']
    profession_non_réglementée_dans_pays = i['profession_non_réglementée_dans_pays']
    années_exercice_dix_dernières = i['années_exercice_dix_dernières']
    assurance_rc_fournie = i['assurance_rc_fournie']
    if années_exercice_dix_dernières<0:
        return None
    return {
        'documents_réguliers': not première_ou_changement_matériel or (identité_nationalité_fournie and attestation_établissement_ue_fournie and qualifications_fournies and (not profession_non_réglementée_dans_pays or années_exercice_dix_dernières>=1) and assurance_rc_fournie),
    }


def r_r329_6(i):
    organismes_ne_peuvent = i['organismes_ne_peuvent']
    appréciation_spécialisation_ou_urgence = i['appréciation_spécialisation_ou_urgence']
    recours_organisme_capable = i['recours_organisme_capable']
    expert_choisi = i['expert_choisi']
    permis=organismes_ne_peuvent and appréciation_spécialisation_ou_urgence
    return {
        'recours_permis': permis,
        'alternative_régulière': permis and (recours_organisme_capable or expert_choisi),
    }


def r_r329_18(i):
    non_conformité_constatée = i['non_conformité_constatée']
    indice_présomption_non_conformité = i['indice_présomption_non_conformité']
    opérateur_informé = i['opérateur_informé']
    appréciation_sans_délai = i['appréciation_sans_délai']
    valeur_échantillons_payée = i['valeur_échantillons_payée']
    renonciation_au_remboursement = i['renonciation_au_remboursement']
    cas=not (non_conformité_constatée or indice_présomption_non_conformité)
    return {
        'cas_sans_non_conformité': cas,
        'information_régulière': cas and opérateur_informé and appréciation_sans_délai,
        'remboursement_régulier': cas and (valeur_échantillons_payée or renonciation_au_remboursement),
    }


def r_r330_9(i):
    # Le texte rend la licence renouvelable indépendamment de l’entrée de même nom.
    annees_de_validite_demandees = i['annees_de_validite_demandees']
    if annees_de_validite_demandees<0:
        return None
    return {
        'validite_conforme': annees_de_validite_demandees<=5,
        'peut_etre_renouvelee': True,
    }


def r_r343_4(i):
    # Les délais portent sur des démarches engagées. Pour le IV, l’accord exprès est distinct de la qualité de l’OPJ.
    cas_1_suite_immobilisation = i['cas_1_suite_immobilisation']
    conducteur_absent_ou_refuse = i['conducteur_absent_ou_refuse']
    cas_2_entrave_stationnement = i['cas_2_entrave_stationnement']
    cas_3_danger_stationnement = i['cas_3_danger_stationnement']
    cas_4_stationnement_reglement_police = i['cas_4_stationnement_reglement_police']
    jours_stationnement_consecutifs = i['jours_stationnement_consecutifs']
    cas_6_esthetique_sites = i['cas_6_esthetique_sites']
    cas_7_visite_technique_ou_reparations = i['cas_7_visite_technique_ou_reparations']
    cas_8_transport_autorisation_circulation = i['cas_8_transport_autorisation_circulation']
    vehicule_vole_ou_identification_impossible_ou_fausses_plaques = i['vehicule_vole_ou_identification_impossible_ou_fausses_plaques']
    opj_police_nationale_ou_gendarmerie = i['opj_police_nationale_ou_gendarmerie']
    accord_prealable_expres = i['accord_prealable_expres']
    transfert_par_vehicule_enlevement = i['transfert_par_vehicule_enlevement']
    deux_roues_quittent_sol = i['deux_roues_quittent_sol']
    deplacement_vers_fourriere_commence = i['deplacement_vers_fourriere_commence']
    vehicule_enlevement_rendu_sur_les_lieux = i['vehicule_enlevement_rendu_sur_les_lieux']
    frais_demandes = i['frais_demandes']
    plafond_frais_conseil_ministres = i['plafond_frais_conseil_ministres']
    jours_depuis_mise_en_fourriere_reclamation = i['jours_depuis_mise_en_fourriere_reclamation']
    frais_operations_payes_ou_engagement_ecrit = i['frais_operations_payes_ou_engagement_ecrit']
    engagement_remise_usage_normal = i['engagement_remise_usage_normal']
    jours_ouvrables_avant_notification = i['jours_ouvrables_avant_notification']
    cas_l325_7_alinea_4_ou_5 = i['cas_l325_7_alinea_4_ou_5']
    jours_ouvrables_decision_procureur = i['jours_ouvrables_decision_procureur']
    notifie_avec_injonction_carte_grise = i['notifie_avec_injonction_carte_grise']
    carte_grise_restituee_immediatement = i['carte_grise_restituee_immediatement']
    contre_expertise_confirme_expertise_initiale = i['contre_expertise_confirme_expertise_initiale']
    categorie_1_restituable = i['categorie_1_restituable']
    categorie_2_travaux = i['categorie_2_travaux']
    categorie_3_hors_etat = i['categorie_3_hors_etat']
    demande_proprietaire = i['demande_proprietaire']
    facture_reparations_fournie = i['facture_reparations_fournie']
    recepisse_controle_technique = i['recepisse_controle_technique']
    vehicule_vole_retrouve = i['vehicule_vole_retrouve']
    proprietaire_et_assureur_inconnus = i['proprietaire_et_assureur_inconnus']
    demande_sortie_provisoire_reparation = i['demande_sortie_provisoire_reparation']
    autorisation_definitive_sortie = i['autorisation_definitive_sortie']
    frais_acquittes = i['frais_acquittes']
    mainlevee_prononcee = i['mainlevee_prononcee']
    if min(jours_stationnement_consecutifs,frais_demandes,plafond_frais_conseil_ministres,jours_depuis_mise_en_fourriere_reclamation,jours_ouvrables_avant_notification,jours_ouvrables_decision_procureur)<0:
        return None
    cas=cas_1_suite_immobilisation or (conducteur_absent_ou_refuse and (cas_2_entrave_stationnement or cas_3_danger_stationnement or cas_4_stationnement_reglement_police)) or jours_stationnement_consecutifs>7 or cas_6_esthetique_sites or cas_7_visite_technique_ou_reparations or cas_8_transport_autorisation_circulation
    accord=opj_police_nationale_ou_gendarmerie or accord_prealable_expres
    conforme=not vehicule_vole_ou_identification_impossible_ou_fausses_plaques or accord
    execution=(transfert_par_vehicule_enlevement and deux_roues_quittent_sol) or deplacement_vers_fourriere_commence
    cas_special=vehicule_vole_retrouve or proprietaire_et_assureur_inconnus
    return {
        'mise_en_fourriere_prescrite_opj': cas and conforme,
        'prescription_conforme_r325_14_ii': conforme,
        'commencement_execution': execution,
        'proprietaire_rembourse_frais_fourriere': execution,
        'proprietaire_rembourse_operations_prealables': not execution and vehicule_enlevement_rendu_sur_les_lieux,
        'frais_dans_plafond': frais_demandes<=plafond_frais_conseil_ministres,
        'restitution_sans_expertise': jours_depuis_mise_en_fourriere_reclamation<=3,
        'reprise_autorisee_avant_transfert': not deplacement_vers_fourriere_commence and frais_operations_payes_ou_engagement_ecrit and engagement_remise_usage_normal,
        'notification_delai_conforme': jours_ouvrables_avant_notification<=5,
        'delai_mise_en_demeure_jours': 10 if cas_l325_7_alinea_4_ou_5 else 45,
        'delai_procureur_conforme': jours_ouvrables_decision_procureur<=5,
        'contravention_carte_grise_4e_classe': notifie_avec_injonction_carte_grise and not carte_grise_restituee_immediatement,
        'frais_expertise_a_charge_proprietaire': contre_expertise_confirme_expertise_initiale,
        'frais_expertise_a_charge_fourriere': not contre_expertise_confirme_expertise_initiale,
        'mainlevee_categorie_1_sur_demande': not cas_special and categorie_1_restituable and demande_proprietaire,
        'mainlevee_categorie_2_3_conditionnelle': not cas_special and (categorie_2_travaux or categorie_3_hors_etat) and demande_proprietaire and (facture_reparations_fournie or recepisse_controle_technique),
        'mainlevee_vehicule_vole_ou_inconnu': cas_special and accord_prealable_expres,
        'opposition_sortie_provisoire_interdite': demande_sortie_provisoire_reparation,
        'remise_domaines_ou_destruction_interdite': not mainlevee_prononcee,
        'restitution_vehicule_autorisee': autorisation_definitive_sortie and frais_acquittes,
    }


def r_r433_8(i):
    # Les ensembles de deux remorques restent soumis à l’arrêté même si ses conditions ne sont pas remplies.
    conducteur = i['conducteur']
    nombre_remorques = i['nombre_remorques']
    train_double = i['train_double']
    vehicule_articule_et_remorque = i['vehicule_articule_et_remorque']
    arrete_deux_remorques_respecte = i['arrete_deux_remorques_respecte']
    autorisation_prefectorale = i['autorisation_prefectorale']
    prescriptions_respectees = i['prescriptions_respectees']
    if nombre_remorques<0:
        return None
    besoin=vehicule_articule_et_remorque or (not train_double and nombre_remorques>2)
    hors_arrete=not besoin and nombre_remorques==2 and not train_double and not arrete_deux_remorques_respecte
    infraction=conducteur and (hors_arrete or (besoin and not (autorisation_prefectorale and prescriptions_respectees)))
    return {
        'besoin_autorisation_prefectorale': besoin,
        'contravention_quatrieme_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r435_4(i):
    depanneuse_4_essieux = i['depanneuse_4_essieux']
    depasse_limites_livre3 = i['depasse_limites_livre3']
    charge_essieu_t = i['charge_essieu_t']
    ptac_t = i['ptac_t']
    ptr_t = i['ptr_t']
    non_respect_regles_arrete = i['non_respect_regles_arrete']
    if min(charge_essieu_t,ptac_t,ptr_t)<0:
        return None
    regime=depanneuse_4_essieux and depasse_limites_livre3 and charge_essieu_t<=14 and ptac_t<=48 and ptr_t<=60
    return {
        'regime_particulier_r435_4': regime,
        'contravention_quatrieme_classe': regime and non_respect_regles_arrete,
    }
