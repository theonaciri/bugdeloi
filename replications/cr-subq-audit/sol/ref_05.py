import calendar
from fractions import Fraction


def r_l121_4_1(i):
    #  Quatre mois révolus, avec interception supposée par l'interface.
    if i['mois_depuis_envoi'] < 0: return None
    retenue = i['avis_majore_envoye_lrar'] and i['titulaire_sans_domicile_france'] and not i['paiement_ou_reclamation'] and i['mois_depuis_envoi'] >= 4 and i['conducteur_titulaire_prepose_ou_representant'] and not i['paiement_avant_retention']
    return {
        'retention_possible': retenue,
        'mise_en_fourriere_possible': retenue,
    }


def r_l143_1(i):
    #  Hors des territoires visés, la branche liée aux points est conservée.
    return {
        'effacement_demande_possible': i['relaxe_definitive'] or (not i['territoire_nc_pf_wf'] and i['points_recuperes']),
    }


def r_l221_1_a(i):
    return {
        'place_examen_proposee': i['demande_permis_deposee'] and i['niveau_requis_atteint'],
    }


def r_l221_7(i):
    return {
        'epreuves_conformes': i['respecte_cahier_des_charges'] and i['acces_locaux_autorite_ouvert'],
    }


def r_l223_6(i):
    def delai_atteint(debut, mois):
        annee, mois = divmod(debut.year * 12 + debut.month - 1 + mois, 12)
        jour = min(debut.day, calendar.monthrange(annee, mois + 1)[1])
        return (i['date_evaluation'].year,i['date_evaluation'].month,i['date_evaluation'].day) >= (annee,mois + 1,jour)
    if min(i['points_retires'],i['points_maximum']) < 0 or any(d is not None and d > i['date_evaluation'] for d in (i['date_derniere_sanction'],i['date_condamnation_ou_paiement_contravention'])): return None
    maximum = i['date_derniere_sanction'] is not None and not i['nouvelle_infraction_retrait_depuis'] and delai_atteint(i['date_derniere_sanction'],36 if i['delit_ou_contravention_4_5'] else 24)
    unique = i['infraction_1_point_retiree'] and i['date_derniere_sanction'] is not None and not i['nouvelle_infraction_retrait_six_mois'] and delai_atteint(i['date_derniere_sanction'],6)
    dix_ans = i['contravention_4_premieres_classes'] and i['date_condamnation_ou_paiement_contravention'] is not None and delai_atteint(i['date_condamnation_ou_paiement_contravention'],120)
    return {
        'points_maximum_reattribues': maximum,
        'point_reattribue': unique,
        'recuperation_points_possible': i['infraction_avec_retrait_commise'] and i['stage_suivi'] and not i['stage_recupere_dans_annee'],
        'stage_specifique_obligatoire': i['infraction_avec_retrait_commise'] and i['dans_periode_probatoire'] and i['points_retires'] > 0 and 4 * i['points_retires'] >= i['points_maximum'],
        'points_reattribues_dix_ans': dix_ans,
        'date_derniere_sanction_manquante': i['date_derniere_sanction'] is None,
        'date_condamnation_manquante': i['contravention_4_premieres_classes'] and i['date_condamnation_ou_paiement_contravention'] is None,
    }


def r_l232_4(i):
    #  L'interface ne date pas la décision de suspension elle-même.
    if i['suspension_prononcee'] and i['longueur_suspension_mois'] < 0: return None
    obligatoire = i['homicide_ou_blessures_routieres'] and i['presomption_incompatibilite']
    return {
        'examen_dans_delai': obligatoire and i['examen_realise_dans_72h'],
        'infraction_non_soumission_examen': obligatoire and i['examen_refuse'],
        'suspension_reguliere': i['suspension_prononcee'] and obligatoire and i['examen_realise_dans_72h'] and i['avis_inaptitude'] and 0 < i['longueur_suspension_mois'] <= 12,
    }


def r_l235_5(i):
    #  Indique l'absence de dispense dans le cas traité par cet article.
    return {
        'garde_a_vue_obligatoire': i['conditions_gav_reunies'] and i['soumis_aux_epreuves'] and (i['tenu_sous_contrainte'] or not i['informe_droits_61_1']),
    }


def r_l237_3(i):
    concerne = i['recidive'] and i['delit_l237_1']
    substances = i['usage_stupefiants_manifeste'] or i['substances_psychoactives_manifeste']
    return {
        'peines_article_234_12_i': concerne and i['ivresse_manifeste'] and not substances,
        'peines_article_235_4_i': concerne and substances,
    }


def r_l312_1(i):
    if min(i['nombre_essieux'],i['poids_total_tonnes']) < 0: return None
    norme = i['ensemble_articule_train_double_ou_remorque'] and i['nombre_essieux'] == 5 and not i['exception_reglementaire']
    return {
        'norme_44_tonnes_applicable': norme,
        'depassement_norme_44_tonnes': norme and i['poids_total_tonnes'] > 44,
    }


def r_l317_12(i):
    return {
        'amende_responsable': Fraction(3750 if i['responsable_contrevient_alinea_1_ou_2'] else 0),
        'amende_conducteur': Fraction(3750 if i['conducteur_contrevient_alinea_3'] else 0),
    }


def r_l317_5(i):
    #  La saisie au III vise également le dispositif déjà installé.
    dispositif = i['professionnel'] and i['vehicule_categorie_visee'] and i['activite_vente_ou_incitation_dispositif'] and i['dispositif_depassement_limites']
    delit = dispositif or (i['professionnel'] and i['vehicule_categorie_visee'] and i['transformation_depassement_limites'])
    return {
        'delit': delit,
        'emprisonnement_ans': 2 if delit else 0,
        'amende': Fraction(30000 if delit else 0),
        'saisie_dispositif': dispositif or (i['vehicule_categorie_visee'] and i['dispositif_depassement_limites'] and i['dispositif_installe_sur_vehicule']),
        'saisie_vehicule_possible': i['vehicule_categorie_visee'] and i['dispositif_depassement_limites'] and i['dispositif_installe_sur_vehicule'],
    }


def r_l322_2(i):
    if i['certificat_remis'] and i['jours_depuis_certificat'] is not None and i['jours_depuis_certificat'] < 0: return None
    return {
        'manquement_remise_certificat': i['vente_occasion'] and not (i['certificat_remis'] and i['jours_depuis_certificat'] is not None and i['jours_depuis_certificat'] < 15 and i['aucune_opposition']),
    }


def r_l325_1_2(i):
    #  L'autorisation préalable est retenue aussi pour le plein droit. Le booléen négatif de vérification suppose un résultat connu.
    if i['jours_depuis_decision'] < 0: return None
    motif = any((i['confiscation_obligatoire_encourue'],i['alcoolemie_appareil'],i['depistage_stupefiants_positif'],i['usage_substance_vigilance'],i['refus_epreuves'],i['depassement_vitesse_km_h'] >= 50,i['conduite_sans_permis'],i['depot_illicite'],i['encombrement_voie'],i['refus_obtemperer'],i['taxi_sans_autorisation'],i['vtc_irregularite_3122_3'],i['vtc_irregularite_3120_2'],i['transport_sans_carte_pro']))
    plein_droit = i['alcoolemie_appareil'] and (i['depistage_stupefiants_positif'] or i['usage_substance_vigilance'])
    possible = i['autorisation_prefet'] and motif
    return {
        'immobilisation_possible': possible,
        'immobilisation_de_plein_droit': possible and plein_droit,
        'restitution_obligatoire': possible and i['jours_depuis_decision'] >= 7 and not i['autorisation_procureur'],
        'levee_immediate_stupefiants': possible and i['depistage_stupefiants_positif'] and not i['verifications_stupefiants_etablies'],
        'levee_conducteur_qualifie': possible and i['vehicule_vole_ou_loue_bonne_foi'] and i['conducteur_qualifie_propose'],
    }


def r_l329_43(i):
    if i['date_de_référence'] < i['date_du_fait']: return None
    annee = i['date_du_fait'].year + 10
    jour = min(i['date_du_fait'].day, calendar.monthrange(annee,i['date_du_fait'].month)[1])
    return {
        'poursuite_irrecevable': not i['acte_accompli_dans_le_délai'] and (i['date_de_référence'].year,i['date_de_référence'].month,i['date_de_référence'].day) > (annee,i['date_du_fait'].month,jour),
    }


def r_l329_48(i):
    delit = i['dissimulation_de_données_ou_spécifications'] and i['manquement_329_33_hors_2']
    return {
        'délit_dissimulation_constitué': delit,
        'emprisonnement_dissimulation_mois': 6 if delit else 0,
        'amende_dissimulation': Fraction(15000 if delit else 0),
    }


def r_l343_1(i):
    #  Le délai de sept jours prime quand les deux délais réduits se recoupent.
    if any(x is not None and x < 0 for x in (i['jours_depuis_mise_en_demeure'],i['ans_depuis_vente_du_véhicule'],i['produit_de_vente'],i['frais_déduits'])): return None
    delai = 7 if i['véhicule_ayant_servi_infraction_236_1'] else (10 if i['véhicule_valeur_inférieure_seuil_polynésie'] and i['véhicule_hors_d_état_de_circuler'] else 45)
    return {
        'véhicule_réputé_abandonné': i['mise_en_demeure_notifiée'] and i['jours_depuis_mise_en_demeure'] is not None and i['jours_depuis_mise_en_demeure'] >= delai,
        'délai_d_abandon_jours': delai,
        'immobilisation_possible': i['demande_du_maire_ou_OPJ'] and (i['véhicule_en_infraction_compromettant_sécurité'] or (i['véhicule_privé_d_éléments_sur_voie_publique'] and i['véhicule_hors_d_état_de_circuler'])),
        'produit_acquis_à_la_polynésie': i['ans_depuis_vente_du_véhicule'] is not None and i['ans_depuis_vente_du_véhicule'] >= 2 and not i['propriétaire_ou_ayants_droit_réclame'] and i['produit_de_vente'] > i['frais_déduits'],
        'solde_restant_dû_par_propriétaire': Fraction(max(0,i['frais_déduits'] - i['produit_de_vente'])),
    }


def r_r213_3_2(i):
    return {
        'frais_presentation_interdit': i['frais_ou_majoration_specifique'] and i['frais_pour_presentation_epreuve'] and not (i['montant_conclusion_contrat'] or i['cout_formation_initiale']),
    }


def r_r221_1_1(i):
    titre = i['jour_de_verification'] <= i['date_limite_validite']
    infraction = not i['cas_R221_16'] and not (i['categorie_valide'] and i['restrictions_respectees'] and titre)
    return {
        'infraction_conduite_sans_permis_valide': infraction,
        'duree_validite_ans': 15 if i['categorie_longue_validite'] else 5,
        'titre_encore_valide': titre,
        'immobilisation_prescrite': infraction and i['appréciation_immobilisation'],
        'reduction_points_permis': 3 if infraction else 0,
    }


def r_r221_8(i):
    #  Le premier régime historique de la catégorie A prime pour les motos anciennes.
    if min(i['cylindree_cm3'],i['puissance_kw'],i['rapport_puissance_poids_kw_kg'],i['age_a_obtention_A'],i['poids_a_vide_kg'],i['ans_titre_B'],i['age_revolus'],i['ptac_remorque_kg'],i['ptac_vehicule_kg']) < 0: return None
    if i['date_conduite'] < i['date_obtention'] and not i['licence_circulation_avant_1958']: return None
    obtention = (i['date_obtention'].year,i['date_obtention'].month,i['date_obtention'].day)
    ancien = obtention < (1980,3,1)
    intermediaire = (1980,3,1) <= obtention <= (1984,12,31)
    avant_2013 = obtention < (2013,1,19)
    annee = i['date_obtention'].year + 2
    anniversaire = (annee,i['date_obtention'].month,min(i['date_obtention'].day,calendar.monthrange(annee,i['date_obtention'].month)[1]))
    deux_ans = (i['date_conduite'].year,i['date_conduite'].month,i['date_conduite'].day) >= anniversaire
    toutes = (i['titre_A'] and ancien) or (i['titre_A2_ou_A3'] and intermediaire)
    titre_125 = i['licence_circulation_avant_1958'] or (ancien and any((i['titre_A'],i['titre_A1'],i['titre_A2_ou_A3'],i['titre_B'],i['titre_B1']))) or (i['titre_A1'] and intermediaire)
    moto_ancienne = (i['date_premiere_circulation'].year,i['date_premiere_circulation'].month,i['date_premiere_circulation'].day) < (1984,12,31) and i['cylindree_cm3'] <= 125
    A = i['titre_A'] and avant_2013
    return {
        'conduite_toutes_motos_anciennes': toutes,
        'conduite_motos_125_et_legeres': titre_125 and (i['motocyclette_legere'] or moto_ancienne),
        'conduite_motocyclette_A_admise': A and (toutes or i['age_a_obtention_A'] >= 21 or deux_ans or (i['puissance_kw'] <= 35 and i['rapport_puissance_poids_kw_kg'] <= Fraction(1,5))),
        'conduite_tricycle_A_plus_15kw': A and i['tricycle_moteur'] and i['puissance_kw'] > 15,
        'conduite_quadricycle_anciens': avant_2013 and (i['titre_A'] or i['titre_A1'] or i['titre_B'] or i['titre_B1']) and i['vehicule_quadricycle'],
        'conduite_tricycle_B_leger': avant_2013 and (i['titre_B'] or i['titre_B1']) and i['tricycle_moteur'] and i['puissance_kw'] <= 15 and i['poids_a_vide_kg'] <= 550,
        'conduite_motocyclette_legere_B': i['titre_B'] and i['motocyclette_legere'] and i['ans_titre_B'] >= 2 and (i['formation_pratique_agreee'] or i['pratique_avant_2011_justifiee']),
        'conduite_L5e_B': i['titre_B'] and i['vehicule_L5e'] and i['age_revolus'] >= 21 and ((i['ans_titre_B'] >= 2 and i['formation_pratique_agreee']) or i['pratique_avant_2011_justifiee']),
        'conduite_B_remorque_3500_4250': i['titre_B'] and i['attelage_remorque'] and i['ptac_remorque_kg'] > 750 and 3500 < i['ptac_remorque_kg'] + i['ptac_vehicule_kg'] <= 4250 and i['formation_remorque_validee'],
    }


def r_r226_1(i):
    return {
        'controle_medical_requis': i['cas_L223_5_ou_L224_14'] or i['affection_incompatible_listee'] or i['controle_periodique_liste'],
    }


def r_r234_6(i):
    #  Le défaut d'usage simple est distinct des trois comportements sanctionnés.
    return {
        'obligation_utilisation_avant_démarrage': i['équipement_obligatoire'],
        'contravention_quatrième_classe': i['conduit_véhicule_équipé'] and (i['démarrage_par_tiers'] or i['dispositif_neutralisé_ou_détérioré'] or i['usage_empêchant_mesure']),
        'facilitation_punie': i['facilite_sciemment'],
    }


def r_r235_8(i):
    return {
        'prélèvement_après_décès_conforme': i['décès_conducteur'] and i['prélèvement_conforme_R235_6_II'],
        'examen_de_corps_autorisé': i['décès_conducteur'] and i['réquisition_ou_ordonnance_commission'],
    }


def r_r245_3(i):
    #  La suppression du remplaçant est lue comme conservant l'infirmier sous présence de l'OPJ.
    non_preleve = not i['prélèvement_sanguin_fait']
    return {
        'prélèvement_sanguin_WF_régulier': non_preleve or (i['auteur_médecin_ou_biologiste'] or (i['auteur_infirmier'] and i['opj_assiste'])),
        'examen_clinique_WF_régulier': i['examen_par_médecin'],
        'envoi_expert_WF_régulier': i['résultats_joints'] and i['expert_toxicologie_cour_appel_ou_LPTS'],
    }


def r_r312_13(i):
    if min(i['distance_brute_mètres'],i['distance_entre_articulé_et_semi_remorque_mètres']) < 0 or i['distance_entre_articulé_et_semi_remorque_mètres'] > i['distance_brute_mètres']: return None
    brute = Fraction(164,10)
    nette = Fraction(1565,100)
    distance_nette = i['distance_brute_mètres'] - i['distance_entre_articulé_et_semi_remorque_mètres']
    return {
        'respect_limite_1_conforme': not i['train_double'] or distance_nette <= nette,
        'respect_limite_2_conforme': not i['train_double'] or i['distance_brute_mètres'] <= brute,
        'amende_cinquième_classe': i['train_double'] and (distance_nette > nette * Fraction(6,5) or i['distance_brute_mètres'] > brute * Fraction(6,5)),
    }


def r_r312_24(i):
    if i['vitesse_construction_km_h'] < 0: return None
    special = i['vitesse_construction_km_h'] <= 25
    return {
        'engin_spécial': special,
        'contravention_troisième_classe': special and i['chargement_non_conforme'],
        'contravention_quatrième_classe': special and i['gabarit_dépassé'] and not i['dépassement_plus_de_20_pourcent'],
        'contravention_cinquième_classe': special and i['gabarit_dépassé'] and i['dépassement_plus_de_20_pourcent'],
    }


def r_r313_18(i):
    #  Faute de codage fourni, catégories numérotées par alinéa I–VIII. Les catégories VI–VIII supposent leurs conditions d'application réunies.
    if min(i['catadioptres_arrière_présents'],i['largeur_véhicule_m']) < 0 or i['catégorie'] not in range(1,9): return None
    seuils = {1:2,2:1,3:2 if i['largeur_véhicule_m'] > 1 else 1,4:1,5:2 if i['largeur_véhicule_m'] > Fraction(13,10) else 1,6:2,7:1,8:2}
    seuil = seuils[i['catégorie']]
    infraction = i['catadioptres_arrière_présents'] < seuil or (i['catégorie'] in (1,2,3,5,6,7,8) and i['catadioptres_arrière_présents'] > (2 if i['catégorie'] == 3 else seuil))
    return {
        'seuil_requis_catadioptres': seuil,
        'infraction_catadioptres': infraction,
        'contravention_troisième_classe': infraction and i['catégorie'] in (1,2,3,6,8),
        'contravention_première_classe': infraction and i['catégorie'] == 4,
    }


def r_r314_4(i):
    infraction = i['bandage_métallique_agricole'] and not i['bandage_conforme_arrêté']
    return {
        'infraction_bandage_agricole': infraction,
        'contravention_troisième_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r315_7(i):
    infraction = i['edpm'] and not i['dispositif_freinage_efficace']
    return {
        'infraction_frein_edpm': infraction,
        'contravention_première_classe': infraction,
    }


def r_r316_5(i):
    if i['poids_a_vide_kg'] < 0: return None
    obligation = not i['vehicule_exclu_marche_arriere'] and i['poids_a_vide_kg'] > 350
    return {
        'obligation_marche_arriere': obligation,
        'infraction_marche_arriere': obligation and not i['dispositif_marche_arriere'],
    }


def r_r317_11(i):
    #  Le II fixe un régime distinct pour les remorques agricoles.
    if i['poids_total_autorise_t'] < 0: return None
    obligation = i['remorque_agricole'] or (not i['categorie_exclue_marquage'] and i['poids_total_autorise_t'] > Fraction(7,2))
    conforme = i['indique_poids_vide'] and i['indique_ptac'] and (i['remorque_agricole'] or (i['indique_ptra'] and i['indique_dimensions'])) and i['appreciation_en_evidence']
    manquement = obligation and not conforme
    return {
        'obligation_marquage': obligation,
        'manquement_marquage': manquement,
        'infraction_marquage': manquement or i['arrete_non_respecte'],
    }


def r_r317_26_1(i):
    return {
        'siege_convoyeur_autorise': i['machine_agricole_automotrice'] and i['modalites_arrete_respectees'],
        'transport_charge_autorise': i['machine_agricole_automotrice'] and i['fins_agricoles_ou_forestieres'] and i['modalites_arrete_respectees'],
    }


def r_r318_4(i):
    return {
        'infraction_antiparasites': not i['antiparasites_presents'] or i['arrete_non_respecte'],
    }


def r_r321_2(i):
    return {
        'chapitre_applicable_reception': not (i['vehicule_special_armees'] and i['reception_services_defense']),
    }


def r_r321_11(i):
    libre = i['type_reception_ce'] and i['certificat_conformite_valide']
    recevable = libre and i['certificat_redige_en_francais']
    return {
        'commercialisation_libre': libre,
        'immatriculation_possible': recevable and (not i['vehicule_incomplet_arrete'] or i['reception_vehicule_complete']),
        'certificat_immatriculation_recevable': recevable,
    }


def r_r321_23(i):
    return {
        'manquement_restitution': i['controle_effectue'] and not i['vehicule_restitue'],
        'annulation_proces_verbal': i['controle_effectue'] and i['controle_non_conforme_notice'] and i['annulation_decidee_ministre'],
    }


def r_r322_6(i):
    #  L'interface ne représente ni la délivrance du nouveau titre ni celle du provisoire.
    def mois_apres(debut):
        annee, mois = divmod(debut.year * 12 + debut.month, 12)
        return (annee,mois + 1,min(debut.day,calendar.monthrange(annee,mois + 1)[1]))
    if i['retrait_apres_cession'] and i['declaration_retrait_electronique'] and i['jour_declaration_retrait'] < i['jour_cession']: return None
    constat = (i['jour_du_constat'].year,i['jour_du_constat'].month,i['jour_du_constat'].day)
    retire = i['declaration_retrait_electronique'] and i['jour_declaration_retrait'] <= i['jour_du_constat']
    remis = retire and i['jour_declaration_retrait'] <= i['jour_declaration_remise'] <= i['jour_du_constat']
    provisoire = remis and constat <= mois_apres(i['jour_declaration_remise'])
    delai = i['declaration_retrait_electronique'] and i['jour_declaration_retrait'] <= i['jour_du_constat'] and (not i['retrait_apres_cession'] or (i['jour_declaration_retrait'].year,i['jour_declaration_retrait'].month,i['jour_declaration_retrait'].day) <= mois_apres(i['jour_cession']))
    return {
        'circulation_voie_publique_autorisee': not retire or remis,
        'delai_retrait_respecte': delai,
        'circulation_provisoire_remise': provisoire,
    }


def r_r323_13_2(i):
    #  Le mois d'observations inclut le jour de son échéance.
    def echeance(debut, mois):
        annee, mois = divmod(debut.year * 12 + debut.month - 1 + mois,12)
        return (annee,mois + 1,min(debut.day,calendar.monthrange(annee,mois + 1)[1]))
    if i['manquement_r323_13_1'] and i['jour_de_decision'] < i['jour_manquement']: return None
    decision = (i['jour_de_decision'].year,i['jour_de_decision'].month,i['jour_de_decision'].day)
    prescrite = i['manquement_r323_13_1'] and not i['acte_de_recherche_ou_constatation_dans_delai'] and decision >= echeance(i['jour_manquement'],12)
    prononcable = i['manquement_r323_13_1'] and not prescrite and i['jour_notification_projet'] >= i['jour_manquement'] and decision > echeance(i['jour_notification_projet'],1)
    return {
        'plafond_amende': Fraction((3000 if i['reiteration'] else 1500) if i['manquement_r323_13_1'] else 0),
        'action_prescrite': prescrite,
        'sanction_prononcable': prononcable,
    }


def r_r323_27(i):
    #  La fenêtre initiale court jusqu'à l'échéance incluse.
    def echeance(debut, mois):
        annee, mois = divmod(debut.year * 12 + debut.month - 1 + mois,12)
        return (annee,mois + 1,min(debut.day,calendar.monthrange(annee,mois + 1)[1]))
    if i['jour_controle'] < i['jour_premiere_mise_en_circulation'] or i['jour_prochain_controle'] < i['jour_dernier_controle']: return None
    initial = (i['jour_controle'].year,i['jour_controle'].month,i['jour_controle'].day)
    periodique = (i['jour_prochain_controle'].year,i['jour_prochain_controle'].month,i['jour_prochain_controle'].day)
    return {
        'controle_initial_dans_fenetre': initial >= (2023,1,1) and echeance(i['jour_premiere_mise_en_circulation'],54) <= initial <= echeance(i['jour_premiere_mise_en_circulation'],60),
        'controle_periodique_dans_delai': periodique >= (2023,1,1) and periodique <= echeance(i['jour_dernier_controle'],60 if i['vehicule_de_collection'] else 36),
        'controle_exige_avant_mutation': i['mutation_au_dela_cinq_ans'] and not i['controle_dans_six_mois_avant_demande'],
    }


def r_r325_8(i):
    injonction = any((i['surcharge_présumée'],i['bruit_excessif_présumé'],i['non_conformité_r318_1'],i['cyclomoteur_équipé_présumé']))
    infraction = injonction and i['injonction_non_respectée']
    return {
        'injonction_possible': injonction,
        'fiche_provisoire_régulière': not i['réparation_autorisée_établissement'] or ((i['bruit_excessif_présumé'] or i['non_conformité_r318_1'] or i['cyclomoteur_équipé_présumé']) and i['fiche_provisoire_établie']),
        'frais_à_charge_du_propriétaire': injonction and i['infraction_constatée'],
        'contravention_5e_classe': infraction and i['transport_marchandises_plus_3_5_t_ou_commun'],
        'contravention_4e_classe': infraction and not i['transport_marchandises_plus_3_5_t_ou_commun'],
    }


def r_r325_47(i):
    return {
        'demande_régulière': i['lieu_hors_code_route'] and i['appréciation_laissé_sans_droit'] and i['demande_adressée_à_opj_territorial'],
    }


def r_r326_2(i):
    return {
        'obligation_information_respectée': not (i['déficience_ou_défaut_découvert'] and i['appréciation_susceptible_de_mettre_en_danger']) or (i['informé_propriétaire'] and i['appréciation_information_sans_délai'] and i['consignée_au_rapport']),
    }


def r_r326_8(i):
    if i['mois_depuis_réception_pièces'] < 0: return None
    return {
        'vérification_dans_un_mois': i['notification_résultat'] and i['mois_depuis_réception_pièces'] <= 1,
        'inscription_réputée': i['mois_depuis_réception_pièces'] >= 1 and not (i['demande_complément_envoyée'] or i['notification_résultat']),
        'épreuve_aptitude_possible': i['appréciation_différence_substantielle_nuisible'],
        'renouvellement_régulier': i['renouvellement_demandé_après_un_an'] and i['document_5_joint'],
    }


def r_r329_7(i):
    return {
        'organisme_admis': i['organisme_établi_ue_ou_eee'],
    }


def r_r329_15(i):
    return {
        'transmission_régulière': i['prélèvement_transmis_à_organisme'] and i['pv_joint'],
        'copie_régulière': i['copie_pv_adressée_autorité'],
    }


def r_r330_4(i):
    return {
        'acces_direct': i['appréciation_besoin_d_en_connaître'] and (i['acces_autorite_judiciaire'] or i['acces_police_judiciaire_mission'] or i['acces_prefet_ou_agent_immatriculation']),
        'communication_sur_demande': i['demande_titulaire_ou_mandataire'] or i['autorite_outre_mer_competente'],
    }


def r_r350_3(i):
    if i['annees_depuis_demarche'] < 0: return None
    conserver = i['annees_depuis_demarche'] < 5
    return {
        'conservation_obligatoire': conserver,
        'contravention_quatrieme_classe': conserver and not i['presentation_certificat_possible'],
        'destruction_obligatoire': not conserver,
    }


def r_r411_7(i):
    #  Faute de sortie dédiée, un arrêté conjoint avec le département active les deux autorités.
    special = i['département_petite_couronne'] and i['route_grande_circulation'] and (i['en_agglomération'] or i['intersection_routes_départementales'] or i['intersection_voirie_communale'])
    mixte = not i['en_agglomération'] and (i['intersection_voirie_nationale'] or i['route_grande_circulation']) and (i['intersection_routes_départementales'] or i['intersection_voirie_communale'])
    prefet = special or (not i['en_agglomération'] and i['intersection_voirie_nationale'] and not mixte)
    departement = not i['en_agglomération'] and i['intersection_routes_départementales'] and not special
    maire = (i['en_agglomération'] and not i['route_grande_circulation']) or (not i['en_agglomération'] and i['intersection_voirie_communale'] and not (special or mixte))
    conjoint = not special and ((i['en_agglomération'] and i['route_grande_circulation']) or (mixte and i['intersection_voirie_communale']))
    return {
        'arrêté_du_préfet': i['intersection_signalisée'] and (prefet or (mixte and i['intersection_routes_départementales'] and not i['intersection_voirie_communale'])),
        'arrêté_du_président_du_conseil_départemental': i['intersection_signalisée'] and departement,
        'arrêté_du_maire': i['intersection_signalisée'] and maire,
        'arrêté_conjoint_préfet_et_maire': i['intersection_signalisée'] and conjoint,
    }


def r_r411_23(i):
    concerne = i['hors_zone_utilisation'] and i['autobus_articule']
    autorise = i['vehicule_vide'] and not i['transporte_passagers'] and i['autorisation_prefectorale'] and i['prescriptions_respectees']
    return {
        'circulation_hors_zone_admise': concerne and autorise,
        'contravention_4e_classe': concerne and not autorise,
    }


def r_r412_1_1(i):
    if min(i['nombre_de_passagers'],i['places_assises_certificat']) < 0: return None
    infraction = not i['dispositions_contraires_applicables'] and (i['nombre_de_passagers'] > i['places_assises_certificat'] or i['siège_occupé_par_plusieurs_personnes'])
    return {
        'classe_de_contravention': 4 if infraction else None,
        'réduction_de_points': 3 if infraction and i['est_conducteur'] else None,
    }


def r_r412_11(i):
    infraction = i['en_agglomération'] and i['transport_en_commun_quitte_arrêt_signalé'] and i['appréciation_ralentissement_nécessaire'] and not i['ralentissement_ou_arrêt_effectué']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_6(i):
    infraction = i['conducteur_non_en_état_d_exécuter_manoeuvres'] or i['mouvements_ou_champ_vision_réduits']
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_24(i):
    infraction = i['route_sens_unique_ou_plus_de_deux_voies'] and i['file_ininterrompue_toutes_voies'] and i['change_de_voie'] and not ((i['changement_pour_préparer_changement_de_direction'] and i['appréciation_entrave_minimale']) or i['cas_inter_files_R412_11_3'])
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_36(i):
    #  Le dernier alinéa est lu comme une prescription autonome.
    droit = i['infirme_fauteuil_roulant'] or i['pousse_cycle_cyclomoteur_motocyclette']
    return {
        'bord_gauche_requis': i['hors_agglomération'] and not (i['appréciation_compromet_sécurité'] or i['appréciation_circonstances_particulières'] or droit),
        'bord_droit_requis': droit,
    }


def r_r412_48(i):
    infraction = i['dès_chute_du_jour'] and i['hors_agglomération'] and not (i['cavalier'] or i['lanterne_allumée_visible_arrière'])
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r413_2(i):
    #  La pluie ne relève jamais une limite antérieure déjà plus basse.
    if i['classee_autoroute_recemment'] and i['vitesse_anterieure_km_h'] < 0: return None
    if not i['hors_agglomeration']:
        vitesse = 0
    elif i['est_autoroute']:
        normale = i['vitesse_anterieure_km_h'] if i['classee_autoroute_recemment'] else 130
        plafond_pluie = 110 if i['limite_normale_autoroute_130'] else 100
        vitesse = min(normale, plafond_pluie) if i['precipitations'] else normale
    elif i['deux_chaussees_separees']:
        vitesse = 100 if i['precipitations'] else 110
    else:
        vitesse = 90 if i['voie_relevee_90'] and not i['precipitations'] else 80
    return {
        'vitesse_maximale_km_h': Fraction(vitesse),
        'regle_applicable': i['hors_agglomeration'],
    }


def r_r414_14(i):
    infraction = i['depassement_effectue'] and i['depassement_interdit_par_decision_police']
    return {
        'infraction_depassement_decide': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r414_6(i):
    rail = i['vehicule_sur_voie_ferree_sur_chaussee'] and i['appréciation_intervalle_suffisant']
    droite_obligatoire = i['vehicule_signale_virage_gauche'] or (rail and not (i['sens_unique'] or i['moitie_gauche_libre']))
    a_gauche = i['effectue_depassement'] and i['depassement_par_la_gauche'] and droite_obligatoire
    a_droite = i['effectue_depassement'] and not i['depassement_par_la_gauche'] and not (i['vehicule_signale_virage_gauche'] or rail)
    infraction = a_gauche or a_droite
    return {
        'infraction_depassement_gauche_droite_obligatoire': a_gauche,
        'infraction_depassement_droite_sans_obligation': a_droite,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
    }


def r_r416_3(i):
    return {
        'infraction_avertisseur_interdit': i['usage_trompe_multitons_sirene_sifflet'],
        'classe_contravention': 2 if i['usage_trompe_multitons_sirene_sifflet'] else 0,
    }


def r_r416_13(i):
    if min(i['longueur_metres'],i['largeur_metres']) < 0: return None
    infraction = i['en_agglomeration'] and i['arret_ou_stationnement'] and i['vehicule_moteur_sans_remorque'] and i['longueur_metres'] <= 6 and i['largeur_metres'] <= 2 and not (i['feu_stationnement_allume'] and i['feu_du_cote_oppose_bord'])
    return {
        'infraction_feu_stationnement': infraction,
        'classe_contravention': 4 if infraction else 0,
    }


def r_r417_1(i):
    #  La dérogation de police ne porte ici que sur le côté de stationnement.
    place_irreguliere = (i['accotement_utilisable'] and not i['sur_accotement']) or (i['chaussee_double_sens'] and not i['cote_droit'] and not i['disposition_police_differente'])
    infraction = i['en_agglomeration'] and i['arret_ou_stationnement'] and place_irreguliere
    return {
        'infraction_placement_agglomeration': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r418_2(i):
    #  Le IV étend les trois interdictions aux dispositifs sans objet commercial.
    return {
        'interdiction_I': i['visible_depuis_voie'] and (i['indication_localite_avec_fleche_ou_distance'] or i['reproduit_signal_ou_presignalisation']),
        'interdiction_II': i['visible_depuis_voie'] and i['appréciation_confondable_signal_reglementaire'],
        'interdiction_III': any((i['forme_triangle_fond_blanc_ou_jaune'],i['forme_circulaire_fond_rouge_bleu_blanc'],i['forme_octogonal_fond_rouge'],i['forme_carre_fond_blanc_ou_jaune_pointe'])),
    }


def r_r422_2(i):
    obligation = i['conducteur'] and i['vehicule_lent'] and i['extremite_voie_reservee']
    return {
        'obligation_ceder_passage': obligation,
        'contravention_quatrieme_classe': obligation and not i['cede_passage'],
    }


def r_r431_1(i):
    #  L'immobilisation est projetée sur le véhicule concerné, faute d'entrée distinguant les deux-roues.
    concerne = i['vehicule_concerne'] and (i['conducteur'] or i['passager'])
    exemption = concerne and i['ceinture_portee'] and i['vehicule_recu_avec_ceinture']
    manquement = concerne and not exemption and not (i['porte_casque'] and i['casque_homologue'] and i['casque_attache'])
    conducteur_en_infraction = i['conducteur'] and manquement
    return {
        'exemption_ceinture': exemption,
        'manquement_casque': manquement,
        'contravention_quatrieme_classe': manquement,
        'immobilisation_possible': conducteur_en_infraction,
        'points_retires': 3 if conducteur_en_infraction else 0,
    }


def r_r433_2(i):
    if min(i['duree_autorisation_ans'],i['raccordement_km'],i['duree_declaration_ans']) < 0: return None
    return {
        'accord_prefets_manquant': i['multi_departements'] and not (i['reseau_defini_r433_2_1'] or i['accord_prefets_traversees']),
        'autorisation_duree_valide': 0 < i['duree_autorisation_ans'] <= 3,
        'declaration_raccordement_valide': i['declaration_ibis'] and i['reseau_defini_r433_2_1'] and i['raccordement_km'] <= 20,
        'declaration_duree_valide': i['declaration_ibis'] and 0 < i['duree_declaration_ans'] <= 3,
        'contravention_quatrieme_guidage': i['usager'] and i['non_respect_guidage'],
    }
