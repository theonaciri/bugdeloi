import calendar
import datetime
from fractions import Fraction


def r_l121_2(i):
    # Si les deux événements sont renseignés, on suppose que la cession
    # précède la location en cours lors de l'infraction.
    responsable = i['infraction_visee_l121_2'] and not (i['force_majeure'] or i['auteur_veritable_identifie'])
    titulaire = responsable and not (i['vehicule_loue_a_tiers'] or i['vehicule_cede'])
    return {
        'responsable_titulaire_physique': titulaire and not i['titulaire_personne_morale'],
        'responsable_representant_legal': titulaire and i['titulaire_personne_morale'],
        'responsable_locataire': responsable and i['vehicule_loue_a_tiers'],
        'responsable_acquereur': responsable and i['vehicule_cede'] and not i['vehicule_loue_a_tiers'],
    }


def r_l142_4_1(i):
    return {
        'competence_14e_mayotte': i['fonctionnaire_police_mayotte'] and i['conditions_879_1'],
    }


def r_l211_2(i):
    # La sortie livret indique l'obligation, même si le livret a déjà été renseigné.
    return {
        'offre_mode_conforme': not (i['inscription_eleve'] and i['etablissement_ou_association_agree']) or i['mode_conduite_accompagnee_propose'],
        'livret_a_renseigner': i['etablissement_ou_association_agree'] or i['candidat_apprentissage_l211_6'],
    }


def r_l213_5(i):
    # La cessation judiciaire vise la suspension d'urgence du précédent alinéa.
    if i['suspension_en_mois'] < 0:
        return None
    fin = not i['conditions_213_3_213_4_remplies'] or i['cessation_definitive']
    motifs = i['urgence_faits_213_3'] or i['refus_controle_213_4'] or i['programme_non_respecte'] or i['manquement_213_2']
    return {
        'agrement_prend_fin': fin,
        'suspension_possible': not fin and i['observations_presentees'] and motifs and 0 < i['suspension_en_mois'] <= 6 and not (i['urgence_faits_213_3'] and i['suspension_judiciaire_statue'] and not (i['refus_controle_213_4'] or i['programme_non_respecte'] or i['manquement_213_2'])),
        'suspension_cesse': i['suspension_judiciaire_statue'] and i['urgence_faits_213_3'] and 0 < i['suspension_en_mois'] <= 6,
    }


def r_l223_11(i):
    if i['points_a_date_obtention_etranger'] < 0:
        return None
    return {
        'points_nouveau_permis_applicable': i['residence_normale_france'],
        'points_nouveau_permis': i['points_a_date_obtention_etranger'] if i['residence_normale_france'] else Fraction(0),
    }


def r_l224_16(i):
    suite = i['conduit_malgre_mesure'] and i['suite_suspension_ou_retention']
    return {
        'infraction': i['conduit_malgre_mesure'],
        'emprisonnement_en_mois': 24 if i['conduit_malgre_mesure'] else 0,
        'amende': Fraction(4500 if i['conduit_malgre_mesure'] else 0),
        'confiscation_obligatoire': i['conduit_malgre_mesure'] and i['proprietaire_vehicule'] and not (i['decision_motivee_non_confiscation'] or i['mesure_administrative_L224_1_2_7']),
        'annulation_et_interdiction_3_ans': suite,
        'reduction_moitie_points': suite,
    }


def r_l234_16(i):
    return {
        'delit': i['contrevient_interdiction'],
        'emprisonnement_ans': 2 if i['contrevient_interdiction'] else 0,
        'amende': Fraction(4500 if i['contrevient_interdiction'] else 0),
        'interdiction_vehicules_plafond_ans': 5 if i['contrevient_interdiction'] else 0,
        'annulation_permis_plafond_ans': 3 if i['contrevient_interdiction'] else 0,
        'tig_encourue': i['contrevient_interdiction'],
        'confiscation_obligatoire': i['contrevient_interdiction'] and i['est_recidiviste'] and i['est_proprietaire_vehicule'] and not i['decision_motivee_ne_pas_confisquer'],
    }


def r_l236_2(i):
    delit = i['incitation_directe'] or i['organise_rassemblement_faits_ii'] or i['promotion_faits_ou_rassemblement']
    return {
        'delit': delit,
        'emprisonnement_ans': 2 if delit else 0,
        'amende': Fraction(30000 if delit else 0),
    }


def r_l243_1(i):
    if min(i['alcool_sang_g_l'],i['alcool_air_mg_l']) < 0:
        return None
    alcool = i['conduit_vehicule_nc'] and (i['alcool_sang_g_l'] >= Fraction(4,5) or i['alcool_air_mg_l'] >= Fraction(2,5))
    refus = i['refus_verification_alcool_nc']
    return {
        'delit_alcool_nc': alcool,
        'emprisonnement_ans': 3 if alcool else 0,
        'amende': Fraction(9000 if alcool else 0),
        'tig_jours_amende_encourus': alcool,
        'anti_demarrage_plafond_ans': 5 if alcool else 0,
        'immobilisation_prescrite': alcool and i['appréciation_immobilisation'],
        'delit_refus_nc': refus,
        'emprisonnement_refus_ans': 3 if refus else 0,
        'amende_refus': Fraction(9000 if refus else 0),
        'tig_jours_amende_refus': refus,
    }


def r_l329_12(i):
    return {
        'manquement_contradictoire': i['controle_realise'] and not i['procedure_contradictoire'],
    }


def r_l329_22(i):
    return {
        'manquement_transmission': i['resultat_controle'] and not i['transmis_immediatement'],
    }


def r_l329_31(i):
    return {
        'proces_verbal_possible': i['non_conformite_constatee'] and i['rapport_transmis'] and i['delai_observations_ecoule'] and i['non_conformite_avree'],
    }


def r_l329_44(i):
    return {
        'opposition_non_suspensive': i['procédure_de_consignation'] and i['opposition_formée'],
    }


def r_l330_4(i):
    return {
        'communication_admise': i['agent_chargé_exécution_titre'] or i['procédure_collective_mandataire'] or i['syndic_loi_1967'],
    }


def r_l411_7(i):
    delit = i['course_de_véhicules_à_moteur_organisée'] and not i['autorisation_obtenue']
    return {
        'délit_course_sans_autorisation': delit,
        'emprisonnement_course_mois': 6 if delit else 0,
        'amende_course_sans_autorisation': Fraction(18000 if delit else 0),
    }


def r_l413_4(i):
    dispositif = i['condamnation_pour_413_2'] and i['dispositif_ayant_servi_ou_destiné_à_l_infraction']
    suspension = i['personne_physique'] and i['condamnation_pour_413_2']
    return {
        'suspension_permis_encourue': suspension,
        'confiscation_véhicule_encourue': suspension and i['dispositif_placé_sur_véhicule'] and i['dispositif_ayant_servi_ou_destiné_à_l_infraction'],
        'confiscation_dispositif_de_plein_droit': dispositif,
    }


def r_a325_12(i):
    # La présence des symboles couvre les dommages à consigner. L'interface fusionne dessins et photographies.
    return {
        'fiche_conforme': all((i['autorite_identifiee'],i['date_constatation_renseignee'],i['motivation_renseignee'],i['auteur_fiche_renseigne'],i['agent_et_service_renseignes'],i['circonstances_redaction_renseignees'],i['lieu_enlevement_renseigne'],i['vehicule_identifie'],i['etat_vehicule_renseigne'],i['verrouillage_renseigne'],i['dessins_ou_photos_joints'],i['symboles_dommages_renseignes'],i['equipement_renseigne'],i['observations_renseignees'],i['signature_ou_authentification'],i['date_heure_etablissement_renseignees'])),
    }


def r_r142_5(i):
    return {
        'agent_habilite': i['agent_l142_4'] if i['en_mayotte'] else i['agent_voirie'],
    }


def r_r211_5_1(i):
    # L'interface ne représente pas la validation lors de l'épreuve pratique.
    if i['age'] < 0:
        return None
    return {
        'conduite_supervisee_accessible': i['age'] >= 18 and i['accompagnateur_b_5_ans'] and i['eleve_inscrit_formation_b_agreee'] and (i['theorique_generale_reussie'] or i['permis_obtenu_depuis_5_ans_au_plus']) and i['evaluation_enseignant_reussie'] and i['rendez_vous_prealable_tenu'],
    }


def r_r212_5(i):
    # Observations signifie que la possibilité de les présenter a été donnée.
    return {
        'retrait_prononce': i['condition_delivrance_plus_remplie'] and i['observations_presentees'],
    }


def r_r213_5(i):
    # Observations signifie que la possibilité de les présenter a été donnée.
    return {
        'retrait_agrement': (i['condition_agrement_plus_remplie'] or i['cessation_activite']) and i['observations_presentees'],
    }


def r_r221_3_1(i):
    return {
        'organisation_directe': i['carence_offre_theorique_generale'] or i['session_specialisee_theorique'] or i['autre_epreuve_permis'],
    }


def r_r221_3_13(i):
    # L'exception de l'habitation est rattachée aux autres lieux énumérés au 2°.
    return {
        'local_accessible_autorite': i['est_site_examen'] or (i['est_lieu_entrepose_materiel'] and not i['est_habitation_examinateur']),
    }


def r_r221_3_4(i):
    if min(i['duree_agrement_ans'],i['mois_sans_reponse']) < 0:
        return None
    recevable = i['demande_complete_identite_statut'] and i['capacite_justifiee']
    return {
        'agrement_tacite': recevable and not i['reponse_donnee'] and i['mois_sans_reponse'] >= 4,
        'demande_recevable': recevable,
        'duree_agrement_conforme': i['duree_agrement_ans'] == 5,
        'cessation_notifiee_a_temps': i['mois_avant_arret_notification'] >= 4,
        'renouvellement_depose_a_temps': i['mois_avant_expiration_renouvellement'] >= 4,
    }


def r_r221_9(i):
    # Le 1er juin relève du second régime. La catégorie D est supposée identifier le transport de personnes et les places servent de proxy faute de nombre de passagers.
    if min(i['ptac_vehicule_kg'],i['ptra_ensemble_kg'],i['examen_ptac_kg'],i['nb_places_passagers'],i['ptac_remorque_kg']) < 0:
        return None
    debut = datetime.date(1975,1,20)
    juin = datetime.date(1979,6,1)
    fin_1984 = datetime.date(1984,12,31)
    debut_1985 = datetime.date(1985,1,1)
    fin = datetime.date(1990,7,1)
    avant_2013 = i['date_obtention'] < datetime.date(2013,1,19)
    isole_lourd = i['vehicule_isole'] and i['ptac_vehicule_kg'] > 3500
    marchandises_limitees = i['vehicule_marchandises'] and (isole_lourd or (i['vehicule_tracteur_ensemble'] and i['ptra_ensemble_kg'] <= 12500))
    large = i['vehicule_marchandises'] or (i['vehicule_transport_commun_ligne_plus_50km'] and i['conditions_arrete_transport_commun'])
    ancienne_c = (i['titre_C'] and (i['date_obtention'] < debut or debut_1985 <= i['date_obtention'] <= fin)) or (i['titre_C1'] and debut <= i['date_obtention'] <= fin_1984)
    limitee_c = (i['titre_C'] and debut <= i['date_obtention'] <= fin_1984) or (i['titre_C_limitee'] and debut_1985 <= i['date_obtention'] <= fin)
    ancien_d_b = (i['date_obtention'] < juin and i['examen_ptac_kg'] <= 3500) or (juin <= i['date_obtention'] <= fin and i['examen_ptac_kg'] < 7000)
    ancien_d_v = (debut <= i['date_obtention'] < juin and i['examen_ptac_kg'] > 3500) or (juin <= i['date_obtention'] <= fin and i['examen_ptac_kg'] >= 7000)
    return {
        'conduite_C_ancienne_ok': ancienne_c and large,
        'conduite_C_limitee_marchandises': limitee_c and marchandises_limitees,
        'conduite_C_avant_2013_isoles': i['titre_C'] and not i['titre_C_limitee'] and avant_2013 and isole_lourd and not i['vehicule_categorie_D'],
        'conduite_D_ancienne_III': i['titre_D'] and i['date_obtention'] < debut and i['examen_ptac_kg'] > 3500 and large,
        'conduite_B_par_D_ancienne': i['titre_D'] and i['vehicule_B'] and ancien_d_b,
        'conduite_D_ancienne_V': i['titre_D'] and ancien_d_v and marchandises_limitees,
        'conduite_D_avant_2013_transport': i['titre_D'] and avant_2013 and i['vehicule_categorie_D'] and i['nb_places_passagers'] > 8 and (not i['attelage_remorque'] or i['ptac_remorque_kg'] <= 750),
    }


def r_r225_4(i):
    # Les conditions du renvoi au code de la sécurité intérieure sont supposées acquises.
    return {
        'acces_direct_autorise': i['besoin_d_en_connaitre'] and any((i['agent_services_centraux_interieur'],i['autorite_judiciaire'],i['magistrat_recours_retrait_points'],i['opj_execution_ou_flagrance'],i['prefet_ou_agents_permis'],i['gendarme_policier_controles'],i['agent_observatoire_statistique'],i['agent_controle_transport_terrestre'],i['agent_ants_habilite'])),
        'acces_securite_nationale_autorise': i['police_gendarmerie_securite_nationale'] or (i['renseignement_habilite'] and i['finalite_prevention_atteintes_nation_terrorisme']),
    }


def r_r311_2(i):
    if min(i['masse_batteries_tonnes'],i['poids_avec_batteries_tonnes']) < 0 or (i['véhicule_deux_ou_trois_roues_ou_quadricycle_électrique'] and i['masse_batteries_tonnes'] > i['poids_avec_batteries_tonnes']):
        return None
    return {
        'poids_retenu_tonnes': i['poids_avec_batteries_tonnes'] - i['masse_batteries_tonnes'] if i['véhicule_deux_ou_trois_roues_ou_quadricycle_électrique'] else i['poids_avec_batteries_tonnes'],
    }


def r_r312_3(i):
    # Le total fourni suppose un seul tracteur et une seule remorque pour la majoration. Le nombre de tranches est fourni par l'interface.
    if min(i['poids_remorques'],i['poids_tracteur'],i['poids_total_roulant_réel'],i['poids_à_vide_tracteur'],i['tranches_entamées']) < 0:
        return None
    base = Fraction(13,10)
    majoration = min(Fraction(1,5), max(Fraction(0), (i['poids_total_roulant_réel'] - 32) / 40)) if not (i['remorque_de_deux_roues_motorisées'] or i['non_applicable_cycles_traction_animale']) else Fraction(0)
    coefficient = Fraction(0) if i['non_applicable_cycles_traction_animale'] else Fraction(1,2) if i['remorque_de_deux_roues_motorisées'] else base + majoration
    reference = i['poids_à_vide_tracteur'] if i['remorque_de_deux_roues_motorisées'] else i['poids_tracteur']
    infraction = not i['non_applicable_cycles_traction_animale'] and i['poids_remorques'] > coefficient * reference
    return {
        'infraction_remorque': infraction,
        'majoration': majoration,
        'coefficient_applicable': coefficient,
        'amendes_quatrième_classe': max(1,i['tranches_entamées']) if infraction else 0,
    }


def r_r312_19(i):
    infraction = (i['dépasse_contour'] and not i['solidement_amarré']) or i['pièce_grande_longueur_mal_amarrée'] or (i['accessoire_mobile_ou_flottant'] and (i['accessoire_sort_contour'] or i['accessoire_traîne_sol']))
    return {
        'infraction_chargement': infraction,
        'sanction_troisième_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r313_11(i):
    return {
        'feux_stationnement_permis': i['véhicule_à_moteur'] and not i['deux_ou_trois_roues_ou_travaux_publics'],
        'non_conformité_couleur_stationnement': i['feux_stationnement_installés'] and not i['couleurs_conformes'],
    }


def r_r313_19(i):
    # Aucune entrée ne distingue un équipement facultatif absent d'un équipement facultatif non conforme.
    obligation = i['catégorie_obligation_i'] or (i['edpm_ou_cycle'] and not i['pneumatiques_rétroréfléchissants'])
    infraction = obligation and not i['catadioptre_latéral_conforme']
    return {
        'obligation_catadioptre_latéral': obligation,
        'infraction_catadioptre_latéral': infraction,
        'contravention_troisième_classe': infraction and i['véhicule_moteur'] and not i['edpm_ou_cycle'],
        'contravention_première_classe': infraction and i['edpm_ou_cycle'],
    }


def r_r313_3_2(i):
    return {
        'infraction_fonction_base': i['système_adaptatif_installé'] and i['système_neutralisé'] and not i['feux_fonction_base_remplie'],
    }


def r_r314_3(i):
    infraction = not i['cyclomoteur_ou_quadricycle_léger'] and ((i['élément_métallique_saillant'] and not i['dérogation_arrêté']) or (i['chaînes_utilisées'] and not i['route_enneigée']))
    return {
        'infraction_surfaces_roulement': infraction,
        'contravention_quatrième_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r316_4(i):
    # L'exemption est comprise comme portant sur l'équipement du pare-brise dans son ensemble.
    essuie = not i['categorie_exemptee'] and (not i['essuie_glace_present'] or i['appreciation_essuie_glace_insuffisant'])
    lave = not i['categorie_exemptee'] and not i['lave_glace_present']
    infraction = essuie or lave or i['arrete_non_respecte']
    return {
        'manquement_essuie_glace': essuie,
        'manquement_lave_glace': lave,
        'infraction_pare_brise': infraction,
        'immobilisation_possible': infraction and i['appreciation_immobilisation_justifiee'],
    }


def r_r317_14(i):
    if i['vitesse_max_construction_km_h'] < 0:
        return None
    return {
        'infraction_engin_special': i['conducteur_engin_special'] and i['vitesse_max_construction_km_h'] <= 25 and i['arrete_plaques_inscriptions_viole'],
    }


def r_r317_22(i):
    return {
        'section_applicable_armees': not i['vehicule_special_armees'] or i['appreciation_compatible_caracteristiques'],
    }


def r_r317_28(i):
    if i['vitesse_max_construction_km_h'] < 0:
        return None
    return {
        'infraction_amenagements_engin_special': i['conducteur_engin_special'] and i['vitesse_max_construction_km_h'] <= 25 and i['arrete_amenagements_engin_viole'],
    }


def r_r319_1(i):
    return {
        'conditions_completes': all((i['item_domaine_conception'],i['item_etat_position_conducteur'],i['item_demande_reprise_en_main'],not i['systeme_capable_controle_sans_reprise'] or i['item_controle_sans_reprise'],i['item_modalites_reprise'],i['item_presomption_etat_conducteur'],i['item_manoeuvre_risque_minimal'],i['item_manoeuvre_urgence'])),
        'manquement_desactivation': not i['manoeuvre_urgence_active'] and not i['reprise_en_main_possible_tout_moment'],
    }


def r_r322_1(i):
    soumis = not (i['edpm'] or i['remorque_agricole_moins_1_5t']) and (i['vehicule_moteur_hors_cyclomobile_leger'] or i['remorque_ptac_plus_500kg'] or i['semi_remorque'])
    incomplet = not (i['assurance_justifiee'] and (not i['personne_physique'] or i['permis_justifie']) and i['domicile_justifie'] and (i['vehicule_6_3_r311_1'] or i['reception_justifiee']) and (not i['personne_morale_ou_entreprise'] or i['identite_siege_justifiee']) and (not i['vehicule_location'] or i['identite_location_justifiee']) and (not i['contrat_credit_bail_ou_location_2ans'] or i['domicile_locataire_justifie']))
    return {
        'obligation_certificat': soumis and i['premiere_mise_en_circulation'],
        'justification_manquante': soumis and i['demande_justification_ministre'] and incomplet,
        'infraction_circulation_sans_certificat': soumis and i['mise_en_circulation_effectuee'] and not i['certificat_immatriculation_obtenu'],
    }


def r_r323_21(i):
    return {
        'sanction_administrative_applicable': not i['pouvoirs_de_surveillance_respectes'],
    }


def r_r325_4(i):
    situation = i['présomption_ivresse'] or i['non_titulaire_catégorie_permis'] or i['infraction_travail_ou_documents']
    conducteur = i['conducteur_proposé'] and i['appréciation_conducteur_qualifié']
    return {
        'situation_immobilisation': situation,
        'poursuite_de_route_permise': situation and conducteur,
        'mesure_de_stationnement_permise': situation and not conducteur,
    }


def r_r325_20(i):
    return {
        'autorite_prefet': i['lieu_public_ou_autorite_publique'] and i['etat_proprietaire'],
        'autorite_president_conseil_departemental': i['lieu_public_ou_autorite_publique'] and i['departement_proprietaire'],
        'autorite_president_conseil_executif_corse': i['lieu_public_ou_autorite_publique'] and i['collectivite_corse_proprietaire'],
        'autorite_president_epci': i['lieu_public_ou_autorite_publique'] and i['epci_proprietaire'],
        'autorite_maire': i['lieu_public_ou_autorite_publique'] and i['commune_proprietaire'],
    }


def r_r325_33(i):
    return {
        'infraction_non_restitution': i['notification_4_faite'] and not (i['certificat_restitué'] and i['appréciation_restitution_immédiate']),
    }


def r_r325_43(i):
    # La remise et la destruction peuvent correspondre à deux étapes successives. Les obligations d'information sont distinctes de celle portant sur le certificat.
    destruction = i['véhicule_abandonné'] and (i['quatrième_alinéa_l325_7'] or (i['remis_pour_aliénation'] and i['sans_preneur']))
    remise = i['véhicule_abandonné'] and not i['quatrième_alinéa_l325_7']
    decision = remise or destruction
    return {
        'remise_aliénation_décidée': remise,
        'destruction_décidée': destruction,
        'obligation_certificat_respectée': not decision or (i['motif_impossibilité_précisé'] if i['envoi_impossible'] else i['certificat_envoyé_barré']),
    }


def r_r326_9(i):
    mention = not (i['demande_autorité_ue_ou_eee'] and i['décision_r326_12_en_cours']) or i['mention_décision_r326_12_faite']
    return {
        'mention_régulière': mention,
        'communication_régulière': not i['demande_autorité_ue_ou_eee'] or (i['information_légalité_établissement'] and mention and (not i['sanctions_prononcées'] or i['sanctions_disciplinaires_communiquées'])),
    }


def r_r329_2(i):
    return {
        'agent_habilité': i['commissionnés_par_ministre'] and i['serment_prêté'] and i['carte_délivrée'],
    }


def r_r329_10(i):
    # L'exception de conservation remplace la remise. Un prélèvement effectif comprend au moins un échantillon.
    if i['nombre_échantillons'] < 0:
        return None
    return {
        'nombre_régulier': i['nombre_échantillons'] >= 3 or (i['appréciation_obstacle_valeur_nature_volume'] and i['nombre_échantillons'] > 0),
        'échantillon_remis_régulier': i['moyens_conservation_absents'] or i['échantillon_laissé_au_propriétaire'],
        'conservation_désignée_régulière': not i['moyens_conservation_absents'] or i['lieu_désigné_mentionné_au_pv'],
    }


def r_r330_3(i):
    # La première sortie couvre les conditions communes. L'interface ne qualifie pas le demandeur.
    reguliere = i['demande_formulée'] and i['besoin_d_en_connaître'] and i['appréciation_attributions_couvrent_finalité']
    return {
        'communication_régulière': reguliere,
        'assurance_demande_régulière': reguliere and i['assurance_demandeur_ou_indemnisation'] and i['numéros_police_et_sinistre_fournis'],
        'péage_demande_régulière': reguliere and i['péage_date_heure_plaque_identifiant'],
        'taxe_demande_régulière': reguliere and i['taxe_date_heure_plaque_identifiant'],
    }


def r_r412_6_2(i):
    # La confiscation est de plein droit en cas de condamnation, absente de la signature.
    infraction = i['appareil_écran_en_fonctionnement_dans_champ_vision'] and not i['appareil_aide_conduite_ou_navigation']
    return {
        'infraction': infraction,
        'classe_de_contravention': 5 if infraction else None,
        'réduction_de_points': 3 if infraction else None,
        'confiscation_de_plein_droit': infraction,
    }


def r_r412_20(i):
    return {
        'manoeuvre_franchissement_permise': i['ligne_discontinue_accolée_à_continue'] and i['ligne_discontinue_la_plus_proche_au_début'] and i['manoeuvre_terminée_avant_fin_discontinue'],
    }


def r_r412_26(i):
    infraction = i['signalisation_impose_direction'] and i['direction_non_respectée']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_31(i):
    infraction = i['feu_jaune_fixe'] and not (i['arrêt_effectué'] or i['appréciation_arrêt_impossible_sécurité_suffisante'])
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_43(i):
    return {
        'classe_de_contravention': 1 if i['piéton'] and i['contrevient_section_piétons'] else None,
    }


def r_r412_43_2(i):
    infraction = i['edp_pousse_ou_tracte_charge_ou_véhicule'] or i['edp_se_fait_remorquer_par_véhicule']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_1(i):
    if i['vitesse_code_km_h'] < 0 or (i['vitesse_autorité_fixée'] and i['vitesse_autorité_km_h'] < 0):
        return None
    return {
        'vitesse_maximale_applicable_km_h': min(i['vitesse_autorité_km_h'],i['vitesse_code_km_h']) if i['vitesse_autorité_fixée'] else i['vitesse_code_km_h'],
    }


def r_r413_16(i):
    infraction = i['véhicule_non_à_moteur'] and i['contrevient_règles_vitesse_maximale']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_8_1(i):
    # Le champ hérité du renvoi exclut le transport en commun, selon l'interface. La limite donnée est celle de l'article, sans combinaison avec d'autres limitations.
    if i['poids_total_tonnes'] < 0:
        return None
    applicable = i['transport_de_personnes'] and not i['transport_en_commun'] and Fraction(7,2) < i['poids_total_tonnes'] <= 12
    vitesse = 110 if i['est_autoroute'] else 100 if i['prioritaire_signalee'] and i['deux_chaussees_tpc'] else 80
    return {
        'vitesse_transport_personnes_km_h': Fraction(vitesse if applicable else 0),
        'regle_applicable': applicable,
    }


def r_r414_3_1(i):
    soumis = i['epreuve_usage_exclusif_chaussee'] and i['conducteur_sur_chaussee']
    non_arret = soumis and not i['laisse_passage_ou_arrete']
    reprise = soumis and i['reprend_marche'] and not i['signalement_ou_fin_manifestation']
    return {
        'infraction_non_arret_epreuve': non_arret,
        'infraction_reprise_anticipee': reprise,
        'classe_contravention': 4 if non_arret or reprise else 0,
    }


def r_r415_1(i):
    infraction = i['approche_intersection_routes'] and (not i['verifie_chaussee_libre'] or not i['appréciation_allure_moderee'] or (i['appréciation_annonce_necessaire'] and not i['annonce_approche']))
    return {
        'infraction_approche_intersection': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r415_4(i):
    # Pour les usagers exemptés, le bord droit est présumé quand le serrage à gauche est absent. Le dépassement de l'axe est apprécié séparément de l'usage de la voie médiane.
    serrage = i['quitte_route_gauche'] and not (i['serre_gauche'] or i['usager_edpm_cyclomobile_cycle'])
    axe = i['quitte_route_gauche'] and i['chaussee_double_sens'] and (i['depasse_axe_median'] or (i['nombre_impair_voies'] and not i['autorite_police_autre_voie'] and not i['emprunte_voie_mediane']))
    priorite = i['quitte_route_gauche'] and (i['vehicule_sens_inverse_present'] or i['usager_piste_traversante_present']) and not i['cede_passage']
    return {
        'infraction_serrage_gauche': serrage,
        'infraction_axe_median': axe,
        'infraction_priorite_gauche': priorite,
        'classe_contravention_position': 2 if serrage or axe else 0,
        'classe_contravention_priorite': 4 if priorite else 0,
        'suspension_max_ans_si_infraction': 3 if priorite else 0,
        'points_retires_si_infraction': 4 if priorite else 0,
    }


def r_r417_3(i):
    # L'arrêté d'entrée est réputé imposer le dispositif.
    infraction = i['limitation_duree_arrete'] and i['stationne'] and not (i['disque_present'] and i['disque_conforme_modele_type'] and i['disque_place_avant_visible'])
    return {
        'infraction_disque_stationnement': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r418_8(i):
    # Le jour anniversaire reste dans le délai. Le 29 février est ramené au dernier jour de février.
    if i['jour_constat'] < i['jour_ouverture']:
        return None
    an = i['jour_ouverture'].year + 2
    echeance = i['jour_ouverture'].replace(year=an, day=min(i['jour_ouverture'].day, calendar.monthrange(an,i['jour_ouverture'].month)[1])) if an <= 9999 else None
    echu = echeance is not None and i['jour_constat'] > echeance
    return {
        'delai_echu': echu,
        'suppression_manquee': i['ne_conforme'] and echu,
    }


def r_r421_2(i):
    # Le 9° vise les ensembles décrits, même lorsque l'autorisation est requise par le renvoi.
    if i['tricycle_moteur'] and min(i['puissance_kw'],i['poids_vide_kg']) < 0:
        return None
    tricycle = i['tricycle_moteur'] and i['puissance_kw'] <= 15 and i['poids_vide_kg'] <= 550
    interdit = any((i['animal'],i['pieton'],i['vehicule_sans_moteur'],i['moteur_non_immatricule'],i['cyclomoteur'],tricycle,i['quadricycle_moteur'],i['tracteur_agricole'],i['materiel_travaux_publics'] and not i['autorisation_tp'],i['ensemble_remorques']))
    return {
        'acces_interdit': interdit,
        'contravention_premiere_classe': i['circule_sur_autoroute'] and i['pieton'],
        'contravention_deuxieme_classe': i['circule_sur_autoroute'] and i['conducteur'] and interdit,
    }


def r_r431_8(i):
    return {
        'contravention_deuxieme_classe': i['conducteur'] and i['cycle_ou_cyclomoteur'] and i['remorque_par_vehicule'],
    }


def r_r432_5(i):
    return {
        'exemption_r432_5': i['autoroute_ou_route_express'] and i['vehicule_exploitation_routes'] and i['avertisseurs_speciaux'] and i['mission_necessite'] and not i['mise_en_danger'] and i['regle_visee_r432_5'],
    }


def r_r433_12(i):
    # La catégorie train double est traitée comme spécifique.
    if min(i['essieux'],i['poids_total_roulant_t']) < 0:
        return None
    limite = (57 if i['essieux'] >= 7 else 0) if i['train_double'] else (57 if i['essieux'] >= 6 else 48 if i['essieux'] == 5 else 0) if i['articule_ou_train_routier'] else 0
    definie = limite > 0
    return {
        'limite_definie': definie,
        'depassement_poids_total': definie and i['poids_total_roulant_t'] > limite,
        'immobilisation_possible': definie and i['poids_total_roulant_t'] > limite * Fraction(105,100),
    }


def r_r435_5(i):
    # L'infraction modélisée vise le non-respect de l'arrêté dans son champ.
    if min(i['essieux'],i['charge_essieu_t'],i['ptac_t'],i['largeur_m']) < 0:
        return None
    regime = i['vehicule_sdis_prioritaire'] and i['mission_en_cours'] and i['essieux'] in (2,3,4) and i['depasse_limites_livre3'] and i['charge_essieu_t'] <= 14 and i['ptac_t'] <= 14 * i['essieux'] and i['largeur_m'] <= 3
    return {
        'regime_particulier_r435_5': regime,
        'contravention_quatrieme_classe': regime and i['non_respect_regles_arrete'],
    }
