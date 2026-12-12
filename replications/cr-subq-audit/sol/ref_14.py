import calendar
import datetime
from fractions import Fraction


def r_l130_3(i):
    return {
        "apj_commandement": i["corps_commandement"] and not i["opj_obtenu"],
        "apj_encadrement_application": i["corps_encadrement_application"] and i["dans_circonscription_ressort_cour_appel"],
    }


def r_l130_9(i):
    if i["duree_conservation_ans"] < 0:
        return None
    return {
        "constatation_fait_foi": i["appareil_homologue"] and i["infraction_liste_decret"],
        "duree_conservation_conforme": i["duree_conservation_ans"] <= 10,
        "effacement_demande_possible": i["points_recuperes"] or i["relaxe_definitive"],
        "lieu_infraction_seconde_constatation": i["vitesse_moyenne_excedee"],
        "installation_collectivite_possible": i["avis_favorable_prefet"] and i["consultation_cdsr"] and i["etude_accidentalite"],
    }


def r_l221_3(i):
    return {
        "obligation_premiers_secours_respectee": not i["candidat_permis_examen"] or (i["formation_premiers_secours_recue"] and i["assimilation_verifiee_examen"]),
    }


def r_l223_3(i):
    return {
        "information_avis_conforme": not i["avis_infraction_retrait"] or (i["informe_223_2"] and i["informe_traitement_automatise"] and i["informe_droit_acces"]),
        "information_forfaitaire_conforme": not i["procedure_forfaitaire_ou_composition"] or (i["informe_paiement_entraine_retrait"] and i["qualification_portee_connaissance"] and i["informe_traitement_automatise"] and i["informe_droit_acces"]),
        "notification_retrait_conforme": not i["retrait_effectif"] or i["envoi_lettre_simple"] or (i["envoi_voie_electronique"] and i["demande_voie_electronique"]),
    }


def r_l224_7(i):
    # « En réitération » vise l'usage de stupéfiants. L'entrée fusionne les deux
    # infractions, donc la réitération sert ici de condition pour le cas agrégé.
    return {
        "mesure_provisoire_conducteur": i["reiteration"] and i["infraction_suspension_ou_stupefiants"] and not i["classement_decide"],
        "mesure_provisoire_accompagnateur": i["accompagnateur_infraction_234_235"],
        "interdiction_provisoire_vehicules": i["infraction_236"],
    }


def r_l234_1(i):
    if min(i["alcool_sang_g_l"], i["alcool_air_mg_l"]) < 0:
        return None
    delit = (i["est_conducteur"] or i["est_accompagnateur_eleve"]) and (i["alcool_sang_g_l"] >= Fraction(4, 5) or i["alcool_air_mg_l"] >= Fraction(2, 5))
    return {
        "delit": delit,
        "emprisonnement_ans": 3 if delit else 0,
        "amende": Fraction(9000 if delit else 0),
        "immobilisation_prescrite": delit and i["appréciation_immobilisation"],
        "reduction_points_moitie": delit,
    }


def r_l234_5(i):
    possible = i["appareil_air_expire"] and i["appareil_fonctionnement_verifie"]
    return {
        "echantillon_conserve": i["analyse_medicale_biologique"],
        "second_controle_possible": possible,
        "second_controle_de_droit": i["appareil_air_expire"] and i["demande_interesse"],
    }


def r_l236_1(i):
    aggravations = sum((i["usage_stupefiants_analyse"] or i["refus_verification_stupefiants"], i["seuil_alcool_du_code_atteint"] or i["refus_verification_alcool"], i["permis_absent_ou_annule_suspendu_retenu"]))
    ans, euros = (0, 0)
    if i["manoeuvres_repetees_intentionnelles"]:
        if aggravations >= 2:
            ans, euros = 5, 75000
        elif aggravations or i["en_reunion"]:
            ans, euros = 3, 45000
        else:
            ans, euros = 2, 30000
    # Le forfait figure au I : on le limite ici au cas simple. Une autre
# lecture ferait jouer le forfait pour le même délit sous forme aggravée.
    forfait = i["manoeuvres_repetees_intentionnelles"] and not aggravations and not i["en_reunion"]
    return {
        "delit": i["manoeuvres_repetees_intentionnelles"],
        "emprisonnement_ans": ans,
        "amende": Fraction(euros),
        "montant_forfaitaire_base": Fraction(800 if forfait else 0),
        "montant_forfaitaire_minore": Fraction(640 if forfait else 0),
        "montant_forfaitaire_majore": Fraction(1600 if forfait else 0),
    }


def r_l317_3(i):
    delit = i["circulation_sans_plaque_exigee"] and i["declare_identite_autre"]
    return {
        "delit": delit,
        "emprisonnement_ans": 5 if delit else 0,
        "amende": Fraction(3750 if delit else 0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_limitee_hors_pro": delit and i["limitation_suspension_hors_pro"],
        "confiscation_encourue": delit,
        "reduction_points_moitie": delit,
    }


def r_l321_3(i):
    if min(i["duree_suspension_permis_ans"], i["duree_interdiction_activite_ans"]) < 0:
        return None
    applicable = i["personne_physique"] and i["infraction_l321_1"]
    return {
        "peines_complementaires_valides": applicable and i["duree_suspension_permis_ans"] <= 3 and i["duree_interdiction_activite_ans"] <= 5,
        "confiscation_encourue": applicable,
    }


def r_l324_1(i):
    exigible = i["circule"] and i["vehicule_terrestre_moteur_ou_remorque"] and not i["dommage_chemin_fer_ou_tramway"]
    return {
        "manquement_assurance": exigible and not (i["couvert_responsabilite_civile"] and i["assureur_agree"]),
        "couverture_exigible": exigible,
    }


def r_l327_1(i):
    if i["jours_avant_proposition"] < 0:
        return None
    obligation = i["assureur_tenu_indemniser"] and i["reparations_superieures_valeur"]
    return {
        "proposition_obligatoire": obligation,
        "manquement_delai_proposition": obligation and i["jours_avant_proposition"] > 15,
        "delai_reponse_proprietaire_jours": 30 if obligation else 0,
    }


def r_l329_6(i):
    return {
        "recours_à_personne_qualifiée_admis": i["agent_habilité_en_mission"] and i["personne_qualifiée_désignée"],
    }


def r_l329_13(i):
    debut = i["date_demande"]
    if i["date_limite_fixee"] < debut:
        return None
    # Deux mois calendaires, ramenés au dernier jour du mois si nécessaire.
    annee, mois = divmod(debut.year * 12 + debut.month + 1, 12)
    mois += 1
    borne = datetime.date(annee, mois, min(debut.day, calendar.monthrange(annee, mois)[1]))
    return {
        "delai_fixe_valide": i["appréciation_delai_raisonnable"] and i["date_limite_fixee"] <= borne,
    }


def r_l329_28(i):
    return {
        "communication_permise": i["finalite_conformite_securite"] and any((i["destinataire_douane"], i["destinataire_dgccrf"], i["destinataire_agriculture_art18"], i["destinataire_inspection_travail"], i["destinataire_anfr"], i["destinataire_ue_commission"])),
    }


def r_l329_49(i):
    if min(i["chiffre_d_affaires_moyen_trois_ans"], i["appréciation_amende"]) < 0:
        return None
    delit = i["activité_d_importation_ou_mise_sur_marché"] and (i["non_conformité_réception"] or i["non_conformité_éclairage_signalisation"])
    # Le plafond ordinaire subsiste si 10 % du chiffre d'affaires est inférieur.
    plafond = Fraction(1000000 if delit else 0)
    danger = delit and i["produits_dangereux"]
    return {
        "délit_mise_sur_marché_constitué": delit,
        "emprisonnement_mise_sur_marché_mois": 36 if delit else 0,
        "amende_plafond_mise_sur_marché": plafond,
        "plafond_amende_danger": max(plafond, i["chiffre_d_affaires_moyen_trois_ans"] / 10) if danger else Fraction(0),
    }


def r_l411_8(i):
    # « Même s'ils répondent » étend le pouvoir de refus aux véhicules
    # éligibles à la voie réservée, sans faire de cette éligibilité une condition.
    return {
        "réglementation_de_la_circulation_admise": i["réglementation_envisagée_sur_réseau_routier"] and i["raison_de_circulation_ou_environnement"],
        "refus_de_circulation_marchandises_admis": i["voie_réservée_à_des_usages"] and i["véhicule_marchandises_plus_de_3_5_tonnes"] and i["raison_de_sécurité_routière_ou_circulation"],
    }


def r_a121_2(i):
    return {
        "formulaire_officiel_requis": i["envoi_lettre_recommandee"],
        "reference_permis_requise": i["envoi_lettre_recommandee"] and i["cas_identite_conducteur"],
        "justificatif_requis": i["envoi_lettre_recommandee"] and i["cas_force_majeure_ou_vol"],
        "certificat_immatriculation_requis": i["envoi_lettre_recommandee"] and i["cas_immatricule_au_nom"],
    }


def r_r130_11(i):
    return {
        "font_foi": i["constatation_par_appareil_homologue"] and i["infraction_de_la_liste"],
    }


def r_r212_1(i):
    duree = i["duree_autorisation_ans"]
    temporaire = i["duree_temporaire_mois"]
    stagiaires = i["nombre_en_formation"]
    enseignants = i["enseignants_etp"]
    if min(duree, temporaire, stagiaires, enseignants) < 0:
        return None

    # « 20 % par excès » est compris comme un arrondi à l'entier supérieur.
    cinquieme = Fraction(enseignants) / 5
    plafond = -(-cinquieme.numerator // cinquieme.denominator)
    recevable = (
        i["preuve_nationalite"]
        and i["attestation_etablissement_legal_sans_interdiction"]
        and i["preuve_qualifications"]
        and (not i["activite_non_reglementee_dans_etat_origine"] or i["preuve_activite_exercee"])
    )
    # La signature ne représente que la permission par expiration des délais.
    # Pour une épreuve requise, l'entrée négative signifie que son délai a expiré.
    autorisation_tacite = (
        i["delai_decision_depasse"]
        or (i["epreuve_requise"] and not i["epreuve_organisee_dans_30_jours"])
    )
    return {
        "autorisation_enseigner_delivrable": i["conditions_arrete_remplies"] and 0 < duree <= 8,
        "duree_temporaire_conforme": temporaire == 12 and not i["renouvellement_demande"],
        "proportion_respectee": stagiaires <= plafond,
        "declaration_recevable": recevable,
        "prestation_permise": recevable and autorisation_tacite,
    }


def r_r221_11(i):
    if i["age"] < 0:
        return None
    # La signature ne distingue pas les cas du I de R. 221-10.
    illimite = i["categorie_amenagee_leger"] and i["invalidite_incurable_definitive"]
    periode = 0 if illimite else 1 if i["age"] >= 76 or (i["categorie_D_D1_D1E_DE"] and i["age"] >= 60) else 2 if i["age"] >= 60 else 5
    return {
        "periodicite_maximale_ans": periode,
        "validite_provisoire": i["avis_medical_avant_expiration"] and i["prefet_pas_statue"] and i["avis_aptitude_ou_restriction"] and i["restrictions_respectees"],
        "sans_limitation_duree": illimite,
    }


def r_r223_4_1(i):
    return {
        "organisme_formation_conforme": (i["etablissement_agree_L213_1"] or i["association_insertion_agreee_L213_7"]) and i["label_qualite_ou_equivalence"],
    }


def r_r224_4(i):
    return {
        "restitution_par_lrar": not i["mesure_suspension_decidee"],
        "notification_suspension_conforme": not i["mesure_suspension_decidee"] or i["notifiee_en_main_propre"] or i["notifiee_par_lrar"],
    }


def r_r225_3_1(i):
    return {
        "communication_procureur_antidemarrage_conforme": not i["delivrance_permis_restriction_antidemarrage"] or i["communiquee_procureur_sans_delai"],
    }


def r_r233_2(i):
    return {
        "immobilisation_possible": i["transport_en_commun"] and i["attestation_aménagement_absente"],
    }


def r_r234_5(i):
    conducteur = any((i["interdiction_sans_éthylotest_prononcée"], i["composition_pénale_4bis_validée"], i["interdiction_contrôle_judiciaire"], i["interdiction_peine_aménagée"])) and i["conduit_véhicule_équipé"] and any((i["démarrage_par_tiers"], i["dispositif_neutralisé_ou_détérioré"], i["usage_empêchant_mesure"]))
    # Les six points s'appliquent aux deux contraventions.
    return {
        "contravention_cinquième_classe": conducteur or i["facilite_sciemment"],
        "facilitation_punie": i["facilite_sciemment"],
        "réduction_points": 6 if conducteur or i["facilite_sciemment"] else 0,
    }


def r_r312_9(i):
    return {
        "section_applicable": not i["véhicule_des_armées"] or i["appréciation_compatibilité_technique"],
    }


def r_r312_12(i):
    if i["distance_entre_moteur_et_remorque_mètres"] < 0 or i["distance_brute_mètres"] < i["distance_entre_moteur_et_remorque_mètres"]:
        return None
    limite_nette = Fraction("15.65")
    limite_brute = Fraction("16.40")
    nette = i["distance_brute_mètres"] - i["distance_entre_moteur_et_remorque_mètres"]
    facteur = Fraction(6, 5)
    return {
        "respect_limite_1_conforme": not i["train_routier"] or nette <= limite_nette,
        "respect_limite_2_conforme": not i["train_routier"] or i["distance_brute_mètres"] <= limite_brute,
        "amende_cinquième_classe": i["train_routier"] and (nette > limite_nette * facteur or i["distance_brute_mètres"] > limite_brute * facteur),
    }


def r_r312_23(i):
    infraction = i["véhicule_citerne"] and not (i["conformité_construction_citerne"] and i["règles_remplissage_respectées"])
    return {
        "infraction_citerne": infraction,
        "sanction_troisième_classe": infraction,
    }


def r_r313_14(i):
    if i["poids_total_autorisé_t"] < 0:
        return None
    # Le seuil de poids vise les remorques. Faute de distinction, on applique
    # le seuil à la catégorie agrégée véhicule à moteur ou remorque. Le
    # masquage par une remorque légère ne figure pas dans la signature.
    obligation = i["véhicule_moteur_ou_remorque"] and i["poids_total_autorisé_t"] > Fraction(1, 2) and not (i["cyclomoteur"] or i["engin_déplacement_personnel_ou_cycle"])
    infraction = (obligation and not i["feux_indicateurs_présents"]) or ((i["véhicule_moteur_ou_remorque"] or i["cyclomoteur"] or i["engin_déplacement_personnel_ou_cycle"]) and i["feux_indicateurs_présents"] and not i["feux_indicateurs_conformes"])
    return {
        "obligation_feux_direction": obligation,
        "infraction_feux_direction": infraction,
        "contravention_troisième_classe": infraction and not i["engin_déplacement_personnel_ou_cycle"],
        "contravention_première_classe": infraction and i["engin_déplacement_personnel_ou_cycle"],
        "immobilisation_possible": infraction and i["nuit_ou_visibilité_insuffisante"],
    }


def r_r313_5(i):
    if i["largeur_m"] < 0 or i["feux_position_arrière"] < 0:
        return None
    # Aucun code de catégorie n'est fourni. Convention en ordre du texte :
    # 1 général, 2 deux-roues motorisé, 3 trois/quatre-roues, 4 side-car,
    # 5 EDPM/cycle, 6 remorque masquante, 7 agricole/TP, 8 exemption.
    categorie = i["catégorie"]
    if categorie in (2, 4):
        seuil = 1
    elif categorie in (3, 6):
        seuil = 2 if i["largeur_m"] > Fraction("1.30") else 1
    elif categorie == 5:
        seuil = int(i["nuit_ou_visibilité_insuffisante"])
    elif categorie == 8:
        seuil = 0
    else:
        seuil = 2
    infraction = i["feux_position_arrière"] < seuil
    return {
        "seuil_requis_feux_position_arrière": seuil,
        "infraction_position_arrière": infraction,
        "contravention_troisième_classe": infraction and categorie != 5,
        "contravention_première_classe": infraction and categorie == 5,
        "immobilisation_possible": infraction and i["nuit_ou_visibilité_insuffisante"],
    }


def r_r317_6_1(i):
    if i["ptac_tonnes"] < 0 or i["vitesse_max_construite_km_h"] < 0 or i["date_du_controle"] < i["date_premiere_mise_en_circulation"]:
        return None
    poids = i["ptac_tonnes"] <= 10 if i["transport_en_commun_personnes"] else Fraction(7, 2) < i["ptac_tonnes"] <= 12
    concerne = poids and i["emission_conforme_valeurs_limites"] and i["date_premiere_mise_en_circulation"] >= datetime.date(2001, 10, 1)
    return {
        "vehicule_concerne": concerne,
        "manquement_vitesse_2007": concerne and i["date_du_controle"] >= datetime.date(2007, 1, 1) and i["vitesse_max_construite_km_h"] > (100 if i["transport_en_commun_personnes"] else 90),
    }


def r_r317_18(i):
    if min(i["ptac_remorque_kg"], i["poids_vide_tracteur_kg"], i["nombre_remorques_tractees"], i["nombre_attelages_de_fortune"]) < 0:
        return None
    exemption = not i["remorque_de_motocyclette_ou_cyclo"] and i["remorque_un_essieu"] and i["ptac_remorque_kg"] <= 1500 and not (i["remorque_sans_timon_grume_ou_grande_longueur"] or i["semi_remorque"]) and i["attache_secondaire_presente"]
    obligation = not (i["remorque_de_motocyclette_ou_cyclo"] or exemption) and (i["ptac_remorque_kg"] > (1500 if i["remorque_agricole_ou_tp"] else 750) or 2 * i["ptac_remorque_kg"] > i["poids_vide_tracteur_kg"])
    freinage = obligation and not i["freinage_automatique_present"]
    attelage = not i["remorque_de_motocyclette_ou_cyclo"] and ((i["attache_ou_fortune_utilisee_apres_rupture"] and not (i["usage_depannage"] and i["appreciation_allure_tres_moderee"])) or (i["attache_secondaire_ou_fortune_presente"] and not i["appreciation_visible_jour_nuit"]) or (i["nombre_remorques_tractees"] > 1 and i["nombre_attelages_de_fortune"] > 1))
    return {
        "exemption_attache_secondaire": exemption,
        "obligation_freinage": obligation,
        "manquement_freinage": freinage,
        "manquement_attelage": attelage,
        "infraction_remorque": freinage or attelage,
    }


def r_r321_15(i):
    if i["remorque_agricole_attelee"] and i["ptac_remorque_t"] < 0:
        return None
    exemption = i["remorque_agricole_attelee"] and (i["bandages_pleins"] or i["ptac_remorque_t"] < Fraction(3, 2))
    requise = not any((i["reception_ce"], i["vehicule_collection"], i["edpm"], i["diplomatique"], exemption))
    return {
        "exemption_remorque_agricole": exemption,
        "reception_nationale_requise": requise,
        "reception_par_type_admise": requise and (not i["vehicule_hors_ue"] or i["representant_accredite"]),
    }


def r_r322_8(i):
    def mois_suivant(jour):
        annee, mois = divmod(jour.year * 12 + jour.month, 12)
        mois += 1
        return datetime.date(annee, mois, min(jour.day, calendar.monthrange(annee, mois)[1]))
    if not i["transformation_realisee"]:
        return {"validite_certificat_maintenue": True, "circulation_provisoire_possible": False, "infraction_transformation": False}
    if i["jour_du_constat"] < i["jour_transformation"] or (i["declaration_transformation_electronique"] and i["jour_declaration_transformation"] < i["jour_transformation"]):
        return None
    declare = i["declaration_transformation_electronique"] and i["jour_declaration_transformation"] <= i["jour_du_constat"]
    echeance = mois_suivant(i["jour_transformation"])
    a_temps = declare and i["jour_declaration_transformation"] <= echeance
    # Le certificat provisoire est supposé disponible. Sa période court dès le dépôt.
    return {
        "validite_certificat_maintenue": a_temps or (not declare and i["jour_du_constat"] <= echeance),
        "circulation_provisoire_possible": declare and i["jour_du_constat"] <= mois_suivant(i["jour_declaration_transformation"]),
        "infraction_transformation": (declare and not a_temps) or (not declare and i["jour_du_constat"] > echeance),
    }


def r_r323_14(i):
    if i["duree_suspension_mois"] < 0:
        return None
    # Les deux entrées décrivent les manquements pouvant motiver une sanction.
    sanction = (i["conditions_non_respectees"] or i["manquements_constates"]) and i["representant_entendu"]
    return {
        "demande_recevable": i["identite_demandeur_et_statut"] and i["categories_controles_indiquees"] and i["rattachement_precis"] and i["engagement_cahier_des_charges"] and i["avis_reseau_ou_organisme_recu"],
        "retrait_suspension_possible": sanction,
        "amende_possible": sanction,
        "plafond_amende_agrement": Fraction(1500 if sanction else 0),
        "suspension_urgence_valide": i["urgence"] and 0 < i["duree_suspension_mois"] <= 2,
    }


def r_d325_24_1(i):
    if i["duree_agrement_ans"] < 0:
        return None
    return {
        "descriptif_separation_complet": i["separation_administrative"] and i["separation_technique"] and i["separation_financiere"],
        "duree_agrement_conforme": 0 < i["duree_agrement_ans"] <= 2,
    }


def r_r325_19(i):
    return {
        "designation_gardien_conforme": i["autorite_publique_unique"] and i["gardien_sur_liste_agreee_prefet"],
    }


def r_r325_25(i):
    return {
        "registre_incomplet": not i["entrees_sorties_enregistrees"],
    }


def r_r325_39(i):
    return {
        "information_régulière": not i["mainlevée_ou_refus_pour_documents"] or (i["préfet_informé"] and i["appréciation_information_sans_délai"] and i["date_d_effet_précisée"]),
    }


def r_r325_52(i):
    return {
        "demande_onf_régulière": i["forêt_régime_forestier"] and i["agent_onf_assermenté"] and i["demande_onf_concurrente_ou_au_nom_du_maître"],
    }


def r_r326_12(i):
    if i["mois_écoulés_depuis_demande"] < 0:
        return None
    # Un mois entier écoulé signifie que le délai est arrivé à son terme.
    return {
        "vérification_annuelle_régulière": i["inscription_temporaire_l326_4"] or i["vérifié_annuellement"],
        "suspension_permise": i["expert_ne_remplit_plus_conditions"] and not i["régularisation_faite"] and i["mois_écoulés_depuis_demande"] >= 1,
    }


def r_r327_3(i):
    if i["mois_depuis_rapport"] < 0:
        return None
    return {
        "information_régulière": i["information_l327_5_électronique"],
        "liste_réparations_régulière": not i["véhicule_réparable"] or i["réparations_listées"],
        "levée_après_rapport": i["expert_qualifié_r326_17"] and i["réparations_sécurité_attestées"] and i["mois_depuis_rapport"] <= 6,
    }


def r_r329_13(i):
    return {
        "scellés_réguliers": i["échantillon_scellé"] and i["étiquette_numéro_date_heure_lieu"] and i["étiquette_mentions_r329_11_sauf_3"],
    }


def r_r329_22(i):
    return {
        "coût_imputable": i["non_conformité_établie"] and i["appréciation_coût_de_nature_listée"],
    }


def r_r342_3(i):
    return {
        "signature_ministre_outre_mer": i["arrete_article_liste_signature"],
        "avis_ministre_outre_mer_requis": i["arrete_article_liste_avis"],
    }


def r_r344_3(i):
    motif = i["ivresse_presumee"] or i["permis_absent"] or i["infraction_conditions_travail_ou_documents"]
    danger = i["appréciation_danger_important"] and (i["mauvais_etat_ou_equipement_non_conforme"] or i["depassement_poids_ou_essieu_pourcent"] > 5)
    return {
        "immobilisation_possible": motif or danger or any((i["transport_exceptionnel_sans_document"], i["vehicule_deteriore_route"], i["infraction_matieres_dangereuses_restrictions"], i["infraction_organes_moteurs"], i["infraction_manoeuvres_visibilite"], i["infraction_autorisation_mise_circulation"], i["infraction_assurance"], i["infraction_cyclomoteur_casque"], i["infraction_visite_technique"], i["infraction_arret_stationnement"] and i["refus_faire_cesser_malgre_injonction"])),
        "motif_1_2_10": motif,
        "motif_13_visite_technique": i["infraction_visite_technique"],
    }


def r_r411_24(i):
    possible = i["infraction_environnement_l362"] or i["mesure_cgct_l2213_4_ou_l2215_3"]
    return {
        "immobilisation_possible": possible,
        "fourriere_possible": possible,
    }


def r_r411_30(i):
    return {
        "priorite_applicable": i["priorite_accordee"] and i["signalisation_conforme_arrete"],
        "contravention_4e_classe": i["restriction_epreuve_non_respectee"],
    }


def r_r412_11_3(i):
    if min(i["vitesse_maximale_fixée_km_h"], i["largeur_véhicule_en_mètres"], i["vitesse_inter_files_km_h"]) < 0:
        return None
    # La vitesse fournie représente la limite de droit commun, avant abaissement local.
    conforme = (
        i["route_à_deux_chaussées_avec_deux_voies"] and i["vitesse_maximale_fixée_km_h"] >= 70 and i["files_ininterrompues_toutes_voies"] and i["véhicule_l3e_ou_l5e"] and i["largeur_véhicule_en_mètres"] <= 1
        and i["sur_deux_voies_les_plus_à_gauche"] and i["appréciation_espacement_latéral_suffisant"] and not i["voie_en_travaux_ou_couverte_neige_verglas"] and i["avertissement_donné"]
        and i["vitesse_inter_files_km_h"] <= (30 if i["une_file_à_l_arrêt"] else 50) and not (i["dépassement_d_un_autre_inter_files"] or i["reprise_de_place_non_conforme"])
    )
    infraction = i["circule_en_inter_files"] and not conforme
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "réduction_de_points": 3 if infraction else None,
    }


def r_r412_33(i):
    return {
        "engagement_permis": i["feu_vert"] and not (i["appréciation_risque_immobilisation_bloquante"] or i["transport_exceptionnel_engagé_voies_transversales"]),
        "priorité_au_transport_exceptionnel": i["transport_exceptionnel_engagé_voies_transversales"],
    }


def r_r412_43_1(i):
    if i["vitesse_maximale_autorisée_km_h"] < 0:
        return None
    if i["en_agglomération"]:
        ordinaire = (i["sur_bande_ou_piste_cyclable"] and (not i["piste_cyclable_de_part_et_d_autre"] or i["roule_sur_piste_ouverte_à_droite"])) if i["bande_ou_piste_cyclable_disponible"] else (i["aire_piétonne_conditions_remplies"] or i["accotement_revêtu"] or (i["vitesse_maximale_autorisée_km_h"] <= 50 and not i["roule_de_front"]))
    else:
        ordinaire = i["voie_verte_ou_piste_cyclable"]
    # Les entrées d'autorisation décrivent la voie effectivement empruntée.
    derogation = i["autorisation_III_3_décidée"] and i["appréciation_état_profil_trafic_permettent"] and i["vitesse_maximale_autorisée_km_h"] <= 80
    circulation = i["circule_sur_section_interdite_III_1"] or not (ordinaire or derogation or i["trottoir_autorisé_III_2"])
    trottoir = i["trottoir_autorisé_III_2"] and not i["allure_du_pas_sans_gêne"]
    casque = derogation and (not i["casque_attaché_porté"] or (i["accompagnant_adulte_avec_autorité"] and i["mineur_conducteur_sans_casque"]))
    equipements = derogation and not (i["gilet_ou_équipement_rétro_réfléchissant"] and i["éclairage_complémentaire_conforme"] and i["feux_de_position_allumés"])
    return {
        "infraction_circulation": circulation,
        "infraction_trottoir": trottoir,
        "infraction_casque": casque,
        "infraction_équipements": equipements,
        "classe_circulation": 4 if circulation else None,
        "classe_trottoir": 2 if trottoir else None,
        "classe_équipements": 2 if equipements else None,
        "classe_casque": 4 if casque else None,
    }


def r_r415_13(i):
    return {
        "priorite_du_livre_applicable": i["aux_intersection"] and i["chaussee_voies_reservees"] and i["conducteur_circule_ou_aborde_chaussee"],
    }


def r_r415_9(i):
    infraction = i["debouche_depuis_acces_particulier"] and i["vehicule_autre_present"] and not i["cede_passage"]
    return {
        "infraction_cession_debouche": infraction,
        "classe_contravention": 4 if infraction else 0,
        "suspension_max_ans_si_infraction": 3 if infraction else 0,
        "points_retires_si_infraction": 4 if infraction else 0,
    }


def r_r416_8(i):
    croisement = i["feux_croisement_allumes"] and not (i["plage_eclairante_a_moins_400mm"] or i["feux_position_allumes"])
    brouillard = i["feux_brouillard_allumes"] and not i["feux_position_allumes"]
    return {
        "infraction_position_avec_croisement": croisement,
        "infraction_position_avec_brouillard": brouillard,
        "classe_contravention": 4 if croisement or brouillard else 0,
    }


def r_r417_10(i):
    genant = any((
        i["sur_trottoir_motocyclette_tricycle_cyclomoteur"], i["emplacement_reserve_transport_public_taxi_autopartage_service"] and not i["horaires_arrete_autorisent_stationnement"], i["entre_bord_et_ligne_continue"] and i["passage_impossible_sans_franchir_ligne"], i["empeche_acces_ou_degagement_vehicule"],
        i["sur_pont_tunnel_passage_inferieur"] and not i["dispositions_police_pont_contraires"], i["sur_bande_arret_urgence"] and not i["necessite_absolue_bande_arret"], i["voie_designee_arrete"],
        i["devant_entree_carrossable_riverain"], i["double_file"] and not i["usager_double_file_exempte"], i["devant_recharge_vehicule_electrique"], i["emplacement_livraison"] and not i["horaires_livraison_autorisent"],
        i["zone_rencontre"] and not i["emplacement_amenage_zone_rencontre"], i["aire_pietonne"] and not i["usager_exempte_aire_pietonne_emplacement_amenage"], i["au_dessus_acces_installation_souterraine"],
    ))
    return {
        "stationnement_genant": genant,
        "classe_contravention": 2 if genant else 0,
    }


def r_r432_2(i):
    return {
        "exemption_applicable": i["vehicule_facilites_passage"] and i["avertisseurs_speciaux"] and i["appreciation_urgence_mission"] and not i["mise_en_danger"] and i["regle_concernee_r432_2"],
    }


def r_r433_4(i):
    interdit = i["transport_exceptionnel"] and ((i["dans_plage_weekend"] and not i["derogation_prefet"]) or any((i["periode_interdite_arrete_annuel"], i["barriere_degel_fermee"], i["neige_verglas"], i["visibilite_insuffisante"])))
    infraction = i["conducteur"] and interdit
    return {
        "interdiction_active": interdit,
        "contravention_quatrieme_classe": infraction,
        "immobilisation_possible": infraction,
    }


def r_r435_3(i):
    if i["longueur_m"] < 0:
        return None
    regime = i["ensemble_forain_attraction"] and i["depasse_limite_longueur"] and i["longueur_m"] <= 30
    return {
        "regime_particulier_r435_3": regime,
        "contravention_quatrieme_classe": regime and (not i["elements_respectent_limites"] or i["non_respect_regles_arrete"]),
    }
