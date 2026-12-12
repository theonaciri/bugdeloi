import calendar
import datetime
from fractions import Fraction


def r_l130_4(i):
    # Le booléen d'agrément est vrai aussi si aucun agrément n'est requis.
    return {
        "competence_constat": i["categorie_agent_listee"] and i["contravention_reglementaire_routiere"] and i["contravention_dans_liste_decret"] and i["agrement_requis_obtenu"],
    }


def r_l212_3(i):
    if i["suspension_en_mois"] < 0:
        return None
    suspension = i["urgence_faits_passibles"] and i["observations_presentees"] and 0 < i["suspension_en_mois"] <= 6
    return {
        "autorisation_prend_fin": not i["conditions_212_2_remplies"],
        "suspension_reguliere": suspension,
        "suspension_cesse": i["suspension_en_mois"] > 0 and i["suspension_judiciaire_statue"],
    }


def r_l213_6(i):
    delit = (i["exploite_etablissement"] and (not i["agrement_obtenu"] or i["suspension_provisoire_violee"])) or i["emploie_non_titulaire"]
    # Le montant de la personne morale est régi par un article seulement cité.
    amende = Fraction(15000 if delit else 0)
    return {
        "infraction": delit,
        "emprisonnement_en_mois": 12 if delit and not i["personne_morale"] else 0,
        "amende": amende,
        "peines_complementaires_personne_physique": delit and not i["personne_morale"],
        "peines_complementaires_personne_morale": delit and i["personne_morale"],
    }


def r_l224_2(i):
    if min(i["heures_depuis_retention"], i["duree_suspension_demandee_mois"]) < 0:
        return None
    motif_ia = any((i["ia_1_alcool_ou_refus"], i["ia_2_stupefiants_ou_refus"], i["ia_3_retenue_substances"]))
    motif_i = any((i["i_3_vitesse_40_appareil"], i["i_4_accident_et_infraction_pv"], i["i_5_telephone_simultane"], i["i_6_refus_obtemperer"], i["i_7_infraction_l236"]))
    delai = 120 if i["verifications_234_4_a_6_ou_235_2"] else 72
    plafond = 12 if any((i["ia_1_alcool_ou_refus"], i["ia_2_stupefiants_ou_refus"], i["accident_mort_ou_dommage"], i["refus_obtemperer_233_1_1"])) else 6
    # Le doublement renvoie expressément au I, distinct du I A.
    if motif_i and i["transport_personnes_professionnel"]:
        plafond *= 2
    reguliere = (motif_ia or motif_i) and i["heures_depuis_retention"] <= delai and 0 < i["duree_suspension_demandee_mois"] <= plafond
    return {
        "suspension_reguliere": reguliere,
        "permis_restitue": not i["decision_suspension_prise"] and i["heures_depuis_retention"] >= delai,
        "delai_decision_heures": delai,
    }


def r_l236_3(i):
    # Pour la libre disposition, l'entrée de procédure couvre le cas où aucun
    # propriétaire connu ou revendiquant n'avait à être entendu.
    confiscation = i["delit_l236_1_ou_l236_2"] and not i["decision_motivee_ne_pas_confisquer"] and (i["condamne_proprietaire"] or (i["condamne_libre_disposition"] and i["proprietaire_tiers_mis_en_mesure"] and not i["proprietaire_tiers_de_bonne_foi"]))
    return {
        "confiscation_obligatoire": confiscation,
        "suspension_plafond_ans": 3 if i["delit_l236_1_ou_l236_2"] else 0,
        "annulation_permis_plafond_ans": 3 if i["delit_l236_1_ou_l236_2"] else 0,
        "interdiction_vehicules_plafond_ans": 5 if i["delit_l236_1_ou_l236_2"] else 0,
        "tig_jours_amende_encourus": i["delit_l236_1_ou_l236_2"],
        "stage_securite_routiere_encourue": i["delit_l236_1_ou_l236_2"],
        "immobilisation_prescrite": i["delit_l236_1_ou_l236_2"] and i["appréciation_immobilisation"],
    }


def r_l317_7(i):
    applicable = i["personne_physique"] and i["delit_l317_5"]
    return {
        "suspension_plafond_ans": 3 if applicable else 0,
        "confiscation_vehicule_possible": applicable and i["dispositif_place_sur_vehicule"],
        "interdiction_activite_plafond_ans": 5 if applicable else 0,
        "confiscation_dispositif_de_plein_droit": i["delit_l317_5"],
    }


def r_l322_1_1(i):
    designe = i["proprietaire_personne_physique"] and not i["titulaire_permis_categorie"] and i["designation_faite"]
    return {
        "certificat_au_nom_proprietaire": i["proprietaire_personne_physique"] and i["titulaire_permis_categorie"],
        "certificat_au_nom_designe": designe,
        "proprietaire_inscrit_en_plus": designe,
    }


def r_l325_2(i):
    ouverture = i["cas_fourriere_l325_1"] and ((i["agent_tenue_gendarmerie_habilite"] and i["prescription_opj"]) or (i["agent_municipal_habilite"] and i["prescription_apj_chef"]))
    return {
        "ouverture_conduite_autorisee": ouverture,
        "mise_en_fourriere_par_police_municipale": i["cas_fourriere_l325_1"] and i["prescription_apj_chef"],
        "garantie_assureur_tiers": ouverture and i["dommage_tiers_couvert_contrat"],
    }


def r_l329_5(i):
    return {
        "habilitation_à_constater": i["agent_commissionné_et_assermenté"] and (i["infraction_de_conformité_produits"] or i["infraction_faux_escroquerie_ou_tromperie"]),
    }


def r_l329_26(i):
    return {
        "identite_d_emprunt_autorisee": i["vente_internet"] and i["agent_habilite"] and i["controle_conformite"],
    }


def r_l329_35(i):
    if i["montant_amende_par_produit"] < 0:
        return None
    mesure = i["procedure_contradictoire"] and any((i["mesure_avertissement"], i["mesure_mise_en_conformite"], i["mesure_rappel"], i["mesure_suspension"], i["mesure_retrait"], i["mesure_interdiction"], i["mesure_destruction_risque_grave"]))
    amende = i["manquement_mise_disposition"] and 0 < i["montant_amende_par_produit"] <= 1000000
    return {
        "mesure_prononcable": mesure,
        "amende_administrative_valide": amende,
        "information_autorites_requise": mesure or amende,
    }


def r_l411_3(i):
    return {
        "substitution_du_représentant_de_l_état_admise": i["president_n_a_pas_pourvu"] and i["mise_en_demeure_restée_sans_résultat"],
    }


def r_l413_1(i):
    delit = i["conducteur_de_véhicule_à_moteur"] and i["dépassement_de_vitesse_km_h"] >= 50
    forfait = 600 if i["majoration_émise"] else 250 if i["paiement_dans_le_délai_minoré"] else 300
    return {
        "délit_excès_de_vitesse_constitué": delit,
        "emprisonnement_excès_mois": 3 if delit else 0,
        "amende_excès_de_vitesse": Fraction(3750 if delit else 0),
        "confiscation_obligatoire": delit and i["propriétaire_du_véhicule"] and i["récidive"] and not i["décision_motivée_de_ne_pas_confisquer"],
        "montant_amende_forfaitaire_vitesse": Fraction(forfait if delit else 0),
    }


def r_r121_6(i):
    return {
        "redevable_pécuniaire_de_l_amende": i["titulaire_du_certificat_d_immatriculation"] and i["infraction_de_la_liste_r121_6"],
    }


def r_r211_5(i):
    if i["rendez_vous_pedagogiques_tenus"] < 0:
        return None
    initiale = (i["theorique_generale_reussie"] or i["permis_obtenu_depuis_5_ans_au_plus"]) and i["evaluation_enseignant_reussie"]
    accompagnee = i["accompagnateur_b_5_ans"] and i["surveillance_constante_directe"] and i["rendez_vous_pedagogiques_tenus"] >= 3 and i["distance_et_duree_minimales_atteintes"]
    return {
        "apprentissage_anticipe_possible": not i["permis_annule_ou_invalide"],
        "formation_initiale_validee": initiale,
        "conduite_accompagnee_conforme": accompagnee,
        "apprentissage_anticipe_conforme": not i["permis_annule_ou_invalide"] and initiale and accompagnee,
    }


def r_r213_2(i):
    if i["age_exploitant"] < 0:
        return None
    commun = not (i["condamnation_motif_R212_4"] or i["retrait_agrement_3_ans"]) and i["appréciation_garanties_minimales"]
    # Pour les établissements formant des enseignants, les deux entrées
    # concernant le directeur doivent être vraies. L'interface ne précise pas
    # le type d'établissement, donc elles représentent ici les exigences applicables.
    return {
        "agrement_enseignement_delivrable": commun and i["age_exploitant"] >= 23 and any((i["diplome_gestion_niveau5"], i["certificat_qualification_services_automobile"], i["qualification_R213_2_1"])) and i["enseignants_qualifies"] and i["directeur_bafm_ou_fmesr"] and i["directeur_dans_un_seul_etablissement"],
        "agrement_stages_delivrable": commun and i["age_exploitant"] >= 25 and i["formation_gestion_initiale"] and i["animateurs_qualifies"],
    }


def r_r221_18(i):
    return {
        "amende_5e_classe": i["organisation_en_violation_R221_16"] or i["dirigeant_licence_non_conforme_R221_17"],
    }


def r_r222_6(i):
    return {
        "brevet_delivrable": i["personnel_militaire"] and i["epreuves_code_reussies"] and i["epreuves_defense_reussies"],
    }


def r_r223_4(i):
    if i["points_retires"] < 0:
        return None
    obligation = i["infraction_probatoire_retrait"] and i["points_retires"] >= 3
    notification, evaluation = i["date_notification"], i["date_evaluation"]
    indetermine = obligation and (notification is None or evaluation is None)
    infraction = False
    if obligation and not indetermine:
        if evaluation < notification:
            return None
        annee, mois = divmod(notification.year * 12 + notification.month + 3, 12)
        mois += 1
        echeance = datetime.date(annee, mois, min(notification.day, calendar.monthrange(annee, mois)[1]))
        # Sans date de formation, « suivie » signifie suivie dans le délai.
        infraction = not i["formation_suivie"] and evaluation > echeance
    return {
        "lrar_formation_obligatoire": obligation,
        "delai_formation_indetermine": indetermine,
        "non_formation_sanctionnee": infraction,
        "suspension_maximale_mois": 36 if infraction else None,
        "amende_classe": 4 if infraction else None,
    }


def r_r224_20(i):
    if min(i["annees_detention_permis"], i["mois_depuis_autorisation_sollicitation"]) < 0:
        return None
    conditions = i["perte_validite_L223_1"] or i["annulation_apres_condamnation"]
    dispense = i["annees_detention_permis"] >= 3 and i["interdiction_inferieure_1_an"] and i["mois_depuis_autorisation_sollicitation"] < 9
    return {
        "conditions_D221_3_requises": conditions,
        "epreuve_pratique_ou_formation_requise": conditions and not dispense,
    }


def r_r226_4(i):
    if i["mois_depuis_decision"] < 0:
        return None
    return {
        "appel_recevable": i["decision_prefectorale_restrictive"] and i["demande_appel"],
        "nouveau_controle_possible": i["decision_prefectorale_restrictive"] and i["decision_apres_avis_appel"] and i["mois_depuis_decision"] >= 6,
    }


def r_r235_1(i):
    return {
        "épreuve_conforme": not i["épreuve_dépistage_après_accident"] or i["appréciation_délai_le_plus_court"],
    }


def r_r235_6(i):
    requis = i["prélèvement_salivaire_fait"] and i["réponse_réserve_positive"]
    return {
        "prélèvement_salivaire_régulier": i["prélèvement_salivaire_fait"] and i["opj_gendarmerie_ou_police_compétent"],
        "prélèvement_sanguin_requis": requis,
        "prélèvement_sanguin_régulier": i["prélèvement_sanguin_fait"] and i["prélèvement_sanguin_par_professionnel"] and i["opj_assiste"] and (not requis or i["appréciation_plus_court_délai"]),
        "examen_clinique_régulier": i["prélèvement_sanguin_fait"] and i["examen_clinique_fait_par_médecin_ou_étudiant"],
    }


def r_r312_6(i):
    if min(i["distance_essieux_m"], i["charge_essieu_groupe"], i["distance_deux_essieux_m"], i["charge_essieu_moteur"], i["charge_groupe_deux"], i["charge_groupe_trois"], i["tranches_0_3_entamées"]) < 0:
        return None
    def limite_ordinaire(distance):
        if distance < Fraction("0.90"):
            return Fraction("7.350")
        if distance < Fraction("1.35"):
            tranches = (distance - Fraction("0.90")) // Fraction("0.05")
            return Fraction("7.350") + Fraction("0.35") * tranches
        if distance < Fraction("1.80"):
            return Fraction("10.5")
        return None
    
    def plafond_groupe_moteur(distance):
        if distance < Fraction("0.90"):
            return Fraction("13.15")
        if distance < Fraction("1.35"):
            tranches = (distance - Fraction("0.90")) // Fraction("0.05")
            plafond = Fraction("13.15") + Fraction("0.65") * tranches
            return max(plafond, 16) if distance >= 1 else plafond
        if distance < Fraction("1.80"):
            return Fraction(19)
        return None
    
    # Le II déroge au plafond de l'essieu. À défaut de dérogation, le II
    # ne crée pas à lui seul un plafond autonome pour la charge du groupe.
    limite = limite_ordinaire(i["distance_essieux_m"]) if i["groupe_plus_de_deux_essieux"] else None
    moteur = plafond_groupe_moteur(i["distance_deux_essieux_m"]) if i["groupe_deux_essieux_moteur"] else None
    derogation = moteur is not None and i["charge_groupe_deux"] <= moteur and i["charge_essieu_moteur"] <= Fraction("11.5")
    depassement_essieu = limite is not None and i["charge_essieu_groupe"] > limite
    if derogation and i["distance_essieux_m"] == i["distance_deux_essieux_m"] and i["charge_essieu_groupe"] == i["charge_essieu_moteur"]:
        depassement_essieu = False
    depassement_triple = i["groupe_trois_essieux"] and i["circulant_plus_de_40t"] and i["charge_groupe_trois"] > 27
    infraction = depassement_essieu or depassement_triple
    return {
        "infraction_essieux": infraction,
        "amendes_quatrième_classe": max(1, i["tranches_0_3_entamées"]) if infraction else 0,
        "immobilisation_possible": depassement_essieu and i["dépassement_charge_plus_5_pourcent"],
    }


def r_r313_10(i):
    if i["largeur_avec_chargement_m"] < 0:
        return None
    obligation = i["véhicule_moteur_ou_remorque"] and not i["agricole_ou_travaux_publics"] and i["largeur_avec_chargement_m"] > Fraction("2.10")
    # La conformité est évaluée compte tenu de l'exception des châssis-cabines.
    infraction = obligation and not i["feux_encombrement_conformes"]
    return {
        "obligation_feux_encombrement": obligation,
        "infraction_feux_encombrement": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction and i["nuit_ou_visibilité_insuffisante"],
    }


def r_r313_27(i):
    return {
        "feux_tournants_permis": i["véhicule_intérêt_général_prioritaire"],
        "feux_éclats_permis": i["véhicule_facilités_passage"] and i["autorisation_préfectorale"],
    }


def r_r313_6(i):
    if i["longueur_m"] < 0:
        return None
    obligation = i["véhicule_moteur_ou_remorque"] and i["longueur_m"] > 6 and not i["châssis_cabine_ou_agricole_forestier"]
    infraction = obligation and not i["feux_latéraux_présents"]
    return {
        "obligation_feux_latéraux": obligation,
        "infraction_feux_latéraux": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction,
    }


def r_r314_6(i):
    return {
        "dispositions_du_chapitre_applicables": not i["véhicule_des_armées"] or i["appréciation_compatibilité_technique"],
    }


def r_r315_5(i):
    return {
        "dispositions_du_chapitre_applicables": not i["véhicule_des_armées"] or i["appréciation_compatibilité_technique"],
    }


def r_r316_2(i):
    if i["vitesse_maximale_km_h"] < 0:
        return None
    obligation = ((i["vehicule_agricole"] and i["vitesse_maximale_km_h"] <= 40) or i["travaux_publics"]) and not i["champ_visibilite_suffisant"]
    return {
        "convoyeur_obligatoire": obligation,
        "infraction_guidage": obligation and not i["convoyeur_precedant"],
    }


def r_r317_2(i):
    if min(i["feuilles_conservees_mois"], i["nombre_elements_enregistres"]) < 0:
        return None
    return {
        "manquement_presentation": i["appareil_installe"] and i["requisition_agents"] and not i["feuilles_presentees"],
        "manquement_conservation": i["appareil_installe"] and i["feuilles_conservees_mois"] < 12,
        "capacite_enregistrement_travail": i["appareil_installe"] and i["nombre_elements_enregistres"] > 0,
    }


def r_r317_24_1(i):
    obligation = i["transport_autocar"] and i["date_transport"] >= i["date_debut_obligation_ceintures"] and not i["vehicule_collection"]
    infraction = obligation and not i["autocar_equipe_ceintures"]
    return {
        "obligation_ceintures": obligation,
        "infraction_ceintures": infraction,
        "immobilisation_possible": infraction and i["appreciation_immobilisation_justifiee"],
    }


def r_d321_5_1(i):
    return {
        "operation_autorisee": i["dans_derogation_l321_1"] and i["vehicule_non_conforme_immatricule"] and i["destine_course_ou_epreuve"] and i["declaration_retrait_prealable"],
    }


def r_r321_12(i):
    return {
        "commercialisation_libre_equipement": i["reception_ce_equivalente_valide"] and i["marque_adequate_presente"],
    }


def r_r321_17(i):
    reception = i["vehicule_moteur_ou_remorque"] and i["depassement_limites_dimensions_poids"] and i["autorisation_ou_declaration_prealable"]
    travaux = i["materiel_tp"] and i["circulation_occasionnelle"] and i["depassement_limites_dimensions_poids"] and i["autorisation_ou_declaration_prealable"]
    return {
        "reception_requise": reception,
        "manquement_reception": reception and not i["reception_service_faite"],
        "manquement_tp": travaux and not i["prescriptions_tp_respectees"],
    }


def r_r322_4(i):
    if min(i["nombre_jours_depuis_cession"], i["nombre_jours_certificat_situation"]) < 0:
        return None
    # Avec une déclaration effectuée, le nombre de jours est le délai de dépôt.
    return {
        "declaration_dans_delai": i["declaration_effectuee"] and i["nombre_jours_depuis_cession"] <= 15,
        "infraction_declaration_cession": i["nombre_jours_depuis_cession"] > 15,
        "certificat_situation_recent": i["nombre_jours_certificat_situation"] < 15,
    }


def r_r323_19(i):
    return {
        "infraction_quatrieme_classe": i["controle_non_conforme"] or i["conclusions_non_tirees"],
    }


def r_r323_26(i):
    return {
        "soumis_controle_technique": i["vehicule_fonction_specifique"],
    }


def r_r325_1(i):
    return {
        "mesure_applicable": not i["vehicule_maintien_ordre"],
    }


def r_r325_9(i):
    # La dérogation liée au dégel change le destinataire de la saisine.
    saisine = i["infraction_non_cessée"] and (i["pièces_administratives_remises"] if i["véhicule_plus_3_5_t_ou_transport_commun"] else i["certificat_remis"]) and i["fiche_immobilisation_remise"]
    complete = all((i["fiche_contient_date_heure_lieu"], i["fiche_contient_infraction"], i["fiche_contient_identification_véhicule"], i["fiche_contient_contrevenant"], i["fiche_contient_agents"], i["fiche_contient_autorité_qualifiée"]))
    return {
        "saisine_régulière": saisine,
        "fiche_complète": complete,
        "double_remis_régulier": i["double_remis_au_contrevenant"],
        "autorité_dégel_ingénieur": i["infraction_non_cessée"] and i["barrière_de_dégel"] and not i["voie_communale"],
        "autorité_dégel_maire": i["infraction_non_cessée"] and i["barrière_de_dégel"] and i["voie_communale"],
    }


def r_r325_38(i):
    justificatifs = i["justificatif_assurance"] and i["justificatif_titre_circulation"] and (i["justificatif_permis"] or i["enlèvement_par_professionnel"])
    possible = justificatifs and (not i["véhicule_volé_ou_introuvable"] or i["accord_police_obtenu"])
    return {
        "justificatifs_suffisants": justificatifs,
        "mainlevée_possible": possible,
        "mainlevée_immédiate_sur_saisine": possible and i["saisine_procureur_ou_préfet"],
    }


def r_d328_3(i):
    return {
        "mobilite_partagee_a_promouvoir": i["libre_service_cycles_ou_engins"] or i["autopartage"] or i["covoiturage"],
        "transport_en_commun_a_promouvoir": i["transport_public_collectif"] or i["transport_ferroviaire_ou_guide"],
    }


def r_r329_17(i):
    return {
        "rapport_régulier": not i["travaux_achevés"] or (i["rapport_établi"] and i["rapport_adressé_autorité"]),
    }


def r_r330_10(i):
    return {
        "licence_clauses_régulières": i["licence_clauses_décret_conformes"],
        "transfert_permis": i["transfert_à_tiers"] and (i["personne_sous_responsabilité_avec_confidentialité"] or i["personne_listée_l330_2"] or i["personne_listée_l330_5"]),
        "information_opposition_régulière": not i["licence_commerciale"] or i["personnes_informées_droit_opposition"],
        "suspension_ou_retrait_permis": i["observations_présentées"] and (i["conditions_délivrance_cessées"] or i["appréciation_intérêt_général"]),
    }


def r_r350_2(i):
    return {
        "acces_assiste_admis": i["usager_ne_peut_demarche_seul"] and i["dispositif_assistance_numerique_disponible"],
    }


def r_r411_3_2(i):
    if i["vitesse_maximale_derogation_kmh"] < 0:
        return None
    return {
        "arrete_voie_verte_valide": i["consultation_gestionnaires_faite"] and (not i["domaine_superpose_convention"] or (i["consultation_gestionnaire_domaine_faite"] and i["convention_visee"])),
        "vitesse_derogation_conforme": 0 < i["vitesse_maximale_derogation_kmh"] <= 30,
    }


def r_r411_18(i):
    applicable = not i["convoi_militaire_ou_secours"] and (i["interdiction_prefectorale_temporaire"] or i["arrete_ministeriel_periode_ou_matieres_dangereuses"])
    # Une interdiction de police n'entre ici que si elle relève du préfet ou de l'arrêté ministériel.
    infraction = applicable and i["infraction_restriction_temporaire"]
    return {
        "restriction_applicable": applicable,
        "contravention_4e_classe": infraction,
        "immobilisation_possible": infraction,
    }


def r_r411_25(i):
    return {
        "mesure_opposable": not i["mesure_necessitant_signalisation"] or i["signalisation_etablie"],
        "indications_feux_prevalent": i["feux_lumineux_en_service"],
        "signaux_priorite_applicables": i["signalisation_etablie"] and not i["feux_lumineux_en_service"],
    }


def r_r412_5(i):
    return {
        "articles_412_1_à_412_4_applicables": not i["convoi_ou_transport_militaire_règles_particulières"],
    }


def r_r412_11_2(i):
    infraction = i["hors_autoroute_et_accès_réglementé"] and i["catégorie_m2_m3_n2_n3_o1_o4"] and i["dispositif_aérodynamique_arrière"] and (not i["dispositif_replié_ou_enlevé"] or i["non_conforme_arrêté_application"])
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def r_r412_6_4(i):
    infraction = i["véhicule_terrestre_à_moteur"] and i["voie_ouverte_circulation_publique"] and i["position_ou_manoeuvre_non_conforme_usage_normal"] and i["appréciation_imprudence"]
    return {
        "infraction": infraction,
        "classe_de_contravention": 3 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": infraction and i["suspension_limitée_hors_activité_professionnelle"],
        "stage_sensibilisation_encouru": infraction,
        "réduction_de_points": 2 if infraction else None,
    }


def r_r412_25(i):
    if min(i["ptac_tonnes"], i["longueur_mètres"]) < 0:
        return None
    # La longueur représente celle d'un ensemble quand ce critère est pertinent.
    infraction = i["route_3_voies_ou_plus_même_sens"] and (i["ptac_tonnes"] > Fraction(7, 2) or i["longueur_mètres"] > 7) and i["emprunte_autre_que_deux_voies_droite"] and not (i["préparation_changement_direction_ou_voie_réservée"] and i["appréciation_entrave_minimale"])
    aggravee = infraction and i["voie_neige_ou_verglas"]
    return {
        "infraction": infraction,
        "classe_de_contravention": (5 if aggravee else 2) if infraction else None,
        "suspension_permis_maximale_années": 3 if aggravee else None,
    }


def r_r412_43_3(i):
    if min(i["age_conducteur_edp_ans"], i["nombre_personnes_sur_edp"]) < 0:
        return None
    return {
        "infraction_gilet": 2 if i["nuit_ou_visibilité_insuffisante"] and not i["gilet_ou_équipement_rétro_réfléchissant"] else None,
        "infraction_nombre_personnes": 4 if i["nombre_personnes_sur_edp"] > 1 else None,
        "infraction_accompagnement": 4 if i["age_conducteur_edp_ans"] < 14 and i["accompagnant_18_ans_et_autorité"] else None,
    }


def r_r413_8(i):
    if i["poids_total_tonnes"] < 0:
        return None
    applicable = i["poids_total_tonnes"] > Fraction(7, 2) and not i["transport_en_commun"]
    vitesse = 0
    if applicable:
        if i["boulevard_peripherique_paris"]:
            vitesse = 70
        elif i["en_agglomeration"]:
            vitesse = 50
        elif i["est_autoroute"]:
            vitesse = 90
        elif i["prioritaire_signalee"]:
            vitesse = 90 if i["deux_chaussees_tpc"] and i["poids_total_tonnes"] <= 12 else 80
        else:
            vitesse = 60 if i["articule_ou_remorque"] and i["poids_total_tonnes"] > 12 else 80
    return {
        "vitesse_poids_lourds_km_h": Fraction(vitesse),
        "regle_applicable": applicable,
    }


def r_r414_13(i):
    infraction = i["depasse_vehicule_sur_rails"] and i["vehicule_sur_rails_arrete_voyageurs"] and i["depassement_du_cote_des_voyageurs"]
    return {
        "infraction_depassement_rails": infraction,
        "classe_contravention": 4 if infraction else 0,
    }


def r_r414_8(i):
    infraction = i["chaussee_double_sens"] and i["plus_de_deux_voies"] and i["effectue_depassement"] and i["voie_la_plus_a_gauche"]
    return {
        "infraction_voie_gauche_depassement": infraction,
        "classe_contravention": 4 if infraction else 0,
        "suspension_max_ans_si_infraction": 3 if infraction else 0,
        "points_retires_si_infraction": 3 if infraction else 0,
    }


def r_r415_7(i):
    infraction = i["signalisation_cedez_le_passage"] and not (i["cede_passage"] and i["s_est_assure_sans_danger"])
    return {
        "infraction_cedez_le_passage": infraction,
        "classe_contravention": 4 if infraction else 0,
        "suspension_max_ans_si_infraction": 3 if infraction else 0,
        "points_retires_si_infraction": 4 if infraction else 0,
    }


def r_r416_4(i):
    return {
        "non_usage_feux_equipement_sans_sanction": (i["de_nuit"] or i["appréciation_visibilite_insuffisante_jour"]) and not i["feux_equipement_utilises"],
    }


def r_r416_18(i):
    infraction = i["appréciation_allure_fortement_reduite"] and i["appréciation_risque_de_surprendre"] and not i["feux_detresse_allumes"] and (not i["file_ininterrompue"] or i["dernier_vehicule_de_la_file"])
    return {
        "infraction_avertissement_detresse": infraction,
        "classe_contravention": 2 if infraction else 0,
    }


def r_r417_12(i):
    if i["duree_stationnement_jours"] < 0 or (i["arrete_fixe_duree"] and i["duree_arrete_jours"] < 0):
        return None
    limite = min(7, i["duree_arrete_jours"]) if i["arrete_fixe_duree"] else 7
    abusif = i["stationnement_ininterrompu"] and i["duree_stationnement_jours"] > limite
    return {
        "stationnement_abusif": abusif,
        "classe_contravention": 2 if abusif else 0,
    }


def r_r418_9(i):
    injonction = i["appreciation_urgence"] and i["constat_infraction"] and i["dispositif_non_conforme"]
    masquage = i["appreciation_urgence"] and i["dispositif_non_conforme"]
    # Une injonction antérieure est impliquée par « injonction non suivie ».
    return {
        "sanction_amende_cinquieme_classe": i["manquement_r418_2_a_r418_7"],
        "injonction_possible": injonction,
        "execution_d_office": i["appreciation_urgence"] and i["dispositif_non_conforme"] and i["injonction_non_suivie"] and i["appreciation_interet_securite"],
        "masquage_possible": masquage,
        "extinction_lumineuse_possible": masquage and i["dispositif_lumineux"],
    }


def r_r431_1_2(i):
    manquement = i["vehicule_concerne"] and not i["porte_gants_conformes"] and not (i["equipe_portieres"] and i["ceinture_portee"] and i["receptionne_avec_ceinture"])
    return {
        "manquement_gants": manquement,
        "contravention_troisieme_classe": manquement,
        "points_retires": 1 if manquement and i["conducteur"] and i["conducteur_permis_points"] else 0,
    }


def r_r432_6(i):
    return {
        "circulation_admise": i["vehicule_militaire"] and (i["en_colonne"] or i["non_conforme_civil"]) and i["conditions_arrete_respectees"],
    }


def r_r433_6(i):
    return {
        "section_applicable": not (i["convoi_militaire"] or i["vehicule_secours_securite_civile"]),
    }


def r_r433_15(i):
    if i["longueur_totale_m"] < 0:
        return None
    return {
        "depassement_longueur_forestier": i["tracteur_grue_arriere_train_forestier"] and i["longueur_totale_m"] > Fraction("18.75"),
    }


def r_r434_1(i):
    if min(i["nombre_betes_trait"], i["nombre_bovins"], i["nombre_chevaux"], i["nombre_enfilade"]) < 0:
        return None
    # « Nombre de bêtes de trait » est pris comme le total, bovins et chevaux inclus.
    # En attelage mixte, le texte ne donne pas de règle d'équivalence : on
    # applique le plafond total de huit et le plafond de six bovins.
    applicable = not (i["convoi_ou_exceptionnel"] or i["rampe_exceptionnelle"])
    marchandises_deux = applicable and i["transport_marchandises"] and i["deux_roues"] and i["nombre_betes_trait"] > 5
    marchandises_quatre = applicable and i["transport_marchandises"] and not i["deux_roues"] and (i["nombre_bovins"] > 6 or i["nombre_betes_trait"] > 8 or i["nombre_enfilade"] > 5)
    personnes_deux = applicable and i["transport_personnes"] and i["deux_roues"] and i["nombre_chevaux"] > 3
    personnes_quatre = applicable and i["transport_personnes"] and not i["deux_roues"] and i["nombre_chevaux"] > 6
    return {
        "depassement_marchandises_deux_roues": marchandises_deux,
        "depassement_marchandises_quatre_roues": marchandises_quatre,
        "depassement_personnes_deux_roues": personnes_deux,
        "depassement_personnes_quatre_roues": personnes_quatre,
        "contravention_deuxieme_classe": any((marchandises_deux, marchandises_quatre, personnes_deux, personnes_quatre)),
    }
