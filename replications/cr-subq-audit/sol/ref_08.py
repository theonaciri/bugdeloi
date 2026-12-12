import calendar
import datetime
from fractions import Fraction


def r_l122_1(i):
    return {
        'indemnisation_personne_victime_non_conductrice': not i['victime_conducteur_motorise'] and not i['victime_recherche_dommage'] and (not i['faute_inexcusable_seule_cause'] or i['moins_16_ou_plus_70_ans'] or i['incapacite_80_pourcent']),
        'indemnisation_conducteur_limitee': i['victime_conducteur_motorise'] and i['faute_conducteur_limitante'],
        'force_majeure_opposable_victime': False,
    }


def r_l213_1(i):
    return {
        'activite_hors_etablissement': (i['enseigne_a_titre_onereux'] or i['anime_un_stage']) and not i['dans_etablissement_agree'],
        'intervenant_non_titulaire': i['enseigne_a_titre_onereux'] and not i['intervenant_titulaire_autorisation'],
        'formation_hors_etablissement': i['formation_candidats_titre_onereuse'] and not i['dans_etablissement_agree'],
    }


def r_l221_4(i):
    return {
        'organisation_conforme': not (i['epreuve_theorique_permis'] or i['epreuve_pratique_groupe_lourd']) or i['organise_par_autorite_ou_agree'],
    }


def r_l223_7(i):
    return {
        'collecte_interdite': i['collecte_effectuee'] and not i['autorite_habilitee'],
        'divulgation_interdite': i['divulgation_effectuee'] and not i['destinataire_autorise'],
    }


def r_l224_14(i):
    # Annulation comprise comme relevant du code ou des délits désignés.
    
    return {
        'demande_permis_possible': not (i['annulation_prononcee'] or i['suspension_duree_decret']) or i['appréciation_aptitude_reconnue'],
    }


def r_l224_8(i):
    if i['longueur_mesure_mois'] < 0:
        return None
    
    return {
        'duree_mesure_reguliere': i['longueur_mesure_mois'] <= (12 if i['cas_un_an'] else 6),
    }


def r_l233_1_1(i):
    aggrave = i['faits_233_1_commis'] and i['risque_pour_agents_l233_1']
    infraction = aggrave or (i['faits_233_1_commis'] and i['circonstances_risque_mort_ou_mutilation'])
    # Libre disposition sous réserve des droits du propriétaire.
    
    return {
        'infraction': infraction,
        'emprisonnement_en_mois': 84 if aggrave else 60 if infraction else 0,
        'amende': Fraction(100000 if aggrave else 75000 if infraction else 0),
        'confiscation_obligatoire': infraction and i['proprietaire_ou_libre_disposition'] and not i['decision_motivee_non_confiscation'],
        'annulation_de_plein_droit': infraction,
        'reduction_moitie_points': infraction,
    }


def r_l237_1(i):
    delit = i['conduit_ou_accompagne'] and (i['ivresse_manifeste'] or i['usage_stupefiants_manifeste'] or i['substances_psychoactives_manifeste'])
    aggrave = i['conduit_ou_accompagne'] and i['ivresse_manifeste'] and (i['usage_stupefiants_manifeste'] or i['substances_psychoactives_manifeste'])
    
    return {
        'delit': delit,
        'emprisonnement_ans': 5 if aggrave else 3 if delit else 0,
        'amende': Fraction(15000 if aggrave else 9000 if delit else 0),
        'immobilisation_prescrite': delit and i['appréciation_immobilisation'],
        'reduction_points_moitie': delit,
    }


def r_l317_10(i):
    # Pour le loueur, la location est supposée réalisée.
    interdit = i['titulaire_permis_probatoire'] and i['contrat_location_courte_duree'] and i['puissance_superieure_seuil']
    
    return {
        'interdiction_location_titulaire': interdit,
        'contravention_loueur': interdit,
        'classe_contravention': 5 if interdit else 0,
    }


def r_l317_6(i):
    # Les peines de L. 317-5 ne figurent pas dans le lot.
    if i['tentative_delit_l317_5']:
        return None
    
    return {
        'emprisonnement_ans': 0,
        'amende': Fraction(0),
    }


def r_l318_3(i):
    delit = i['transformation_supprime_depollution'] or i['transformation_degrade_performance'] or i['transformation_masque_dysfonctionnement'] or i['propagande_transformation']
    # Amende de base du I, hors coefficient du code pénal cité au III.
    
    return {
        'delit': delit,
        'amende': Fraction(7500 if delit else 0),
        'interdiction_activite_plafond_mois': 12 if delit and i['personne_physique'] else 0,
        'peines_personne_morale': delit and i['personne_morale_responsable'],
        'amende_forfaitaire_base': Fraction(200 if delit else 0),
        'amende_forfaitaire_minoree': Fraction(150 if delit else 0),
        'amende_forfaitaire_majoree': Fraction(450 if delit else 0),
    }


def r_l325_14(i):
    return {
        'agrement_gardien_possible': i['collectivite_article_73'] and i['pas_de_service_local'] and (i['aucun_gardien_agree'] or i['gardiens_agrees_insuffisants']) and i['proposition_representant_etat'] and i['duree_definie'] and i['activite_destruction_retraitement'],
    }


def r_l325_8(i):
    destruction = i['abandonne'] and (i['invendable_selon_domaine'] or i['vente_infructueuse'])
    
    return {
        'destruction_sans_delai': destruction,
        'vente_par_domaine_possible': i['abandonne'] and not destruction and not i['vendu_par_domaine'] and not i['remis_pour_destruction'],
        'propriete_transferee': i['abandonne'] and (i['vendu_par_domaine'] or i['remis_pour_destruction']),
        'recuperation_avant_vente_possible': i['remis_au_domaine'] and not i['vendu_par_domaine'] and not i['remis_pour_destruction'],
    }


def r_l327_4(i):
    retrait = i['dommage_grave'] and (i['immobilise_l325'] or i['mis_en_fourriere_l325_12'])
    
    return {
        'retrait_certificat_conservatoire': retrait,
        'opposition_et_interdiction': retrait and not i['certificat_remis'],
        'remise_en_circulation_permise': retrait and i['rapport_expert_roulant'],
    }


def r_l329_19(i):
    return {
        'prelevement_autorise': i['agent_habilite'] and i['controle_surveillance_marche'],
    }


def r_l329_32(i):
    if min(i['jours_francs_avant_demande'], i['jours_depuis_mise_en_demeure']) < 0:
        return None
    recevable = i['demande_expertise'] and i['jours_francs_avant_demande'] <= 5
    expertise = recevable and i['echantillon_presente'] and i['jours_depuis_mise_en_demeure'] <= 8
    impossible = recevable and not expertise and i['jours_depuis_mise_en_demeure'] >= 8
    maintenue = not recevable or impossible or (expertise and (i['resultat_expertise_confirme'] or i['contre_expertise_confirme']))
    
    return {
        'demande_expertise_recevable': recevable,
        'expertise_impossible': impossible,
        'non_conformite_maintenue': maintenue,
        'frais_expertise_rembourses': expertise and not maintenue,
        'expert_nomme_par_autorite': recevable and not i['expert_operateur_designe'],
    }


def r_r110_3(i):
    return {
        'code_applicable': not i['véhicule_de_transport_public_guidé_par_rails'],
        'obligation_de_respecter_signal_ou_agent': i['signal_à_prescription_absolue_ou_indication_d_agent'],
    }


def r_d130_11_1(i):
    if min(i['mois_depuis_reception'], i['mois_suspendus']) < 0 or i['mois_suspendus'] > i['mois_depuis_reception']:
        return None
    # Sans date distincte d’invitation, le délai est évalué au mois fourni.
    
    return {
        'dossier_recevable_pour_examen': i['rapport_presente'] and i['etude_accidentalite'],
        'avis_reputé_defavorable': not i['avis_exprime'] and i['mois_depuis_reception'] - i['mois_suspendus'] >= 3,
        'completion_demandee_a_temps': i['completion_demandee'] and i['mois_depuis_reception'] <= 2,
    }


def r_r130_12(i):
    return {
        'doit_etre_detruite': i['jour_de_verification'] >= i['fin_interdiction'],
    }


def r_r213_2_1(i):
    if min(i['duree_stage_mois'], i['delai_mise_en_oeuvre_mois']) < 0:
        return None
    tiers = i['etat_reglemente_profession'] and i['titre_pays_tiers_reconnu_equivalence'] and i['experience_3_ans_etat_equivalence']
    titre = i['attestation_competences_ou_titre'] or i['titre_formation_reconnu_UE'] or (not i['etat_reglemente_profession'] and i['titre_formation_reglementee_secondaire'])
    qualifie = tiers or (titre and (i['etat_reglemente_profession'] or i['experience_pro_1_an_sur_10_ans'] or i['titre_formation_reglementee_secondaire']))
    compensation = qualifie and i['difference_substantielle'] and not i['experience_couvre_difference']
    # Six mois pour une mesure imposée par le préfet.
    
    return {
        'reconnaissance_qualification': qualifie,
        'reconnaissance_pays_tiers': tiers,
        'mesure_compensation_requise': compensation,
        'stage_dans_limite': not compensation or i['duree_stage_mois'] <= 12,
        'delai_mise_en_oeuvre_respecte': not compensation or i['delai_mise_en_oeuvre_mois'] <= 6,
    }


def r_r223_1(i):
    if min(i['points_a_obtention'], i['points_actuels'], i['majoration_acquise'], i['mois_depuis_obtention']) < 0 or (i['mois_obtention_b_connu'] and i['mois_obtention_b'] < 0):
        return None
    reduit = i['formation_complementaire'] and (i['apprentissage_anticipe'] or i['premier_permis'])
    duree = 18 if i['apprentissage_anticipe'] and reduit else 24 if i['apprentissage_anticipe'] or reduit else 36
    if i['apprentissage_anticipe'] and i['mois_obtention_b_connu'] and i['mois_obtention_b'] > duree:
        duree = min(36, i['mois_obtention_b'])
    termine = i['mois_depuis_obtention'] >= duree
    majoration = (3 if i['apprentissage_anticipe'] else 2) if 0 < i['mois_depuis_obtention'] <= duree and i['mois_depuis_obtention'] % 12 == 0 and not i['infraction_retrait_probatoire'] else 0
    plafond = 12 if termine else min(12, 6 + i['majoration_acquise'])
    
    return {
        'duree_probatoire_mois': duree,
        'majoration_fin_annee_points': majoration,
        'points_admis_pendant_probation': i['points_actuels'] <= plafond,
        'fin_probation_12_points': termine and not i['infraction_retrait_probatoire'],
        'points_initiaux_conformes': i['points_a_obtention'] == 6,
        'maximum_12_points_respecte': i['points_actuels'] <= 12,
    }


def r_r225_5_2(i):
    return {
        'comptabilite_conforme': not i['acces_service_entreprise'] or i['comptabilite_couts_tenue'],
    }


def r_r234_2(i):
    return {
        'dépistage_valide': i['dépistage_air_expiré'] and ((i['éthylotest_électronique'] and i['conforme_décret_2008_883']) or (i['éthylotest_chimique'] and i['conforme_décret_2015_775'])),
    }


def r_r235_11(i):
    recevable = i['demande_dans_cinq_jours'] and (not i['prélèvement_salivaire'] or i['réserve_R235_6'])
    
    return {
        'demande_expertise_recevable': recevable,
        'recherche_médicaments_recevable': recevable,
    }


def r_r245_1(i):
    if min(i['alcool_dans_le_sang'], i['alcool_dans_l_air_expiré']) < 0:
        return None
    seuil_abaisse = i['transport_en_commun'] or i['antidémarrage_imposé'] or i['permis_probatoire_ou_apprentissage']
    seuil_sang = Fraction(20 if seuil_abaisse else 50, 100)
    seuil_air = Fraction(10 if seuil_abaisse else 25, 100)
    contournement = (i['interdiction_sans_éthylotest_prononcée'] or i['composition_pénale_4bis_validée'] or i['interdiction_contrôle_judiciaire']) and i['conduit_véhicule_équipé'] and (i['démarrage_par_tiers'] or i['dispositif_neutralisé_ou_détérioré'] or i['usage_empêchant_mesure'])
    # La facilitation suppose la contravention principale visée au II.
    
    return {
        'contravention_quatrième_classe': i['inférieur_seuils_L234_1'] and (i['alcool_dans_le_sang'] >= seuil_sang or i['alcool_dans_l_air_expiré'] >= seuil_air),
        'contravention_cinquième_classe': contournement or i['facilite_sciemment'],
        'facilitation_punie': i['facilite_sciemment'],
    }


def r_r313_25(i):
    symetrie = i['deux_feux_même_fonction'] and (not i['placés_symétriquement'] or not i['même_couleur_intensité'])
    
    return {
        'infraction_feux_symétrie': symetrie,
        'contravention_troisième_classe': symetrie or i['feu_intensité_variable_non_exempté'],
    }


def r_r313_4(i):
    # Codes locaux faute de légende : 1 moteur ordinaire, 2 moto,
    # 3 tricycle/quadricycle/cyclomoteur 3 roues, 4 side-car,
    # 5 cyclomoteur 2 roues, 6 remorque, 7 travaux publics remorqué, 8 cycle/EDPM.
    if i['catégorie'] not in range(1, 9) or min(i['largeur_m'], i['feux_position_avant']) < 0:
        return None
    minimum = {
        1: 2, 2: 1, 3: 2 if i['largeur_m'] > Fraction(13, 10) else 1,
        4: 1, 5: 0, 6: 2 if i['largeur_m'] > Fraction(8, 5) else 0, 7: 0, 8: int(i['nuit_ou_visibilité_insuffisante']),
    }[i['catégorie']]
    infraction = i['feux_position_avant'] < minimum
    
    return {
        'seuil_requis_feux_position_avant': minimum,
        'infraction_feux_position_avant': infraction,
        'contravention_troisième_classe': infraction and i['catégorie'] != 8,
        'contravention_première_classe': infraction and i['catégorie'] == 8,
        'immobilisation_possible': infraction and i['nuit_ou_visibilité_insuffisante'],
    }


def r_r317_3(i):
    if i['mois_depuis_dernier_controle'] < 0:
        return None
    
    return {
        'manquement_chronotachygraphe': i['vehicule_devant_appareil'] and (not i['chronotachygraphe_bon_etat'] or not i['plaquette_installation_presente'] or i['mois_depuis_dernier_controle'] > 24),
    }


def r_r317_15(i):
    return {
        'obligation_antivol': not i['agricole_ou_tp'],
        'infraction_antivol': (not i['agricole_ou_tp'] and not i['dispositif_antivol_present']) or i['arrete_antivol_viole'],
    }


def r_r317_26(i):
    return {
        'infraction_antiprojection': (i['categorie_n_o'] and not i['antiprojection_homologue_present']) or i['arrete_non_respecte'],
    }


def r_r318_5(i):
    if i['vitesse_max_construction_km_h'] < 0:
        return None
    infraction = i['conducteur_engin_special'] and i['vitesse_max_construction_km_h'] <= 25 and i['arrete_emissions_engin_viole']
    
    return {
        'infraction_emissions_engin_special': infraction,
        'immobilisation_possible': infraction and i['appreciation_immobilisation_justifiee'],
    }


def r_r321_10(i):
    return {
        'retrait_procedure_conforme': not i['retrait_envisage'] or (i['explications_demandees'] and i['decision_motivee'] and i['notifiee_voies_recours']),
    }


def r_r322_2(i):
    return {
        'signe_ou_mention_speciale_requis': i['transport_exceptionnel_depassement'],
        'autorisation_prefet_requise': i['transport_exceptionnel_depassement'] and not (i['seul_poids_total_depasse'] and i['mention_complementaire_portee']),
        'numero_diplomatique_complementaire': i['vehicule_statut_diplomatique'],
    }


def r_r323_13(i):
    return {
        'locaux_conformes': not (i['activite_reparation_dans_locaux'] or i['local_communicant_avec_reparation']),
        'obligation_mise_a_disposition_remplie': not i['demande_ministere_transports'] or i['convention_a_titre_onereux'],
    }


def r_r323_22(i):
    def decalage(jour, mois):
        annee, index = divmod(jour.year * 12 + jour.month - 1 + mois, 12)
        mois = index + 1
        return datetime.date(annee, mois, min(jour.day, calendar.monthrange(annee, mois)[1]))
    
    soumis = not i['soumis_reglementation_specifique']
    emissions = soumis and i['vehicule_n1'] and not i['camionnette_de_collection']
    echeance = decalage(i['jour_premiere_mise_en_circulation'], 48)
    controle_initial = decalage(echeance, -6) <= i['jour_controle'] <= echeance
    controle_periodique = i['jour_dernier_controle'] <= i['jour_prochain_controle'] <= decalage(i['jour_dernier_controle'], 60 if i['vehicule_de_collection'] else 24)
    
    return {
        'controle_initial_dans_fenetre': soumis and controle_initial,
        'controle_periodique_dans_delai': soumis and controle_periodique,
        'controle_exige_avant_mutation': soumis and i['mutation_au_dela_quatre_ans'] and not i['controle_dans_six_mois_avant_demande'],
        'controle_emissions_requis': emissions,
        'controle_emissions_dans_fenetre': emissions and decalage(i['jour_dernier_controle'], 10) <= i['jour_controle_emissions'] <= decalage(i['jour_dernier_controle'], 12),
        'soumis_au_present_article': soumis,
    }


def r_r325_15(i):
    return {
        'prescription_possible_site': i['infraction_esthetique_site_classe'] and i['maire_ou_prefet_police_paris'],
        'execution_habilitee': i['infraction_esthetique_site_classe'] and (i['execution_par_opj_ou_apja_competent'] or i['garde_champetre']),
    }


def r_r325_29(i):
    gardien = i['commencement_execution'] or (not i['commencement_execution'] and i['vehicule_enlevement_sur_place'])
    
    return {
        'remboursement_du': gardien or i['vehicule_recupere_avant_alienation'],
        'paiement_au_gardien': gardien,
        'indemnisation_par_autorite': not i['clause_contractuelle_contraire'] and (i['proprietaire_inconnu_ou_insolvable'] or i['procedure_annulee']),
    }


def r_r326_7(i):
    autorise = i['appréciation_doute_sérieux_et_concret'] and i['qualification_reconnue']
    
    return {
        'contrôle_permis': autorise,
        'contrôle_imposé_régulier': not i['contrôle_français_imposé'] or autorise,
    }


def r_d328_1(i):
    return {
        'message_promotionnel_obligatoire': i['publicite_vente_location_longue_duree'] and ((i['vehicule_tourisme'] and not i['usage_special_fauteuil_roulant']) or i['vehicule_categorie_L']),
    }


def r_r329_5(i):
    return {
        'désignation_régulière': i['désignation_commande_publique'] and i['preuve_aptitude_normes'] and i['garanties_confidentialité_impartialité'] and i['appréciation_indépendance'],
    }


def r_r330_2(i):
    return {
        'accès_direct_autorisé': (i['demandeur_figure_liste_I'] or i['demandeur_figure_liste_II']) and i['besoin_d_en_connaître'] and i['appréciation_attributions_couvrent_finalité'],
    }


def r_r411_22(i):
    return {
        'autorisation_requise': i['autobus_articule_plus_une_section'],
        'contravention_4e_classe': i['autobus_articule_plus_une_section'] and i['vehicule_circule'] and (not i['autorisation_prefectorale'] or not i['prescriptions_arrete_respectees']),
    }


def r_r411_26(i):
    return {
        'contravention_2e_classe': i['indication_signalisation_non_respectee'] and not i['disposition_differente_du_code'],
    }


def r_r411_32(i):
    infraction = i['est_organisateur'] and i['contrevient_dispositions_courses'] and not i['defaut_autorisation_courses_moteur']
    
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_11_1(i):
    approche = (i['véhicule_signalé_sur_accotement'] and i['conducteur_sur_bord_droit']) or i['véhicule_signalé_même_voie'] or i['véhicule_signalé_voie_adjacente']
    # Sur la même voie, le défaut d’éloignement inclut le défaut de dépassement.
    infraction = i['véhicule_feux_spéciaux_ou_détresse'] and approche and (i['non_changement_de_voie_ni_éloignement'] or i['non_réduction_vitesse_à_l_approche'])
    
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_19(i):
    franchissement = i['ligne_continue_axiale_ou_séparative'] and i['franchissement']
    chevauchement = i['ligne_continue_axiale_ou_séparative'] and i['chevauchement'] and not (i['dépassement_edpm_cyclomobile_ou_cycle'] and i['dépassement_conforme_R414_4'])
    infraction = franchissement or chevauchement
    
    return {
        'chevauchement_sanctionné': chevauchement,
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'suspension_hors_activité_professionnelle': infraction and i['suspension_limitée_hors_activité_professionnelle'],
        'réduction_de_points': 3 if franchissement else 1 if chevauchement else None,
    }


def r_r412_39(i):
    return {
        'manquement_traversée_perpendiculaire': not i['aire_piétonne_zone_rencontre'] and i['hors_intersection'] and not i['traverse_perpendiculairement'],
        'manquement_place_ou_intersection': not i['aire_piétonne_zone_rencontre'] and i['piéton_sur_chaussée_place_ou_intersection'] and not i['passage_direct_prévu'],
    }


def r_r412_51(i):
    infraction = i['objet_placé_sur_voie_ou_abords_troublant'] and i['injonction_d_enlèvement_donnée'] and not i['injonction_obtempérée']
    
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r413_5(i):
    applicable = i['eleve_conducteur'] or (i['titulaire_permis'] and i['delai_probatoire'])
    manquement = applicable and i['en_circulation'] and not i['signe_distinctif_appose']
    vitesse = (110 if i['limite_normale_autoroute_130'] else 100) if i['est_autoroute'] else (100 if i['deux_chaussees_separees'] else 80)
    
    return {
        'vitesse_maximale_jeune_km_h': Fraction(vitesse if applicable else 0),
        'regle_applicable': applicable,
        'manquement_signe': manquement,
        'classe_contravention_signe': 2 if manquement else 0,
    }


def r_r414_10(i):
    infraction = i['depassement_gauche_recent'] and (not i['revenu_a_droite'] or i['appréciation_ralentissement_provoque'])
    
    return {
        'infraction_rabattement': infraction,
        'classe_contravention': 4 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
    }


def r_r414_9(i):
    if min(i['largeur_metres'], i['longueur_metres']) < 0:
        return None
    defaut = i['appréciation_depassement_difficile'] and not i['ralentit_ou_s_arrete']
    gabarit = defaut and not i['transport_en_commun_agglo'] and (i['largeur_metres'] > 2 or i['longueur_metres'] > 7)
    passage = defaut and i['vehicule_interet_general_avertisseurs']
    
    return {
        'infraction_gabarit_depassement': gabarit,
        'infraction_passage_interet_general': passage,
        'classe_contravention': 4 if gabarit or passage else 0,
    }


def r_r416_2(i):
    infraction = i['de_nuit'] and ((i['signal_sonore_utilise'] and not i['appréciation_necessite_absolue']) or (i['avertissement_donne'] and not i['avertissement_par_clignotement_feux'] and not (i['signal_sonore_utilise'] and i['appréciation_necessite_absolue'])))
    
    return {
        'infraction_avertissement_nuit': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r416_16(i):
    return {
        'dispense_signalisation_agglomeration': i['en_agglomeration'] and i['arret_ou_stationnement'] and i['appréciation_eclairage_permet_voir'],
    }


def r_r416_9(i):
    # L’entrée sur les feux d’encombrement vaut vrai si aucune obligation ne s’applique.
    infraction = i['vehicule_moteur_ou_ensemble'] and not (i['feux_rouges_arriere_allumes'] and i['feu_plaque_arriere_allume'] and i['feux_encombrement_allumes'] and (not i['remorque_presente'] or i['feux_position_remorques_allumes']))
    
    return {
        'infraction_feux_circulation': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r417_8(i):
    infraction = i['quitte_lieu_stationnement'] and not i['appréciation_precautions_utiles_prises']
    
    return {
        'infraction_depart_sans_precaution': infraction,
        'classe_contravention': 1 if infraction else 0,
    }


def r_r418_5(i):
    derogation = i['derogation_police_accordee'] and ((i['en_agglomeration'] and i['enseigne_publicitaire']) or (i['aire_stationnement_ou_service'] and not i['visible_de_la_route']))
    # Le véhicule est supposé circuler ou stationner régulièrement.
    
    return {
        'interdiction_emprise_voie': i['publicite_sur_emprise_voie'] and not i['publicite_peinte_ou_fixee_sur_vehicule'] and not derogation,
    }


def r_r421_10(i):
    return {
        'infraction_depannage_sans_agrement': i['activite_depannage'] and i['sur_autoroute_concedee_ou_dependance'] and not i['agrement_prefectoral'],
    }


def r_r422_1(i):
    if i['vitesse_max_vehicule_km_h'] < 0:
        return None
    lent = i['vitesse_max_vehicule_km_h'] <= 60
    
    return {
        'vehicule_lent': lent,
        'depassement_gauche_autorise': lent and i['voie_exclusive_reservee'] and i['depasse_un_vehicule'] and not i['reglementation_police_contraire'],
    }


def r_r431_10(i):
    permis = (i['conducteur_cycle'] or i['conducteur_cyclomoteur']) and i['hors_agglomeration'] and i['route_pavee_ou_refection'] and i['sans_remorque_ni_side_car']
    manquement = permis and i['circule_sur_trottoir'] and ((i['rencontre_pieton'] and not i['allure_du_pas']) or (i['au_droit_habitations'] and not i['reduit_vitesse']))
    
    return {
        'trottoir_autorise': permis,
        'manquement_allure_vitesse': manquement,
        'contravention_deuxieme_classe': i['conducteur_cycle'] and manquement,
        'contravention_quatrieme_classe': i['conducteur_cyclomoteur'] and manquement,
    }


def r_r433_2_2(i):
    manquement = i['conducteur'] and i['requisition_agents'] and not (i['signalement_prealable_fait'] and i['justification_signalement'])
    
    return {
        'manquement_signalement_prealable': manquement,
        'contravention_quatrieme_classe': manquement,
        'immobilisation_possible': manquement,
    }


def r_r433_16(i):
    if i['vitesse_palier_km_h'] < 0:
        return None
    autoroute = i['bois_ronds'] and i['autoroute'] and i['vitesse_palier_km_h'] < 50
    calendrier = i['bois_ronds'] and i['dans_plage_interdiction_weekend'] and not i['derogation_prefet']
    meteo = i['bois_ronds'] and (i['neige_verglas'] or i['visibilite_insuffisante'])
    infraction = i['conducteur'] and (autoroute or calendrier or meteo)
    
    return {
        'interdiction_autoroute': autoroute,
        'interdiction_calendrier': calendrier,
        'interdiction_meteo': meteo,
        'contravention_quatrieme_classe': infraction,
        'immobilisation_possible': infraction,
    }
