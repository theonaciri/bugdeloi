import calendar
from fractions import Fraction


def r_l121_3(i):
    #  En cas de location après cession, la cession prime dans cette projection.
    dette = i['infraction_listee_decret'] and not (i['vol_ou_force_majeure'] or i['non_auteur_veritable_etabli'])
    return {
        'redevable_amende_titulaire_physique': dette and not (i['titulaire_personne_morale'] or i['vehicule_loue_a_tiers'] or i['vehicule_cede']),
        'redevable_representant_legal': dette and i['titulaire_personne_morale'] and not (i['vehicule_loue_a_tiers'] or i['vehicule_cede']),
        'redevable_locataire': dette and i['vehicule_loue_a_tiers'] and not i['vehicule_cede'],
        'redevable_acquereur': dette and i['vehicule_cede'],
        'consequences_penales_exclues': dette,
    }


def r_l211_4(i):
    if i['age_ans'] < 0: return None
    return {
        'conduite_supervisee_permise': i['age_ans'] >= 18 and i['accompagnateur_conforme'] and i['vehicule_leger'] and (i['formation_initiale_validee'] or i['competences_minimales_validees']),
    }


def r_l212_4(i):
    infraction = ((i['enseigne_a_titre_onereux'] or i['anime_un_stage']) and (not i['titulaire_autorisation'] or i['suspension_provisoire_en_cours'])) or i['exercice_temporaire_hors_cadre']
    return {
        'infraction': infraction,
        'emprisonnement_en_mois': 12 if infraction else 0,
        'amende': Fraction(15000 if infraction else 0),
        'peines_complementaires_eligibles': infraction and i['personne_physique'],
    }


def r_l221_2(i):
    #  La contravention spéciale d'âge écarte ici le délit général.
    agricole = i['vehicule_agricole_forestier_attache'] and i['activite_agricole_en_cours']
    permis = i['permis_categorie_correspondant'] or (i['permis_vehicule_leger'] and i['vehicule_agricole_40_kmh'])
    age = i['conduit_vehicule'] and agricole and not i['age_seize_ans']
    delit = i['conduit_vehicule'] and not (permis or (agricole and i['age_seize_ans'] and not i['exception_decret']) or age)
    return {
        'infraction': delit,
        'contravention_age': age,
        'emprisonnement_en_mois': 12 if delit else 0,
        'amende': Fraction(15000 if delit else 0),
        'amende_forfaitaire': Fraction(800 if delit else 0),
        'amende_forfaitaire_minoree': Fraction(640 if delit else 0),
        'amende_forfaitaire_majoree': Fraction(1600 if delit else 0),
        'peines_complementaires_eligibles': delit,
    }


def r_l225_5(i):
    autorise = any((i['destinataire_titulaire_conducteur_avocat'],i['destinataire_autorite_outre_mer'],i['destinataire_autorite_etrangere'],i['destinataire_opj_apj_enquete'],i['destinataire_gendarme_policier_controle'],i['destinataire_apja_garde_champetre'],i['destinataire_police_gendarmerie_douane_cooperation'],i['destinataire_instruction_amendes'],i['destinataire_autorite_administrative_emploi'],i['destinataire_assureur'],i['destinataire_organisme_carte_conducteur'],i['destinataire_organisme_carte_qualification'],i['destinataire_controle_transports'],i['destinataire_entreprise_transport_public'],i['destinataire_caisse_depots']))
    return {
        'communication_autorisee': autorise,
        'interdiction_communiquee': autorise and i['conducteur_l223_10_concerne'] and i['interdiction_enregistree_8_i_l225_1'],
    }


def r_l244_1(i):
    if any(x is not None and x < 0 for x in (i['alcool_sang_g_l'],i['alcool_air_mg_l'])): return None
    alcool = i['conduit_vehicule_pf'] and ((i['alcool_sang_g_l'] is not None and i['alcool_sang_g_l'] >= Fraction(4,5)) or (i['alcool_air_mg_l'] is not None and i['alcool_air_mg_l'] >= Fraction(2,5)))
    refus = i['refus_verification_alcool_pf']
    return {
        'delit_alcool_pf': alcool,
        'emprisonnement_ans': 3 if alcool else 0,
        'amende': Fraction(9000 if alcool else 0),
        'tig_jours_amende_encourus': alcool,
        'anti_demarrage_plafond_ans': 5 if alcool else 0,
        'immobilisation_prescrite': alcool and i['appréciation_immobilisation'],
        'delit_refus_pf': refus,
        'emprisonnement_refus_ans': 3 if refus else 0,
        'amende_refus': Fraction(9000 if refus else 0),
        'tig_jours_amende_refus': refus,
    }


def r_l327_5(i):
    #  Le rapport lève l'interdiction de circuler, la remise du titre concerne l'opposition.
    return {
        'interdiction_circulation': i['expert_constate_insecurite'] and not i['rapport_expert_roulant'],
        'remise_en_circulation_permise': i['expert_constate_insecurite'] and i['rapport_expert_roulant'],
    }


def r_l329_11(i):
    return {
        'obstacle_interdit': i['agent_habilite'] and i['obstacle_aux_fonctions'],
    }


def r_l329_16(i):
    return {
        'information_exigible': i['agent_habilite'] and i['appréciation_pertinence'] and any((i['identification_site_internet'],i['chaine_approvisionnement'],i['reseau_distribution'],i['quantites_marche'],i['autres_modeles_similaires'])),
    }


def r_l329_36(i):
    return {
        'manquement_etat_chiffre': i['retrait_ou_rappel'] and not i['etat_chiffre_tenu'],
        'manquement_declaration': i['operateur_effectue_rappel_ou_retrait'] and not i['declaration_dematerialisee'],
    }


def r_l330_1_1(i):
    return {
        'habilitation_irrégulière': i['habilitation_délivrée'] and not i['enquête_administrative_réalisée'],
    }


def r_l344_1_1(i):
    return {
        'renvoi_nouvelle_caledonie_l325_1_2': i['en_nouvelle_caledonie'],
    }


def r_l411_6(i):
    return {
        'placement_irrégulier': i['placement_de_signaux_de_circulation'] and not i['autorité_chargée_des_services_de_la_voirie'],
    }


def r_l412_2(i):
    #  Le délai inclut la date anniversaire, ramenée au dernier jour du mois si nécessaire.
    delit = False
    if i['infraction_de_distance_dans_tunnel_commise'] and i['condamnation_définitive_pour_même_infraction'] and i['date_de_l_infraction'] is not None and i['date_de_condamnation_définitive'] is not None:
        if i['date_de_l_infraction'] < i['date_de_condamnation_définitive']: return None
        if i['date_de_l_infraction'].year - i['date_de_condamnation_définitive'].year <= 1:
            annee = i['date_de_condamnation_définitive'].year + 1
            jour = min(i['date_de_condamnation_définitive'].day, calendar.monthrange(annee, i['date_de_condamnation_définitive'].month)[1])
            delit = i['date_de_l_infraction'] <= i['date_de_condamnation_définitive'].replace(year=annee, day=jour)
    return {
        'délit_tunnel_constitué': delit,
        'emprisonnement_tunnel_mois': 6 if delit else 0,
        'amende_tunnel': Fraction(3750 if delit else 0),
    }


def r_a121_1_1(i):
    if i['jours_depuis_avis'] < 0: return None
    return {
        'informations_conformes': i['jours_depuis_avis'] <= 45 and any((i['identite_conducteur_fournie'],i['elements_vol_usurpation_force_majeure'],i['immatricule_a_son_nom_fourni'])),
    }


def r_r121_4(i):
    return {
        'contravention_5e_classe_encourue': i['donneur_d_ordres_de_transport'] and i['fausse_déclaration_de_poids'] and i['dépassement_de_limites_de_poids_provoqué'],
    }


def r_r130_1(i):
    return {
        'constatation_par_agent_onf_admise': i['agent_onf_assermenté'] and i['chemin_forestier_ouvert_à_la_circulation_publique'] and i['contravention_visée_r130_1'],
    }


def r_r130_7(i):
    return {
        'peut_constater': i['agent_douane'] and (i['infraction_douane_code_route'] or i['infraction_assurance_douane']),
    }


def r_r143_1(i):
    return {
        'font_foi_local': i['en_nouvelle_caledonie_polynesie_wallis'] and i['constatation_par_appareil_homologue'] and i['infraction_equivalente_locale'],
    }


def r_r212_2(i):
    #  À 60 et 76 ans, la nouvelle périodicité s'applique.
    if i['age'] < 0: return None
    permis_et_aptitude = i['permis_delai_probatoire_expire'] and i['aptitude_physique_valide']
    titulaire = i['titre_ou_diplome_R212_3'] and permis_et_aptitude
    temporaire = permis_et_aptitude and i['certificats_titre_professionnel'] and i['contrat_travail_etablissement_agree'] and i['inscrit_session_examen']
    periodicite = 6 if i['categorie_AM_A1_A2_A_B1_B_BE'] else (5 if i['age'] < 60 else (2 if i['categorie_C1_C_C1E_CE'] and i['age'] < 76 else 1))
    return {
        'autorisation_enseigner_delivrable': titulaire,
        'autorisation_temporaire_delivrable': temporaire,
        'validite_enseignement_pratique': (titulaire or temporaire) and not i['inaptitude_pratique_decidee'],
        'autorisation_animer_stages_delivrable': (i['diplome_complementaire_liste'] or i['titre_psychologue']) and i['age'] >= 25 and i['permis_delai_probatoire_expire'] and i['attestation_formation_initiale_animation'],
        'periodicite_aptitude_maximale_ans': periodicite,
    }


def r_r221_3_14(i):
    return {
        'respecte_regles_donnees': not (i['collecte_donnees_excedentaires'] or (i['conserve_numero_ou_resultat'] and i['appreciation_delai_controle_depasse']) or i['diffuse_a_des_tiers']),
    }


def r_r221_3_9(i):
    if i['a_dirige_organisateur_retire'] and i['annees_depuis_retrait_precedent'] < 0: return None
    return {
        'direction_admise': not (i['condamnation_infraction_r212_4'] or (i['a_dirige_organisateur_retire'] and i['annees_depuis_retrait_precedent'] < 5) or i['activite_enseignement_conduite']),
        'organisateur_sans_lien': not i['appreciation_lien_economique'],
        'local_site_conforme': not (i['local_abrite_activite_enseignement'] or i['communique_avec_local_enseignement']),
    }


def r_r221_16(i):
    return {
        'exemption_permis': i['competition_lieu_non_ouvert'] and i['lieu_homologue'] and i['organisation_federation_deleguee'] and i['tous_participants_licence_R221_17'],
    }


def r_r222_7(i):
    return {
        'delivrance_sans_examen_possible': i['brevet_valide_autorite_militaire'] and i['demande_categorie_ou_levee'],
    }


def r_r223_7(i):
    return {
        'animation_conforme': i['co_animation_effective'] and i['enseignant_autorisation_valide'] and i['psychologue_autorisation_valide'],
    }


def r_r224_16(i):
    return {
        'transmission_procureur_conforme': not i['arrete_suspension_prefet'] or i['copie_procureur_transmise_sans_delai'],
    }


def r_r224_5(i):
    return {
        'remise_sans_delai_obligatoire': not i['etat_alcoolique_etabli'],
    }


def r_r225_1(i):
    return {
        'doit_etre_enregistre_ministere': any((i['mesure_individuelle_hierarchique'],i['retrait_par_autorite_etrangere_accords'],i['echange_titres_ue_eee'],i['retrait_points'],i['interdiction_territoire_L223_10'],i['decision_enquete_administrative'],i['mise_a_jour_grace_amnistie_deces'])),
    }


def r_r234_1(i):
    if any(x is not None and x < 0 for x in (i['alcool_dans_le_sang'],i['alcool_dans_l_air_expiré'])): return None
    special = i['transport_en_commun'] or i['antidémarrage_imposé'] or i['permis_probatoire_ou_apprentissage']
    sang = Fraction(1,5) if special else Fraction(1,2)
    air = Fraction(1,10) if special else Fraction(1,4)
    infraction = i['inférieur_seuils_L234_1'] and ((i['alcool_dans_le_sang'] is not None and i['alcool_dans_le_sang'] >= sang) or (i['alcool_dans_l_air_expiré'] is not None and i['alcool_dans_l_air_expiré'] >= air))
    return {
        'contravention_quatrième_classe': infraction,
        'réduction_points': 6 if infraction else 0,
    }


def r_d311_4(i):
    #  Le dispositif technique qualifie ici les agents du contrôle des transports.
    return {
        'peut_acceder_donnees_numeriques': i['officier_pj_competent_territorialement'] or (i['agent_transports_terrestres'] and i['dispositif_lecture_disponible']),
        'peut_relever_donnees_physiques': i['agent_habilite_controle'],
    }


def r_r312_8(i):
    if min(i['vitesse_construction_km_h'],i['poids_réel_engin'],i['poids_autorisé_arrêté'],i['tranches_1_tonne_entamées']) < 0: return None
    special = i['vitesse_construction_km_h'] <= 25
    infraction = special and i['poids_réel_engin'] > i['poids_autorisé_arrêté']
    return {
        'engin_spécial': special,
        'infraction_poids_engin': infraction,
        'amendes_quatrième_classe': max(1,i['tranches_1_tonne_entamées']) if infraction else 0,
        'immobilisation_possible': infraction and i['dépassement_poids_plus_5_pourcent'],
    }


def r_r312_16(i):
    if i['hauteur_mètres'] < 0: return None
    return {
        'contravention_quatrième_classe': i['véhicule_deux_trois_roues_quadricycle_ou_cyclomoteur'] and Fraction(5,2) < i['hauteur_mètres'] <= 3,
        'contravention_cinquième_classe': i['véhicule_deux_trois_roues_quadricycle_ou_cyclomoteur'] and i['hauteur_mètres'] > 3,
    }


def r_r312_21(i):
    #  Les deux catégories d'ensemble désignent ici le transport spécialisé en charge.
    if min(i['dépassement_arrière'],i['longueur_ensemble']) < 0: return None
    arriere = i['dépassement_arrière'] > 3
    longueur = (i['train_routier'] and i['longueur_ensemble'] > Fraction(2035,100)) or (i['véhicule_articulé'] and i['longueur_ensemble'] > Fraction(33,2))
    cinquieme = (arriere and i['arrière_plus_de_20_pourcent']) or (longueur and i['longueur_plus_de_20_pourcent'])
    return {
        'infraction': arriere or longueur,
        'amende_cinquième_classe': cinquieme,
        'amende_quatrième_classe': (arriere or longueur) and not cinquieme,
    }


def r_r313_15(i):
    return {
        'faculté_feux_marche_arrière': i['véhicule_moteur_ou_remorque'] and not i['motocyclette_ou_cyclomoteur_deux_roues'],
    }


def r_r313_2(i):
    #  L'interface ne distingue pas les cyclomoteurs à trois roues.
    if min(i['largeur_m'],i['nombre_feux_route']) < 0: return None
    obligation = i['véhicule_moteur'] and not (i['cyclomoteur_ou_quadricycle_léger'] or i['agricole_tp_automoteur'])
    if i['cyclomoteur_ou_quadricycle_léger']:
        nombres = (0,2) if i['largeur_m'] > Fraction(13,10) else (0,1,2)
    elif i['agricole_tp_automoteur']:
        nombres = (0,2,4)
    elif i['tricycle_quadricycle_lourd'] and i['largeur_m'] > Fraction(13,10):
        nombres = (2,)
    elif i['motocyclette'] or i['tricycle_quadricycle_lourd']:
        nombres = (1,2)
    else:
        nombres = (2,4)
    infraction = (i['véhicule_moteur'] or i['cyclomoteur_ou_quadricycle_léger'] or i['agricole_tp_automoteur']) and i['nombre_feux_route'] not in nombres
    return {
        'obligation_feux_route': obligation,
        'seuil_requis_feux_route': min(nombres) if obligation else 0,
        'infraction_feux_route': infraction,
        'contravention_troisième_classe': infraction,
        'immobilisation_possible': infraction and i['nuit_ou_visibilité_insuffisante'],
    }


def r_r313_33(i):
    cycle = i['edpm_ou_cycle'] and (not i['timbre_ou_grelot_audible_50_m'] or i['autre_signal_sonore_utilisé'])
    moteur = i['véhicule_moteur'] and not i['edpm_ou_cycle'] and not (i['avertisseur_route_présent'] and i['avertisseur_homologué'])
    return {
        'infraction_avertisseur': cycle or moteur,
        'contravention_troisième_classe': moteur,
        'contravention_première_classe': cycle,
    }


def r_r315_6(i):
    if min(i['vitesse_construction_km_h'],i['poids_total_autorisé_t']) < 0: return None
    infraction = i['vitesse_construction_km_h'] <= 25 and not i['conforme_arrêté_freinage_engin']
    return {
        'infraction_frein_engin': infraction,
        'contravention_quatrième_classe': infraction and i['poids_total_autorisé_t'] > Fraction(7,2),
        'contravention_troisième_classe': infraction and i['poids_total_autorisé_t'] <= Fraction(7,2),
    }


def r_r316_9(i):
    return {
        'chapitre_applicable': not i['vehicule_special_armees'] or i['appreciation_compatible_caracteristiques'],
    }


def r_r317_7(i):
    #  La sortie porte sur le cas des armées.
    return {
        'section_applicable_armees': i['vehicule_special_armees'] and i['appreciation_compatible_caracteristiques'],
    }


def r_r317_14_1(i):
    return {
        'plaques_r317_8_9_applicables': not i['edpm'],
    }


def r_r317_9(i):
    constructeur = (i['vehicule_vise_plaque'] and not i['remorque_agricole_bandages_ou_leger']) or i['materiel_tp'] or i['cyclo_moto_quadri_moteur']
    manque = constructeur and not i['plaque_constructeur_presente']
    tp = i['materiel_tp'] and not i['plaque_tp_adresse_presente']
    cyclo = i['cyclo_moto_quadri_moteur'] and not i['cyclo_moto_plaque_complete']
    dimensions = (i['vehicule_marchandises_plus_12t'] or i['remorque_plus_10t']) and not i['agricole_ou_tp'] and i['date_premiere_mise_en_circulation'] is not None and (i['date_premiere_mise_en_circulation'].year,i['date_premiere_mise_en_circulation'].month,i['date_premiere_mise_en_circulation'].day) > (1990,10,1)
    manque_dimensions = dimensions and not i['plaque_dimensions_presente']
    return {
        'obligation_plaque_constructeur': constructeur,
        'manquement_plaque_constructeur': manque,
        'manquement_plaque_tp': tp,
        'manquement_plaque_cyclo': cyclo,
        'obligation_plaque_dimensions': dimensions,
        'manquement_plaque_dimensions': manque_dimensions,
        'infraction_plaques_constructeur': any((manque,tp,cyclo,manque_dimensions,i['arrete_non_respecte'])),
    }


def r_r321_21(i):
    return {
        'manquement_proces_verbal': i['satisfait_prescriptions'] and not i['proces_verbal_remis'],
    }


def r_r321_28(i):
    #  Le booléen de délai exprime le respect du contradictoire, sans observations obligatoires.
    if i['nombre_vehicules_non_transmis'] < 0: return None
    sanction = i['constructeur_transmission_manquee'] and i['nombre_vehicules_non_transmis'] > 0 and i['projet_amende_notifie'] and i['observations_delai_20_jours_respecte']
    return {
        'sanction_possible': sanction,
        'amende_mensuelle_euros': min(1500 * i['nombre_vehicules_non_transmis'],3000000) if sanction else 0,
    }


def r_r323_3(i):
    return {
        'chapitre_applicable': not (i['vehicule_des_armees'] or i['vehicule_diplomatique_ou_ffecsa'] or i['licence_sportive_et_sous_categorie_exemptee'] or (i['vehicule_de_collection'] and (not i['ptac_inferieur_ou_egal_3_5'] or (i['jour_premiere_mise_en_circulation'] is not None and i['jour_premiere_mise_en_circulation'].year < 1960)))),
    }


def r_r323_18_3(i):
    return {
        'communication_conforme': not i['suspension_ou_retrait_en_cours'] or i['mention_inscrite'],
    }


def r_r323_23(i):
    #  La périodicité est un intervalle maximal de six mois calendaires.
    conforme = False
    if i['transport_commun_demande'] and i['jour_dernier_controle'] is not None and i['jour_prochain_controle'] is not None:
        if i['jour_prochain_controle'] < i['jour_dernier_controle']: return None
        annee, mois = divmod(i['jour_dernier_controle'].year * 12 + i['jour_dernier_controle'].month - 1 + 6, 12)
        jour = min(i['jour_dernier_controle'].day, calendar.monthrange(annee, mois + 1)[1])
        conforme = (i['jour_prochain_controle'].year,i['jour_prochain_controle'].month,i['jour_prochain_controle'].day) <= (annee,mois + 1,jour)
    return {
        'circulation_autorisee': not i['transport_commun_demande'] or i['attestation_amenagement_obtenue'],
        'controle_periodique_six_mois': conforme,
    }


def r_r325_2(i):
    infraction = not i['vehicule_reste_sur_place']
    lourd = i['transport_marchandises_plus_3_5_t'] or i['transport_en_commun']
    return {
        'infraction_immobilisation': infraction,
        'infraction_cinquieme_classe': infraction and lourd,
        'infraction_quatrieme_classe': infraction and not lourd,
    }


def r_r325_18(i):
    return {
        'information_manquante': not i['information_autorite_fourriere_envoyee'],
    }


def r_r325_21(i):
    return {
        'etat_substitue': not i['service_public_local_fourriere'] or i['refus_enlevement_ou_garde'],
        'refus_signale_prefet': i['refus_enlevement_ou_garde'] and i['signalement_prefet_effectue'],
    }


def r_r325_34(i):
    return {
        'transmission_régulière': not i['destinataire_du_certificat'] or (i['certificat_transmis'] and i['appréciation_transmission_sans_délai']),
        'information_préfet_régulière': not i['autorité_a_reçu_certificat'] or (i['préfet_informé'] and i['appréciation_information_sans_délai']),
    }


def r_r325_50(i):
    obligatoire = i['propriétaire_identifié'] and i['mise_en_fourrière_prescrite']
    return {
        'notification_obligatoire': obligatoire,
        'notification_régulière': not obligatoire or i['notification_faite_r325_32'],
    }


def r_r326_10(i):
    if i['signalé'] and i['jours_entre_événement_et_signalement'] is not None and i['jours_entre_événement_et_signalement'] < 0: return None
    return {
        'signalement_régulier': not i['événement_pouvant_affecter_inscription'] or (i['signalé'] and i['jours_entre_événement_et_signalement'] is not None and i['jours_entre_événement_et_signalement'] <= 30),
    }


def r_r327_1_1(i):
    return {
        'vente_régulière': not i['vente_à_professionnel_pour_réparation'] or i['véhicule_techniquement_réparable'],
        'présentation_régulière': not i['contrôle_par_agents_l541_44'] or i['rapport_réparabilité_présenté'],
    }


def r_d328_2(i):
    return {
        'obligation_s_applique': i['support_vise_d328_2'] and not (i['publicite_financiere_ou_recrutement'] or i['parrainage_ou_mecenat'] or i['communication_institutionnelle']),
    }


def r_r329_8(i):
    return {
        'pv_régulier': i['pv_nature_date_lieu'] and i['qualification_des_faits_énoncée'] and i['pv_signé'],
    }


def r_r329_19(i):
    if i['délai_observations_jours_ouvrables'] < 0: return None
    obligation = i['non_conformité_constatée'] and i['mesure_ou_sanction_envisagée']
    return {
        'information_régulière': not obligation or i['informé_avec_éléments'],
        'délai_régulier': not obligation or i['délai_observations_jours_ouvrables'] >= 10,
    }


def r_r330_6(i):
    return {
        'communication_assuree_par_ministere_ou_services': i['droit_d_acces_legislatif_particulier'],
    }


def r_r344_1(i):
    return {
        'mesure_autorisee': i['cas_definis_code'] and not i['vehicule_maintien_ordre'],
        'immobilisation_ou_fourriere_l325_1_1_autorisee': i['immobilisation_ou_fourriere_l325_1_1_ordonnee'] and not i['vehicule_maintien_ordre'],
        'information_frais_acquereur': i['immobilisation_ou_fourriere_l325_1_1_ordonnee'] and not i['vehicule_maintien_ordre'] and i['confiscation_prononcee'] and i['vehicule_immobilise_et_fourriere'],
    }


def r_r411_5(i):
    return {
        'réserve_pouvoirs_du_préfet': i['appréciation_bon_ordre_et_sécurité_publique'] and i['mesure_excède_commune'],
        'substitution_président_cd': i['mise_en_demeure_sans_effet'] and i['président_cd_défaillant'],
        'substitution_maire': i['mise_en_demeure_sans_effet'] and i['maire_défaillant'],
    }


def r_r411_19_1(i):
    manquement = not i['acces_non_interdictible'] and (i['circule_en_violation'] or i['circule_sans_identification'] or (i['stationne_dans_perimetre'] and (i['stationne_sans_identification'] or i['acces_interdit_en_permanence'])))
    return {
        'contravention_4e_classe': manquement and i['categorie_m2_m3_n2_n3'],
        'contravention_3e_classe': manquement and i['categorie_m1_n1_l'],
        'immobilisation_possible': manquement and (i['categorie_m2_m3_n2_n3'] or i['categorie_m1_n1_l']),
    }


def r_r411_31(i):
    infraction = i['contrevient_indications'] and i['mesures_r411_30_mises_en_oeuvre'] and i['occasion_epreuve_sportive']
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_12(i):
    if min(i['délai_de_sécurité_secondes'],i['ptac_tonnes'],i['longueur_mètres'],i['distance_mètres']) < 0: return None
    distance_speciale = i['hors_agglomération'] and (i['ptac_tonnes'] > Fraction(7,2) or i['longueur_mètres'] > 7) and i['même_vitesse_en_suite'] and not i['convoi_ou_transport_militaire_police_ou_sécurité_civile']
    infraction = i['suit_un_véhicule'] and (i['délai_de_sécurité_secondes'] < 2 or (distance_speciale and i['distance_mètres'] < 50))
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
        'suspension_permis_maximale_années': 3 if infraction else None,
        'suspension_hors_activité_professionnelle': infraction and i['suspension_limitée_hors_activité_professionnelle'],
        'réduction_de_points': 3 if infraction else None,
    }


def r_r412_28_1(i):
    if i['vitesse_maximale_autorisée_km_h'] < 0: return None
    return {
        'double_sens_autorisé': i['vitesse_maximale_autorisée_km_h'] <= 30 and i['edp_cyclomobile_léger_ou_cycliste'] and not i['décision_contraire_autorité_police'],
    }


def r_r412_34(i):
    #  La tolérance de chaussée du III s'applique à l'entrée de conduite à la main.
    obligation = i['chaussée_bordée_d_emplacements_piétons'] and not i['aire_piétonne_zone_rencontre_ou_voie_verte']
    assimile = i['conduit_voiture_enfant_malade_ou_petit_véhicule'] or i['conduit_à_la_main_edp_cycle_cyclomoteur'] or i['infirme_fauteuil_ou_allure_du_pas']
    return {
        'piéton_doit_utiliser_trottoir': obligation,
        'manquement_utilisation_trottoir': obligation and i['piéton_sur_chaussée'] and not i['conduit_à_la_main_edp_cycle_cyclomoteur'],
        'cycle_enfant_moins_8_ans_trottoir_toléré': i['enfant_moins_8_ans_conduit_cycle'] and i['allure_du_pas_sans_gêne'] and not i['autorité_police_disposition_contraire'],
        'assimilé_aux_piétons': assimile,
    }


def r_r413_13(i):
    infraction = i['vitesse_réglementée_poids_ou_exploitation'] and not i['vitesse_maximale_indiquée_visible_arrière']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_17(i):
    reduction_obligatoire = any((i['cas_1_piétons_cyclistes'],i['cas_1_bis_véhicule_immobilisé_feux'],i['cas_2_convoi_arrêt'],i['cas_3_transport_enfants_ou_commun'],i['appréciation_route_non_dégagée_ou_glissante'],i['cas_5_visibilité_insuffisante'],i['cas_6_virage'],i['cas_7_descente_rapide'],i['cas_8_route_étroite_encombrée'],i['cas_9_sommet_ou_intersection'],i['cas_10_éclairage_spécial'],i['cas_11_animaux']))
    infraction = i['appréciation_non_maître_de_sa_vitesse'] or (i['non_réduction_vitesse_dans_cas'] and reduction_obligatoire)
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r415_2(i):
    intersection = i['engage_intersection'] and (i['appréciation_risque_immobilisation_bloquant'] or i['signalement_transport_exceptionnel_imminent'])
    espace = i['engage_espace_entre_lignes_arret'] and i['risque_immobilisation_espace'] and not i['vehicule_edpm_cyclomobile_cycle']
    return {
        'infraction_intersection': intersection,
        'infraction_espace_lignes_arret': espace,
        'classe_contravention_intersection': 4 if intersection else 0,
        'classe_contravention_espace': 2 if espace else 0,
    }


def r_r416_19(i):
    #  Le rangement propre aux deux ou trois roues concrétise le deuxième alinéa du II.
    triangle_requis = not (i['conduit_2_3_roues_ou_quadricycle'] or i['vehicule_interet_general_avertisseurs'])
    gilet_requis = not (i['vehicule_agricole'] or i['vehicule_interet_general_tenue_conforme'])
    presignalisation = triangle_requis and (i['appréciation_danger_vehicule_immobilise'] or i['chargement_tombe_non_releve']) and not i['presignalisation_faite']
    gilet_arret = gilet_requis and i['quitte_vehicule_arret_urgence'] and not i['gilet_haute_visibilite_porte']
    gilet_courant = gilet_requis and i['en_circulation'] and not i['conduit_2_3_roues_ou_quadricycle'] and not i['gilet_a_portee_de_main']
    gilet_deux_roues = gilet_requis and i['en_circulation'] and i['conduit_2_3_roues_ou_quadricycle'] and not i['gilet_sur_lui_ou_rangement']
    return {
        'infraction_presignalisation': presignalisation,
        'infraction_triangle': triangle_requis and i['en_circulation'] and not i['triangle_disponible'],
        'infraction_gilet_arret': gilet_arret,
        'infraction_gilet_circulation': gilet_courant,
        'infraction_gilet_2_3_roues': gilet_deux_roues,
        'classe_contravention_premier_alinea': 4 if presignalisation or gilet_arret else 0,
        'classe_contravention_deuxieme_alinea_II': 1 if gilet_courant or gilet_deux_roues else 0,
    }


def r_r421_7(i):
    arret = i['arret_chaussee_ou_accotement'] or i['arret_bande_arret_urgence']
    manquement = i['appreciation_necessite_absolue'] and (not (i['hors_voies'] or (i['impossibilite_hors_voies'] and i['bord_droit'])) or not i['presignalisation_faite'] or not (i['remise_en_marche_seul'] or i['degagement_urgent_fait']))
    irregulier = (arret and not i['appreciation_necessite_absolue']) or manquement
    return {
        'contravention_deuxieme_classe': i['conducteur'] and irregulier,
        'manquement_immobilisation': i['conducteur'] and manquement,
        'fourriere_possible': irregulier and i['absent_ou_refuse_injonction'],
    }


def r_r432_1(i):
    return {
        'exemption_regles_circulation': i['vehicule_interet_general_prioritaire'] and i['avertisseurs_speciaux'] and i['appreciation_urgence_mission'] and not i['mise_en_danger'],
    }


def r_r433_3(i):
    applicable = i['besoins_locaux_permanents'] and i['categorie_autorisee_r433_3']
    return {
        'reglementation_possible': applicable,
        'deplacement_hors_departement_ok': applicable and i['departement_limitrophe'] and i['mesures_similaires_arretees'],
        'manquement_prescriptions_arrete': applicable and not i['arrete_prefectoral_respecte'],
    }


def r_r434_4(i):
    if min(i['nombre_betes_trait'],i['nombre_enfilade']) < 0 or i['nombre_enfilade'] > i['nombre_betes_trait']: return None
    return {
        'contravention_deuxieme_classe': (i['nombre_betes_trait'] > 6 or i['nombre_enfilade'] > 5) and not i['aide_present'],
    }


def r_r435_6(i):
    #  L'absence de récépissé peut aussi entraîner le défaut de présentation lors d'un contrôle.
    sans_declaration = i['bateau_amphibie'] and not i['declaration_et_recepisse_obtenus']
    prescriptions = i['bateau_amphibie'] and i['declaration_et_recepisse_obtenus'] and not i['prescriptions_respectees']
    presentation = i['bateau_amphibie'] and not i['recepisse_presente_immediatement']
    return {
        'contravention_cinquieme_sans_declaration': sans_declaration,
        'contravention_quatrieme_prescriptions': prescriptions,
        'contravention_premiere_presentation': presentation,
        'immobilisation_possible': sans_declaration or prescriptions or presentation,
    }
