import calendar
import datetime
from fractions import Fraction


def r_l121_1(i):
    if not 0 <= i['appreciation_part_transferee'] <= 1:
        return None
    return {
        'part_amende_commettant': i['appreciation_part_transferee'] if i['conducteur_auteur_infraction'] and i['agit_en_qualite_de_prepose'] and i['commettant_cite_a_l_audience'] else Fraction(0),
        'responsabilite_penale_conducteur': i['conducteur_auteur_infraction'],
    }


def r_l130_8(i):
    return {
        'peut_rechercher_et_constater': i['agent_dgccrf'] and i['infraction_l317_5_l318_3_ou_l413_2'],
    }


def r_l130_10(i):
    if min(i['nombre_deputes_membres'],i['nombre_senateurs_membres']) < 0:
        return None
    return {
        'composition_parlementaire_conforme': i['nombre_deputes_membres'] == i['nombre_senateurs_membres'] == 2,
    }


def r_l211_1(i):
    # Une durée nulle représente l'absence de peine.
    if i['duree_interdiction_ans'] < 0:
        return None
    obligatoire = i['infraction_violence_ou_outrage_vise'] and i['personne_protegee_l211_1a'] and not i['appreciation_ecartement_motive']
    return {
        'peine_obligatoire': obligatoire,
        'duree_interdiction_conforme': 0 < i['duree_interdiction_ans'] <= 3 if obligatoire else 0 <= i['duree_interdiction_ans'] <= 3 if i['infraction_violence_ou_outrage_vise'] and i['personne_protegee_l211_1a'] else i['duree_interdiction_ans'] == 0,
    }


def r_l213_1_1(i):
    # La qualité de ressortissant est présupposée et le refus inclut la proportionnalité.
    return {
        'acces_partiel_etablissement_possible': i['pleinement_qualifie_origine'] and i['appréciation_differences_importantes'] and i['activite_distincte_autonome'] and not i['appréciation_refus_raisons_imperieuses'],
    }


def r_l221_5(i):
    if i['delai_median_jours'] < 0:
        return None
    return {
        'delai_median_conforme': i['delai_median_jours'] <= 45,
    }


def r_l223_9(i):
    # La proposition est ambiguë quant à son auteur. Le marqueur II la rattache au II.
    infraction = i['propose_designation_remuneree'] or i['accepte_designation_remuneree'] or i['donne_remuneration_designation'] or i['fait_ii_designation']
    aggravee = (i['accepte_designation_remuneree'] or i['fait_ii_designation']) and i['habituel_ou_diffusion_publique']
    return {
        'infraction': infraction,
        'aggravee_iii': aggravee,
        'emprisonnement_en_mois': 12 if aggravee else 6 if infraction else 0,
        'amende': Fraction(30000 if aggravee else 15000 if infraction else 0),
        'peines_complementaires_eligibles': infraction,
    }


def r_l225_6(i):
    return {
        'divulgation_interdite': i['divulgation_donnee_permis'] and not i['cas_225_3_a_5_prevu'],
    }


def r_l231_2(i):
    eligible = i['delit_fuite_a_l_occasion_conduite'] and i['personne_physique']
    return {
        'annulation_possible': eligible,
        'confiscation_possible': eligible and i['proprietaire_vehicule'],
    }


def r_l234_3(i):
    # L'extension est traitée comme subsidiaire au régime du premier alinéa.
    agent = i['officier_pj_gendarmerie_police'] or i['agent_pj_adjoint_sur_ordre']
    return {
        'depistage_1er_alinea': agent and (i['auteur_infraction_avec_suspension'] or i['implique_accident_dommage_corporel']),
        'depistage_extension': agent and i['accident_quelconque_ou_autre_infraction'] and not (i['auteur_infraction_avec_suspension'] or i['implique_accident_dommage_corporel']),
    }


def r_l237_4(i):
    # Faute du texte du renvoi, l'ivresse manifeste est prise comme critère du 1°.
    return {
        'articles_l234_13_a_l234_18_applicables': i['delit_l237_1'] and i['ivresse_manifeste'],
    }


def r_l245_1(i):
    if min(i['alcool_sang_g_l'],i['alcool_air_mg_l']) < 0:
        return None
    alcool = i['conduit_vehicule_wf'] and (i['alcool_sang_g_l'] >= Fraction(4,5) or i['alcool_air_mg_l'] >= Fraction(2,5))
    refus = i['refus_verification_alcool_wf']
    return {
        'delit_alcool_wf': alcool,
        'emprisonnement_ans': 3 if alcool else 0,
        'amende': Fraction(9000 if alcool else 0),
        'tig_jours_amende_encourus': alcool,
        'anti_demarrage_plafond_ans': 5 if alcool else 0,
        'delit_refus_wf': refus,
        'emprisonnement_refus_ans': 3 if refus else 0,
        'amende_refus': Fraction(9000 if refus else 0),
        'tig_jours_amende_refus': refus,
    }


def r_l326_9(i):
    # La sortie désigne la faculté du tribunal, indépendamment de la décision effective.
    return {
        'interdiction_prononcable': i['condamnation_honneur_probite'] and i['expert'],
    }


def r_l329_2(i):
    return {
        'operateur_soumis': any((i['operateur_pneumatiques'],i['operateur_agricole_forestier'],i['operateur_deux_trois_roues'],i['operateur_vehicule_moteur'],i['operateur_piece_equipement'],i['prestataire_societe_information'])),
    }


def r_l329_41(i):
    if i['frais_réels_d_exécution'] < 0:
        return None
    possible = i['retrait_non_effectué'] and i['nouvelle_injonction_sans_résultat']
    return {
        'procédure_d_office_possible': possible,
        'frais_à_la_charge_de_l_opérateur': i['frais_réels_d_exécution'] if possible and i['procédure_engagée'] else Fraction(0),
    }


def r_l330_1(i):
    return {
        'enregistrement_requis': i['pièce_exigée_pour_circulation_ou_disponibilité'],
        'identité_du_modificateur_enregistrée': i['pièce_exigée_pour_circulation_ou_disponibilité'] and i['modification_de_pièce_identifiée'],
    }


def r_l411_5_1(i):
    return {
        'pouvoir_de_police_régional_exercé': i['voirie_nationale_transférée_à_la_région'],
        'substitution_du_préfet_admise': i['voirie_nationale_transférée_à_la_région'] and i['président_région_n_a_pas_pourvu'] and i['mise_en_demeure_restée_sans_résultat'],
    }


def r_l417_1(i):
    if i['jours_consécutifs_au_même_point'] < 0:
        return None
    return {
        'mise_en_fourrière_possible': i['véhicule_stationné_sur_voie_publique'] and i['jours_consécutifs_au_même_point'] > 7,
    }


def r_l441_1(i):
    return {
        'application_écartée': i['territoire_saint_pierre_et_miquelon'] and i['article_de_la_série_411_1_à_411_5'],
    }


def r_a121_3(i):
    # La validation représente l'envoi complet. Pour la force majeure, les éléments saisis peuvent suffire.
    return {
        'effet_equivalent_lrar': i['envoi_dematerialise'] and i['transmission_validee'],
        'reference_permis_requise': i['envoi_dematerialise'] and i['cas_identite_conducteur'],
        'justificatif_requis': i['envoi_dematerialise'] and i['cas_force_majeure_ou_vol'],
        'certificat_numerise_requis': i['envoi_dematerialise'] and i['cas_immatricule_au_nom'],
        'accuse_presente': i['envoi_dematerialise'] and i['transmission_validee'],
    }


def r_r130_8(i):
    return {
        'peut_constater': i['exploitant_autoroute_ou_peage'] and i['agrement_et_assermentation'] and i['infraction_R419_1_ou_R419_2'],
    }


def r_r211_3(i):
    if i['age'] < 0:
        return None
    return {
        'apprentissage_autorise': i['age'] >= (15 if i['apprentissage_anticipe'] else 16) and i['livret_apprentissage'] and (i['demande_validee_par_prefet'] or (i['recepisse_categorie_B'] and i['recepisse_encore_valable'])) and i['surveillance_constante_directe'] and (i['enseignant_autorise'] or i['autorisation_temporaire_restrictive'] or i['accompagnateur_5_ans']) and i['vehicule_conforme_R317_25'],
    }


def r_r212_6(i):
    return {
        'brevet_BAFCRI_delivrable': i['bepecaser_ou_titre_equivalent'] and i['epreuve_ecrite_reglementation_reussie'] and i['epreuve_ecrite_accidentologie_reussie'] and i['epreuve_orale_reussie'],
    }


def r_d214_4(i):
    if min(i['seances_par_an'],i['membres_demandeurs'],i['membres_total']) < 0 or i['membres_demandeurs'] > i['membres_total']:
        return None
    return {
        'seances_minimum_respectees': i['seances_par_an'] >= 2,
        'convocation_admise': i['convocation_par_president'] or (0 < i['membres_total'] <= 2 * i['membres_demandeurs']),
    }


def r_r221_3_3(i):
    paiement = i['redevance_payee'] and i['paiement_dematerialise'] and i['paiement_avant_inscription']
    return {
        'inscription_admise': paiement or (i['usager_insertion_sociale'] and i['dispense_prevue_arrete']),
        'paiement_regulier': paiement,
        'redevance_conforme_passage_unique': not i['prestations_hors_passage_unique'],
    }


def r_r221_3_5(i):
    if i['duree_agrement_site_ans'] < 0:
        return None
    return {
        'agrement_site_conforme': i['agrement_site_delivre'] and i['duree_agrement_site_ans'] == 5 and i['demande_identite_statut'] and i['capacite_justifiee_cahier'],
        'retrait_agrement_site': i['agrement_site_delivre'] and (i['condition_delivrance_non_remplie'] or i['cessation_activite']),
        'refus_arret_possible': i['arret_exploitation_demande'] and i['arret_entraine_manquement_acces'],
        'renouvellement_a_temps': i['mois_avant_expiration_renouvellement'] >= 4,
        'exploitation_conforme_cahier': i['activite_conforme_cahier'],
    }


def r_r221_15(i):
    if i['puissance_kw'] < 0:
        return None
    return {
        'exemption_permis': i['moteur_electrique'] and i['puissance_kw'] <= 1,
    }


def r_r221_21(i):
    return {
        'chapitre_inapplicable': i['conducteur_militaire'] and i['brevet_militaire_correspondant'],
    }


def r_r222_4(i):
    return {
        'habilite_vehicule_defense': i['permis_valide'] and i['delivre_selon_articles_reconnaissance'] and i['categorie_couvre_vehicule_defense'],
        'cas_brevet_militaire': i['vehicule_hors_categories_defense'] or i['conduite_besoins_armees'],
    }


def r_r224_12(i):
    return {
        'examen_conforme': i['examen_medical_avant_expiration'],
        'communication_parquet_conforme': not (i['mesure_prefectorale_medicale'] and not i['decision_judiciaire_intervenue']) or i['arrete_communique_parquet_sans_delai'],
    }


def r_r224_6(i):
    # L'aide consciente suppose un acte de préparation ou de consommation visé au II.
    if min(i['duree_restriction_mois'],i['duree_suspension_ans'],i['duree_interdiction_ans']) < 0:
        return None
    infraction = i['arrete_restriction_antidemarrage'] and (i['conduit_sans_dispositif'] or i['dispositif_contourne'])
    aide = i['aide_sciemment']
    return {
        'restriction_dans_un_an': i['arrete_restriction_antidemarrage'] and 0 < i['duree_restriction_mois'] <= 12,
        'contravention_5e_classe_II': infraction,
        'facilitation_punissable': aide,
        'peines_complementaires_conformes': i['duree_suspension_ans'] <= 3 and i['duree_interdiction_ans'] <= 3 and (not i['sursis_suspension'] or i['duree_suspension_ans'] == 0),
        'reduction_points_permis': 6 if infraction or aide else 0,
    }


def r_r243_1(i):
    # L'homologation de l'appareil relève de la procédure. La facilitation peut porter sur la préparation.
    if min(i['alcool_dans_le_sang'],i['alcool_dans_l_air_expiré']) < 0:
        return None
    seuil_reduit = i['transport_en_commun'] or i['antidémarrage_imposé'] or i['permis_probatoire_ou_apprentissage']
    sang = Fraction(1,5) if seuil_reduit else Fraction(1,2)
    air = Fraction(1,10) if seuil_reduit else Fraction(1,4)
    return {
        'contravention_quatrième_classe': i['inférieur_seuils_L234_1'] and (i['alcool_dans_le_sang'] >= sang or i['alcool_dans_l_air_expiré'] >= air),
        'contravention_cinquième_classe': (i['interdiction_sans_éthylotest_prononcée'] or i['composition_pénale_4bis_validée'] or i['interdiction_contrôle_judiciaire']) and i['conduit_véhicule_équipé'] and (i['démarrage_par_tiers'] or i['dispositif_neutralisé_ou_détérioré'] or i['usage_empêchant_mesure']),
        'facilitation_punie': i['facilite_sciemment'],
    }


def r_r313_21(i):
    obligation = i['dépassement_chargement_m'] > Fraction(2,5) and i['nuit_ou_visibilité_insuffisante']
    infraction = obligation and not (i['signalisation_avant_présente'] and i['signalisation_arrière_présente'] and i['signalisation_conforme_0_40'])
    return {
        'obligation_signalisation_chargement': obligation,
        'infraction_signalisation_chargement': infraction,
        'contravention_troisième_classe': infraction,
        'immobilisation_possible': infraction,
    }


def r_r313_9(i):
    if i['feux_brouillard_arrière_présents'] < 0:
        return None
    obligation = i['véhicule_moteur_ou_remorque'] and not i['exclue_brouillard_arrière'] and i['mise_en_circulation'] >= datetime.date(1990,10,1)
    infraction = obligation and i['feux_brouillard_arrière_présents'] not in (1,2)
    return {
        'obligation_brouillard_arrière': obligation,
        'infraction_brouillard_arrière': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r315_1(i):
    # Un poids de remorque nul sert de valeur neutre.
    if min(i['poids_remorque_kg'],i['poids_tracteur_à_vide_kg']) < 0:
        return None
    exemptee = i['poids_remorque_kg'] > 0 and ((i['remorque_attelée_cycle_motorisé'] and i['poids_remorque_kg'] <= 80) or (not i['remorque_attelée_cycle_motorisé'] and i['remorque_unique'] and i['poids_remorque_kg'] <= 750 and 2 * i['poids_remorque_kg'] <= i['poids_tracteur_à_vide_kg']))
    obligation = i['véhicule_moteur_ou_remorque'] and not i['agricole_tp_ou_edpm'] and not exemptee
    infraction = obligation and not (i['deux_dispositifs_freinage_indépendants'] and i['action_rapide_puissante'] and not i['freinage_affecte_direction'] and i['surfaces_freinées_fixées_roues'])
    return {
        'remorque_exemptée': exemptee,
        'obligation_freinage': obligation,
        'infraction_freinage': infraction,
        'contravention_quatrième_classe': infraction and i['transport_en_commun_ou_plus_3_5t'],
        'contravention_troisième_classe': infraction and not i['transport_en_commun_ou_plus_3_5t'],
        'immobilisation_possible': infraction,
    }


def r_r317_16(i):
    return {
        'section_applicable': not i['edpm'] and (not i['vehicule_special_armees'] or i['appreciation_compatible_caracteristiques']),
    }


def r_r317_25(i):
    # L'absence réglementaire de rétroviseur intérieur dispense du rétroviseur complémentaire.
    soumis = i['apprentissage_vehicule'] and not i['apprentissage_anticipe_supervisee_encadree']
    equipement = soumis and not i['exclu_retroviseurs_double_commande']
    retros = equipement and not (i['retro_interieur_eleve'] and i['retro_ext_gauche_eleve'] and i['retro_ext_droit_eleve'] and i['retro_ext_droit_enseignant'] and (not i['retro_interieur_conducteur_regl'] or i['retro_interieur_enseignant']))
    commande = equipement and not i['dispositif_double_commande']
    panneau = soumis and not i['exclu_panneau_toit'] and not i['panneau_ou_inscriptions_presents']
    gilet = soumis and i['exclu_panneau_toit'] and not (i['gilet_eleve'] and (not i['enseignant_assis_arriere'] or i['gilet_enseignant']))
    suiveur = soumis and i['exclu_panneau_toit'] and ((i['suiveur_quatre_roues'] and not i['panneau_toit_suiveur']) or (i['suiveur_deux_trois_roues'] and not i['gilet_suiveur']))
    return {
        'apprentissage_soumis': soumis,
        'manquement_retroviseurs': retros,
        'manquement_double_commande': commande,
        'manquement_panneau': panneau,
        'manquement_gilet': gilet,
        'manquement_suiveur': suiveur,
        'infraction_apprentissage': retros or commande or panneau or gilet or suiveur or (soumis and i['arrete_non_respecte']),
    }


def r_r322_10(i):
    # Échéance au quantième correspondant, ramenée au dernier jour du mois si besoin.
    mois = i['jour_de_declaration'].month % 12 + 1
    an = i['jour_de_declaration'].year + (i['jour_de_declaration'].month == 12)
    fin = datetime.date(an, mois, min(i['jour_de_declaration'].day, calendar.monthrange(an, mois)[1])) if an <= 9999 else datetime.date.max
    return {
        'duplicata_delivrable': i['perte_vol_ou_deterioration'] and (not i['vehicule_controle_technique'] or i['preuve_de_conformite']),
        'circulation_autorisee': i['declaration_perte_ou_vol'] and i['jour_de_declaration'] <= i['jour_de_circulation'] <= fin,
    }


def r_r322_15(i):
    return {
        'demande_recevable': i['demande_du_titulaire'] and i['demande_electronique'],
    }


def r_r322_18(i):
    return {
        'opposition_levee': i['amendes_reglees'] or (i['reclamation_dans_delais'] and (not i['domicile_quitte_fichier'] or i['declaration_changement_adresse_envoyee'])),
    }


def r_r323_15(i):
    # La part est une fraction de l'activité tandis que supplement_pct est exprimé en points de pourcentage.
    if i['nombre_reseaux_rattaches'] < 0 or not 0 <= i['part_activite_vehicules_lourds'] <= 1 or i['supplement_pct_du_prix'] < 0:
        return None
    seuil = Fraction(35,100) if i['obstacle_manifeste_couverture'] and i['derogation_prefet'] else Fraction(1,10)
    return {
        'rattachement_unique_valide': i['nombre_reseaux_rattaches'] <= 1,
        'proportion_admise': i['part_activite_vehicules_lourds'] <= seuil,
        'supplement_conforme': i['supplement_pct_du_prix'] <= 2,
    }


def r_r323_25(i):
    # L'anniversaire d'un 29 février est ramené au dernier jour de février.
    def dans_l_annee(debut, fin):
        if fin < debut:
            return False
        if debut.year == 9999:
            return True
        an = debut.year + 1
        echeance = debut.replace(year=an, day=min(debut.day, calendar.monthrange(an, debut.month)[1]))
        return fin <= echeance
    soumis = (i['poids_superieur_3_5_tonnes'] and not i['exclus_323_23_24_26']) or i['tracteur_7_3'] or i['transport_marchandises_dangereuses']
    return {
        'soumis_controle_premier': soumis,
        'controle_premier_dans_delai': soumis and dans_l_annee(i['jour_premiere_immatriculation'],i['jour_controle']),
        'controle_annuel_dans_delai': soumis and i['jour_premiere_immatriculation'] <= i['jour_dernier_controle'] and dans_l_annee(i['jour_dernier_controle'],i['jour_prochain_controle']),
    }


def r_r325_6(i):
    if i['durée_fiche_jours'] < 0:
        return None
    return {
        'décision_régulière': i['infraction_contrôle_technique'] and i['présentation_au_contrôle_prescrite'],
        'fiche_provisoire_régulière': i['infraction_contrôle_technique'] and i['fiche_provisoire_établie'] and i['durée_fiche_jours'] == 7,
        'pièces_restituables': i['infraction_contrôle_technique'] and i['contrôle_satisfaisant'],
    }


def r_r325_16(i):
    return {
        'designation_fourriere_marquee': i['fourriere_designee'] and i['signe_distinctif_pose'],
        'etat_des_lieux_conforme': i['etat_sommaire_etabli'] and i['etat_etabli_avant_commencement'],
        'proces_verbal_complet': i['motifs_releves'] and i['retrait_certificat_mentionne'] and i['heure_appel_mentionnee'],
    }


def r_r325_48(i):
    # La prescription attend la fin du huitième jour. Les autres conditions éventuelles ne sont pas représentées.
    complete = not i['identité_propriétaire_connue'] or i['mise_en_demeure_avec_ar_jointe']
    delai_ouvert = i['identité_propriétaire_connue'] and i['mise_en_demeure_avec_ar_jointe'] and 0 <= i['jours_depuis_réception_mise_en_demeure'] <= 8
    return {
        'requête_complète': complete,
        'prescription_permise': complete and i['opj_a_vérifié_identité'] and (not i['identité_propriétaire_connue'] or i['jours_depuis_réception_mise_en_demeure'] > 8),
        'délai_de_retrait_ouvert': delai_ouvert,
    }


def r_r326_11(i):
    acquise = i['formation_nationale_suivie'] or ((i['formation_ue_ou_eee'] or i['expérience_ue_ou_eee']) and i['appréciation_objectifs_de_formation_acquis'])
    return {
        'qualification_acquise': acquise,
        'mention_sur_liste_régulière': i['qualification_inscrite_sur_liste'] == acquise,
    }


def r_r327_5(i):
    maintien = i['certificat_retiré_ou_interdiction'] and i['maintenu_en_circulation']
    return {
        'infraction_maintien_circulation': maintien,
        'infraction_assureur': i['assureur_cession_non_déclarée'],
        'infraction_professionnel': i['professionnel_non_déclaré'],
        'immobilisation_possible': maintien,
    }


def r_r329_9(i):
    return {
        'assistance_permise': i['appréciation_nécessité_assistance'],
    }


def r_r329_14(i):
    return {
        'récépissé_régulier': i['récépissé_remis'] and i['récépissé_mentionne_nature_quantité'],
    }


def r_r329_20(i):
    return {
        'sanction_régulière': i['mesure_ou_sanction_prononcée'] and i['opérateur_informé_des_griefs'] and i['décisions_envisagées_et_fondement_communiqués'],
        'recours_ouvert': i['mesure_l329_35_prononcée'],
    }


def r_r343_1(i):
    # La seconde sortie donne l'éligibilité propre à la fourrière.
    fourriere = i['cas_des_r343_2_a_4'] and not i['vehicule_maintien_ordre'] and not i['vehicule_militaire']
    return {
        'mesure_autorisee': i['cas_des_r343_2_a_4'] and not i['vehicule_maintien_ordre'] and (not i['mesure_fourriere'] or fourriere),
        'fourriere_autorisee': fourriere,
        'information_frais_acquereur': i['confiscation_prononcee'] and i['vehicule_immobilise_et_fourriere'],
    }


def r_r411_1(i):
    return {
        'mesure_maire_immediate': i['urgence_sinistre_ou_peril_imminent'] and i['appréciation_mesure_necessaire'],
    }


def r_r411_8_1(i):
    return {
        'communication_préalable_obligatoire': i['voie_classée_grande_circulation_ou_de_ses_voies'] and (i['projet_modifie_caractéristiques_géométriques_ou_mécaniques'] or i['dispositif_empiétant_chaussée']),
    }


def r_r411_19(i):
    # La conformité évaluée est celle du communiqué. L'information des maires n'est pas une entrée.
    if not 0 <= i['heure_transmission_heures'] < 24 or min(i['nombre_journaux_informes'],i['nombre_radios_tv_informees']) < 0:
        return None
    requis = not i['reduction_vitesse_ou_deviation_signalee']
    dans_delai = i['jours_avant_mise_en_oeuvre'] > 1 or (i['jours_avant_mise_en_oeuvre'] == 1 and i['heure_transmission_heures'] <= 19)
    infraction = i['contrevient_mesure_suspension_restriction'] or i['circule_sans_identification_l318_1']
    return {
        'communique_requis': requis,
        'communication_conforme': not requis or (dans_delai and i['nombre_journaux_informes'] >= 2 and i['nombre_radios_tv_informees'] >= 2),
        'contravention_4e_classe': infraction and i['categorie_m2_m3_n2_n3'],
        'contravention_3e_classe': infraction and i['categorie_m1_n1_l'],
        'immobilisation_possible': infraction,
    }


def r_r412_1(i):
    exemption = i['morphologie_inadaptée'] or i['certificat_exemption_valide'] or i['intervention_urgence_prioritaire'] or (i['est_conducteur'] and i['taxi_en_service']) or (i['en_agglomération'] and (i['service_public_arrêts_fréquents'] or i['livraison_porte_à_porte']))
    infraction = i['occupant_véhicule_à_moteur'] and i['siège_équipé_de_ceinture'] and not i['ceinture_portée_homologuée'] and not exemption
    return {
        'classe_de_contravention': 4 if infraction else None,
        'réduction_de_points': 3 if infraction and i['est_conducteur'] else None,
    }


def r_r412_17_1(i):
    infraction = i['véhicule_automatisé'] and any((i['appréciation_non_prêt_à_reprendre_la_main'],i['champ_ou_mouvement_réduits'],i['sommation_non_obtempérée'],i['indication_agent_non_respectée'],i['passage_véhicule_intérêt_général_non_facilité'],i['céder_passage_véhicule_prioritaire_non_fait']))
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r412_37(i):
    if i['passage_piéton_existe'] and i['distance_passage_piéton_mètres'] < 0:
        return None
    proche = i['passage_piéton_existe'] and i['distance_passage_piéton_mètres'] < 50
    return {
        'manquement_passage_piéton': not i['aire_piétonne_zone_rencontre'] and proche and i['traverse_hors_passage'],
        'traversée_par_prolongement_du_trottoir_requise': not i['aire_piétonne_zone_rencontre'] and i['intersection_sans_passage_piéton'] and not proche,
    }


def r_r412_49(i):
    infraction = (i['arrêt_ou_stationnement_animal'] and i['stationnement_gênant_dangereux_ou_contraire']) or i['s_éloigne_du_stationnement_sans_précautions']
    return {
        'infraction': infraction,
        'classe_de_contravention': 1 if infraction else None,
    }


def r_r413_14(i):
    # Le stage est une obligation lorsque prononcé parmi les peines encourues.
    if min(i['vitesse_relevée_km_h'],i['vitesse_maximale_autorisée_km_h']) < 0:
        return None
    exces = max(0,i['vitesse_relevée_km_h']-i['vitesse_maximale_autorisée_km_h'])
    infraction = i['véhicule_à_moteur'] and 0 < exces < 50
    complementaires = infraction and exces >= 30
    points = 4 if exces >= 40 else 3 if exces >= 30 else 2 if exces >= 20 else 1 if exces >= 5 else None
    return {
        'dépassement_km_h': exces,
        'infraction': infraction,
        'classe_de_contravention': (3 if exces < 20 and i['vitesse_maximale_autorisée_km_h'] > 50 else 4) if infraction else None,
        'peines_complementaires_encourues': complementaires,
        'stage_sensibilisation_obligatoire': complementaires,
        'suspension_permis_maximale_années': 3 if complementaires else None,
        'interdiction_conduite_maximale_années': 3 if complementaires else None,
        'réduction_de_points': points if infraction else None,
    }


def r_r414_16(i):
    serrage = i['appréciation_sur_le_point_d_etre_depasse'] and not i['serre_immediatement_droite']
    acceleration = i['appréciation_sur_le_point_d_etre_depasse'] and i['accelere']
    return {
        'infraction_serrage': serrage,
        'infraction_acceleration': acceleration,
        'classe_contravention': 4 if serrage or acceleration else 0,
        'points_retires_si_acceleration': 2 if acceleration else 0,
        'suspension_max_ans_si_acceleration': 3 if acceleration else 0,
    }


def r_r415_12(i):
    infraction = i['vehicule_interet_general_prioritaire_annonce'] and not i['cede_passage']
    return {
        'infraction_cession_interet_general': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r416_12(i):
    # Le premier régime couvre aussi les ensembles, sans entrée distincte.
    feux = i['arret_ou_stationnement_chaussee'] and not (i['feu_position_avant_allume'] and i['feu_rouge_arriere_allume'] and i['feu_plaque_allume'])
    grave = i['arret_ou_stationnement_chaussee'] and (i['de_nuit'] or i['appréciation_visibilite_insuffisante_jour']) and i['vehicule_a_moteur'] and i['lieu_sans_eclairage_public'] and not i['eclairage_allume'] and not i['signalisation_presente']
    return {
        'infraction_feux_arret': feux,
        'infraction_arret_sans_eclairage': grave,
        'classe_contravention': 4 if feux or grave else 0,
        'suspension_max_ans_si_infraction_arret_sans_eclairage': 3 if grave else 0,
        'points_retires_si_infraction_arret_sans_eclairage': 3 if grave else 0,
    }


def r_r417_5(i):
    infraction = i['arret_ou_stationnement'] and i['empiete_passage_pietons']
    return {
        'infraction_empietement_passage_pietons': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r417_9(i):
    infraction = i['arret_ou_stationnement'] and (i['appréciation_danger_usagers'] or (i['visibilite_insuffisante'] and i['pres_intersection_virage_sommet_passage_niveau']))
    return {
        'infraction_stationnement_dangereux': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 3 if infraction else 0,
    }


def r_r421_5(i):
    infraction = i['conducteur'] and (i['circule_bande_centrale'] or i['arrete_bande_centrale'] or i['stationne_bande_centrale'])
    return {
        'contravention_quatrieme_classe': infraction,
        'suspension_permis_max_ans': 3 if infraction else 0,
        'points_retires': 2 if infraction else 0,
        'fourriere_possible': i['stationne_bande_centrale'] and i['absent_ou_refuse_injonction'],
        'suspension_limitee_hors_activite': infraction and i['appreciation_limitation_suspension'],
    }


def r_r431_5(i):
    if min(i['nombre_passagers'],i['sieges_passagers_fixes']) < 0:
        return None
    irregulier = i['nombre_passagers'] > i['sieges_passagers_fixes']
    return {
        'transport_irregulier': irregulier,
        'contravention_deuxieme_classe': i['conducteur'] and irregulier,
    }


def r_r432_4(i):
    return {
        'exemption_r432_4': i['engin_service_hivernal'] and i['action_deneigement_sablage_salage'] and i['avertisseurs_speciaux'] and i['regle_visee_r432_4'] and not i['mise_en_danger'],
    }


def r_r433_11(i):
    # Le bilan est celui du plan obligatoire.
    if i['chiffre_affaires_millions_euros'] < 0:
        return None
    plan = i['chiffre_affaires_millions_euros'] > 5
    return {
        'obligation_plan_transport': plan,
        'contravention_quatrieme_plan_bilan': plan and ((i['plan_demande'] and not i['plan_transmis_dans_un_mois']) or (i['bilan_demande'] and not i['bilan_transmis'])),
        'contravention_cinquieme_mode': i['appreciation_alternative_viable'] and i['mise_en_demeure_sans_effet'] and not i['mode_non_routier_utilise'],
        'contravention_quatrieme_attestation': i['vehicule_concerne'] and not i['attestation_a_bord'],
    }
