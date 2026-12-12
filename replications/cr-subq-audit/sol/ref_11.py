import calendar
import datetime
from fractions import Fraction


def r_l123_3(i):
    police_commandement = i['police_commandement']
    accident_dommage_corporel = i['accident_dommage_corporel']
    agent_controle_l130_4 = i['agent_controle_l130_4']
    controle_vehicule_conducteur = i['controle_vehicule_conducteur']
    titulaire_ou_personnes_l121_3 = i['titulaire_ou_personnes_l121_3']
    contravention_l121_3_constatee = i['contravention_l121_3_constatee']
    acces_distant_constructeur = i['acces_distant_constructeur']
    duree_conservation_ans = i['duree_conservation_ans']
    if duree_conservation_ans < 0:
        return None
    # La durée de six ans dépend du cas de l'accident, indépendamment du demandeur actuel.
    plafond = (6 if accident_dommage_corporel else 1) if acces_distant_constructeur else 0
    return {
        'acces_police_accident': police_commandement and accident_dommage_corporel,
        'acces_agents_controle': agent_controle_l130_4 and controle_vehicule_conducteur,
        'acces_titulaire_contravention': titulaire_ou_personnes_l121_3 and contravention_l121_3_constatee,
        'duree_maximale_ans': plafond,
        'duree_conservation_conforme': not acces_distant_constructeur or duree_conservation_ans <= plafond,
    }


def r_l211_5(i):
    formation_professionnelle_diplome_ou_titre = i['formation_professionnelle_diplome_ou_titre']
    vehicule_leger_ou_groupe_lourd = i['vehicule_leger_ou_groupe_lourd']
    accompagnateur_conforme = i['accompagnateur_conforme']
    age_ans = i['age_ans']
    formation_prealable_validee = i['formation_prealable_validee']
    if age_ans < 0:
        return None
    return {
        'conduite_encadree_permise': formation_professionnelle_diplome_ou_titre and vehicule_leger_ou_groupe_lourd and accompagnateur_conforme and age_ans >= 16 and formation_prealable_validee,
    }


def r_l213_2(i):
    enseigne_a_titre_onereux = i['enseigne_a_titre_onereux']
    formation_candidats_titre_onereuse = i['formation_candidats_titre_onereuse']
    contrat_ecrit = i['contrat_ecrit']
    evaluation_prealable = i['evaluation_prealable']
    conforme_contrat_type = i['conforme_contrat_type']
    contrat_formation_ecrit = i['contrat_formation_ecrit']
    frais_restitution_dossier = i['frais_restitution_dossier']
    frais_transfert_dossier = i['frais_transfert_dossier']
    frais_presentation_examen = i['frais_presentation_examen']
    frais_accompagnement_reglementes = i['frais_accompagnement_reglementes']
    return {
        'contrat_conforme': not enseigne_a_titre_onereux or (contrat_ecrit and evaluation_prealable and conforme_contrat_type),
        'formation_contrat_conforme': not formation_candidats_titre_onereuse or contrat_formation_ecrit,
        'frais_conformes': not (frais_restitution_dossier or frais_transfert_dossier or frais_presentation_examen) and frais_accompagnement_reglementes,
    }


def r_l223_2(i):
    points_maximum = i['points_maximum']
    infraction_est_delit = i['infraction_est_delit']
    retrait_points_applique = i['retrait_points_applique']
    retraits_simultanes = i['retraits_simultanes']
    if min(points_maximum, retrait_points_applique, *retraits_simultanes) < 0:
        return None
    # Le retrait appliqué représente une infraction, le cumul est fourni séparément.
    individuel = 2 * retrait_points_applique == points_maximum if infraction_est_delit else 2 * retrait_points_applique <= points_maximum
    return {
        'retrait_conforme': individuel,
        'cumul_depasse_deux_tiers': 3 * sum(retraits_simultanes) > 2 * points_maximum,
    }


def r_l224_10(i):
    conducteur_militaire = i['conducteur_militaire']
    brevet_militaire = i['brevet_militaire']
    return {
        'regime_224_7_a_9_applicable': not (conducteur_militaire and brevet_militaire),
    }


def r_l224_17(i):
    refus_restitution_suspension_annulation = i['refus_restitution_suspension_annulation']
    refus_restitution_retention = i['refus_restitution_retention']
    suite_suspension_ou_retention = i['suite_suspension_ou_retention']
    infraction = refus_restitution_suspension_annulation or refus_restitution_retention
    suites = infraction and (refus_restitution_retention or suite_suspension_ou_retention)
    return {
        'infraction': infraction,
        'emprisonnement_en_mois': 24 if infraction else 0,
        'amende': Fraction(4500 if infraction else 0),
        'peines_complementaires_eligibles': infraction,
        'suspension_et_annulation_3_ans': suites,
        'reduction_moitie_points': suites,
    }


def r_l234_13(i):
    recidive = i['recidive']
    infraction_l234_1_ou_l234_8 = i['infraction_l234_1_ou_l234_8']
    date_annulation = i['date_annulation']
    date_obtention_nouveau_permis = i['date_obtention_nouveau_permis']
    if date_obtention_nouveau_permis is not None and date_obtention_nouveau_permis < date_annulation:
        return None
    annulation = recidive and infraction_l234_1_ou_l234_8
    annee = date_annulation.year + 3
    anniversaire = datetime.date(annee, date_annulation.month,
        min(date_annulation.day, calendar.monthrange(annee, date_annulation.month)[1]))
    interdiction = annulation and date_obtention_nouveau_permis is not None and date_obtention_nouveau_permis <= anniversaire
    return {
        'annulation_permis': annulation,
        'interdiction_anti_demarrage_applicable': interdiction,
        'controle_medical_obligatoire': interdiction,
        'plafond_interdiction_ans': 3 if interdiction else 0,
    }


def r_l234_6(i):
    conduite_ivresse_manifeste = i['conduite_ivresse_manifeste']
    accompagnement_eleve_ivresse_manifeste = i['accompagnement_eleve_ivresse_manifeste']
    return {
        'soumission_directe_possible': conduite_ivresse_manifeste or accompagnement_eleve_ivresse_manifeste,
    }


def r_l235_4(i):
    recidive = i['recidive']
    infraction_l235_1_ou_l235_3 = i['infraction_l235_1_ou_l235_3']
    est_proprietaire_vehicule = i['est_proprietaire_vehicule']
    decision_motivee_ne_pas_confisquer = i['decision_motivee_ne_pas_confisquer']
    detournement_vehicule_saisi = i['detournement_vehicule_saisi']
    recidive = recidive and infraction_l235_1_ou_l235_3
    vehicule = recidive and est_proprietaire_vehicule
    return {
        'confiscation_obligatoire': vehicule and not decision_motivee_ne_pas_confisquer,
        'immobilisation_plafond_mois': 12 if vehicule else 0,
        'delit_detournement_vehicule_saisi': vehicule and detournement_vehicule_saisi,
        'annulation_permis': recidive,
        'plafond_interdiction_ans': 3 if recidive else 0,
    }


def r_l311_2(i):
    agent_controle_habilite = i['agent_controle_habilite']
    controle_cpp_ou_code = i['controle_cpp_ou_code']
    finalite_conformite_ou_vol = i['finalite_conformite_ou_vol']
    donnees_identification_conformite = i['donnees_identification_conformite']
    utilisation_preuve_autre_infraction = i['utilisation_preuve_autre_infraction']
    return {
        'acces_donnees_identification_autorise': agent_controle_habilite and controle_cpp_ou_code and finalite_conformite_ou_vol and donnees_identification_conformite,
        'preuve_autre_infraction_interdite': utilisation_preuve_autre_infraction and not donnees_identification_conformite,
    }


def r_l317_2(i):
    plaque_exigee_apposee = i['plaque_exigee_apposee']
    plaque_fausse_ou_supposee = i['plaque_fausse_ou_supposee']
    limitation_suspension_hors_pro = i['limitation_suspension_hors_pro']
    delit = plaque_exigee_apposee and plaque_fausse_ou_supposee
    return {
        'delit': delit,
        'emprisonnement_ans': 5 if delit else 0,
        'amende': Fraction(3750 if delit else 0),
        'suspension_plafond_ans': 3 if delit else 0,
        'suspension_limitee_hors_pro': delit and limitation_suspension_hors_pro,
        'confiscation_encourue': delit,
        'reduction_points_moitie': delit,
    }


def r_l321_1(i):
    vehicule_soumis_reception_non_conforme = i['vehicule_soumis_reception_non_conforme']
    activite_commerciale_ou_incitation = i['activite_commerciale_ou_incitation']
    professionnel = i['professionnel']
    derogation_course_sportive_decret = i['derogation_course_sportive_decret']
    delit = vehicule_soumis_reception_non_conforme and activite_commerciale_ou_incitation and not derogation_course_sportive_decret
    mois = (24 if professionnel else 6) if delit else 0
    montant = (30000 if professionnel else 7500) if delit else 0
    return {
        'delit': delit,
        'emprisonnement_mois': mois,
        'amende': Fraction(montant),
        'saisie_vehicule_possible': delit,
    }


def r_l325_1_1(i):
    infraction_confiscation_encourue = i['infraction_confiscation_encourue']
    autorisation_procureur = i['autorisation_procureur']
    confiscation_prononcee = i['confiscation_prononcee']
    immobilisation_prononcee = i['immobilisation_prononcee']
    relaxe = i['relaxe']
    autorisee = infraction_confiscation_encourue and autorisation_procureur
    # On calcule la restitution immédiate, sans date de fin de la peine d'immobilisation.
    return {
        'immobilisation_autorisee': autorisee,
        'restitution_au_proprietaire': autorisee and not (confiscation_prononcee or immobilisation_prononcee),
        'frais_a_charge_acquereur': confiscation_prononcee,
        'remboursement_frais_relaxe': autorisee and relaxe,
        'delai_produit_gage_ans': 2 if confiscation_prononcee else 0,
    }


def r_l326_4(i):
    ressortissant_l326_1 = i['ressortissant_l326_1']
    sur_liste_nationale = i['sur_liste_nationale']
    activite_rapport_ou_valeur = i['activite_rapport_ou_valeur']
    professionnel_ue_eee_etabli = i['professionnel_ue_eee_etabli']
    activite_reglementee_origine = i['activite_reglementee_origine']
    annees_10_ans_exercice = i['annees_10_ans_exercice']
    premiere_prestation_france = i['premiere_prestation_france']
    pleinement_qualifie_origine = i['pleinement_qualifie_origine']
    activite_distincte = i['activite_distincte']
    activite_judiciaire_ou_securite_etat = i['activite_judiciaire_ou_securite_etat']
    appréciation_differences_importantes = i['appréciation_differences_importantes']
    appréciation_raison_imperieuse = i['appréciation_raison_imperieuse']
    if annees_10_ans_exercice < 0:
        return None
    general = not activite_judiciaire_ou_securite_etat
    # L'entrée de réglementation couvre la réglementation de l'activité ou de sa formation.
    temporaire = general and professionnel_ue_eee_etabli and (activite_reglementee_origine or annees_10_ans_exercice >= 1)
    partiel = general and pleinement_qualifie_origine and activite_distincte and appréciation_differences_importantes and not appréciation_raison_imperieuse
    return {
        'exercice_illicite_activite': general and activite_rapport_ou_valeur and not (ressortissant_l326_1 and sur_liste_nationale),
        'qualification_presumee_ue': temporaire,
        'declaration_prealable_requise': temporaire and premiere_prestation_france,
        'acces_partiel_accordable': partiel,
        'regime_general_applicable': general,
    }


def r_l342_2(i):
    article_318_1_ou_318_3 = i['article_318_1_ou_318_3']
    return {
        'applicable_à_mayotte': not article_318_1_ou_318_3,
    }


def r_l344_2(i):
    amende_forfaitaire_majorée_émise = i['amende_forfaitaire_majorée_émise']
    contrevenant_n_habite_plus_à_l_adresse = i['contrevenant_n_habite_plus_à_l_adresse']
    comptable_fait_opposition = i['comptable_fait_opposition']
    amende_payée = i['amende_payée']
    réclamation_formée_dans_délais = i['réclamation_formée_dans_délais']
    nouvelle_adresse_déclarée_en_nc = i['nouvelle_adresse_déclarée_en_nc']
    possible = amende_forfaitaire_majorée_émise and contrevenant_n_habite_plus_à_l_adresse
    levee = amende_payée or (réclamation_formée_dans_délais and nouvelle_adresse_déclarée_en_nc)
    return {
        'opposition_au_transfert_possible': possible,
        'prescription_de_peine_suspendue': possible and comptable_fait_opposition and not levee,
    }


def r_l413_2(i):
    activité_de_fabrication_ou_commerce_de_dispositif = i['activité_de_fabrication_ou_commerce_de_dispositif']
    dispositif_de_nature_à_déceler_ou_perturber = i['dispositif_de_nature_à_déceler_ou_perturber']
    dispositif_permet_de_se_soustraire = i['dispositif_permet_de_se_soustraire']
    dispositif_placé_sur_véhicule = i['dispositif_placé_sur_véhicule']
    delit = activité_de_fabrication_ou_commerce_de_dispositif and (dispositif_de_nature_à_déceler_ou_perturber or dispositif_permet_de_se_soustraire)
    return {
        'délit_dispositif_constitué': delit,
        'emprisonnement_dispositif_ans': 2 if delit else 0,
        'amende_dispositif': Fraction(30000 if delit else 0),
        'saisie_du_dispositif': delit,
        'saisie_du_véhicule_possible': delit and dispositif_placé_sur_véhicule,
    }


def r_a325_14(i):
    vehicule_a_moteur = i['vehicule_a_moteur']
    dangereux_non_reparable = i['dangereux_non_reparable']
    dommages_graves = i['dommages_graves']
    dommages_seulement_pneus_roues_organes = i['dommages_seulement_pneus_roues_organes']
    genre_vp = i['genre_vp']
    marque_premium = i['marque_premium']
    genre_mtl_cycl_cl = i['genre_mtl_cycl_cl']
    marque_particuliere_mtl = i['marque_particuliere_mtl']
    genre_mtt = i['genre_mtt']
    marque_particuliere_mtt = i['marque_particuliere_mtt']
    genre_tm_qm = i['genre_tm_qm']
    genre_ctte = i['genre_ctte']
    genre_cat8 = i['genre_cat8']
    genre_srsp_resp = i['genre_srsp_resp']
    genre_exclu_10 = i['genre_exclu_10']
    engin_motorise_l321_1_1 = i['engin_motorise_l321_1_1']
    appréciation_genre_couvert_par_1_a_9 = i['appréciation_genre_couvert_par_1_a_9']
    age_ans = i['age_ans']
    if age_ans < 0:
        return None
    cas_ordinaires = ((vehicule_a_moteur and dangereux_non_reparable) or (dommages_graves and not dommages_seulement_pneus_roues_organes)
        or (genre_vp and not marque_premium and age_ans > 12) or (genre_mtl_cycl_cl and (marque_particuliere_mtl or age_ans > 5))
        or (genre_mtt and marque_particuliere_mtt) or ((genre_tm_qm or genre_ctte) and age_ans > 10)
        or ((genre_cat8 or genre_srsp_resp) and age_ans > 15))
    # L'appréciation indique si le véhicule relève déjà des catégories 1° à 9°.
    residuel = vehicule_a_moteur and not (genre_exclu_10 or appréciation_genre_couvert_par_1_a_9) and age_ans > 10
    return {
        'delai_reduit_a_dix_jours': cas_ordinaires or residuel or engin_motorise_l321_1_1,
    }


def r_r130_3(i):
    commune = i['commune']
    sur_autoroute = i['sur_autoroute']
    contravention_code_penal_liee_conduite = i['contravention_code_penal_liee_conduite']
    infraction_code_route = i['infraction_code_route']
    contravention_code_route_exclue = i['contravention_code_route_exclue']
    return {
        'peut_constater': commune and not sur_autoroute and (contravention_code_penal_liee_conduite or (infraction_code_route and not contravention_code_route_exclue)),
    }


def r_r141_1(i):
    en_saint_pierre_et_miquelon = i['en_saint_pierre_et_miquelon']
    infraction_R121_2_1_ou_2 = i['infraction_R121_2_1_ou_2']
    infraction_R121_5_1 = i['infraction_R121_5_1']
    return {
        'disposition_ecartee': en_saint_pierre_et_miquelon and (infraction_R121_2_1_ou_2 or infraction_R121_5_1),
    }


def r_r211_5_2(i):
    age = i['age']
    diplome_professionnel = i['diplome_professionnel']
    titre_professionnel_ministere_travail = i['titre_professionnel_ministere_travail']
    competences_validees = i['competences_validees']
    rendez_vous_prealable_tenu = i['rendez_vous_prealable_tenu']
    vehicule_categorie_B = i['vehicule_categorie_B']
    vehicule_lourd_en_periode_entreprise = i['vehicule_lourd_en_periode_entreprise']
    accompagnateur_b_5_ans = i['accompagnateur_b_5_ans']
    accompagnateur_permis_5_ans_meme_categorie = i['accompagnateur_permis_5_ans_meme_categorie']
    carte_qualification_valide = i['carte_qualification_valide']
    if age < 0:
        return None
    age_formation = (diplome_professionnel and age >= 16) or (titre_professionnel_ministere_travail and age >= 18)
    vehicule = (vehicule_categorie_B and accompagnateur_b_5_ans) or (vehicule_lourd_en_periode_entreprise and accompagnateur_permis_5_ans_meme_categorie and carte_qualification_valide)
    # Le second rendez-vous est une obligation de la période, pas un préalable.
    return {
        'conduite_encadree_possible': age_formation and competences_validees and rendez_vous_prealable_tenu and vehicule,
        'vehicule_autorise': vehicule,
    }


def r_r213_3_3(i):
    frais_accompagnement = i['frais_accompagnement']
    tarif_horaire = i['tarif_horaire']
    frais_accompagnement_specifiques = i['frais_accompagnement_specifiques']
    categorie_A1_A2_A_BE = i['categorie_A1_A2_A_BE']
    categorie_B1_B = i['categorie_B1_B']
    categorie_C1_C_D1_D = i['categorie_C1_C_D1_D']
    categorie_C1E_CE_D1E_DE = i['categorie_C1E_CE_D1E_DE']
    if min(frais_accompagnement, tarif_horaire) < 0:
        return None
    plafonds = [duree for groupe, duree in ((categorie_A1_A2_A_BE, Fraction(3, 2)), (categorie_B1_B, 1),
                (categorie_C1_C_D1_D, 2), (categorie_C1E_CE_D1E_DE, Fraction(5, 2))) if groupe]
    # Sans catégorie renseignée, le texte ne permet pas de confirmer un montant positif.
    return {
        'frais_accompagnement_conformes': not frais_accompagnement_specifiques or frais_accompagnement == 0 or (bool(plafonds) and frais_accompagnement <= tarif_horaire * min(plafonds)),
    }


def r_d221_3_6(i):
    prix_ttc_applique = i['prix_ttc_applique']
    prix_arrete = i['prix_arrete']
    paiement_avant_inscription = i['paiement_avant_inscription']
    achat_conditionne_autre_produit = i['achat_conditionne_autre_produit']
    avantage_commercial_condition = i['avantage_commercial_condition']
    if min(prix_ttc_applique, prix_arrete) < 0:
        return None
    return {
        'prix_conforme': prix_ttc_applique == prix_arrete and paiement_avant_inscription,
        'vente_liee_conforme': not (achat_conditionne_autre_produit or avantage_commercial_condition),
    }


def r_r221_3_8(i):
    territoires_sans_acces = i['territoires_sans_acces']
    territoires_sous_minimum_places = i['territoires_sous_minimum_places']
    mois_depuis_agrement = i['mois_depuis_agrement']
    acces_prestations_assure = i['acces_prestations_assure']
    delai_mise_en_conformite_mois = i['delai_mise_en_conformite_mois']
    if min(territoires_sans_acces, territoires_sous_minimum_places, mois_depuis_agrement, delai_mise_en_conformite_mois) < 0:
        return None
    # À douze mois, l'obligation doit être remplie. Les obligations intermédiaires sont absentes.
    return {
        'couverture_conforme': mois_depuis_agrement < 12 or (territoires_sans_acces == 0 and territoires_sous_minimum_places == 0),
        'prestations_acces_conformes': mois_depuis_agrement < 12 or acces_prestations_assure,
        'delai_transitoire_conforme': delai_mise_en_conformite_mois >= 6,
    }


def r_r221_14_1(i):
    suspension_en_cours = i['suspension_en_cours']
    refus_ou_negligence_controle = i['refus_ou_negligence_controle']
    delai_prescrit_depasse = i['delai_prescrit_depasse']
    aptitude_decidee_par_prefet = i['aptitude_decidee_par_prefet']
    maintien = suspension_en_cours and refus_ou_negligence_controle
    nouvelle = not suspension_en_cours and refus_ou_negligence_controle and delai_prescrit_depasse
    return {
        'suspension_maintenue': maintien and not aptitude_decidee_par_prefet,
        'permis_suspendu': nouvelle and not aptitude_decidee_par_prefet,
        'suspension_prend_fin': aptitude_decidee_par_prefet and (suspension_en_cours or nouvelle),
    }


def r_r222_5(i):
    detient_categorie_correspondante = i['detient_categorie_correspondante']
    detient_brevet_militaire = i['detient_brevet_militaire']
    return {
        'habilitation_autorisee': detient_categorie_correspondante or detient_brevet_militaire,
    }


def r_r223_13(i):
    detient_bepecaser = i['detient_bepecaser']
    admissible_reglementation = i['admissible_reglementation']
    admissible_accidentologie_pedagogie = i['admissible_accidentologie_pedagogie']
    admis_oral = i['admis_oral']
    return {
        'brevet_bafcri_delivrable': detient_bepecaser and admissible_reglementation and admissible_accidentologie_pedagogie and admis_oral,
    }


def r_r224_3(i):
    heure_fin_retention = i['heure_fin_retention']
    heures_ecoulees_depuis_fin = i['heures_ecoulees_depuis_fin']
    if not 0 <= heure_fin_retention < 24 or heures_ecoulees_depuis_fin < 0:
        return None
    # Lecture inclusive de « entre dix-huit et vingt-deux heures ».
    delai = 36 - heure_fin_retention if 18 <= heure_fin_retention <= 22 else 12
    return {
        'mise_a_disposition_a_temps': heures_ecoulees_depuis_fin <= delai,
    }


def r_r225_2(i):
    demande_permis_ou_duplicata = i['demande_permis_ou_duplicata']
    decision_delivrance_extension_prorogation = i['decision_delivrance_extension_prorogation']
    info_delivrance_gestion = i['info_delivrance_gestion']
    info_permis_etranger_reconnu = i['info_permis_etranger_reconnu']
    retrait_irregulier_frauduleux = i['retrait_irregulier_frauduleux']
    decision_inaptitude_medicale = i['decision_inaptitude_medicale']
    restriction_administrative_L224 = i['restriction_administrative_L224']
    retrait_outre_mer = i['retrait_outre_mer']
    retrait_autorite_etrangere = i['retrait_autorite_etrangere']
    interdiction_se_presenter_examen = i['interdiction_se_presenter_examen']
    decision_rapportant_mesures = i['decision_rapportant_mesures']
    demande_duplicata_etranger = i['demande_duplicata_etranger']
    concours_autorite_consulaire = i['concours_autorite_consulaire']
    attestation_formation_complementaire_enregistree = i['attestation_formation_complementaire_enregistree']
    infraction_retrait_ou_mesure_restriction = i['infraction_retrait_ou_mesure_restriction']
    reconstitution_partielle_decidee = i['reconstitution_partielle_decidee']
    enregistree_par_prefet_stage = i['enregistree_par_prefet_stage']
    domicile = any((demande_permis_ou_duplicata, decision_delivrance_extension_prorogation, info_delivrance_gestion, info_permis_etranger_reconnu, retrait_irregulier_frauduleux, decision_inaptitude_medicale, restriction_administrative_L224, retrait_outre_mer, retrait_autorite_etrangere, interdiction_se_presenter_examen, decision_rapportant_mesures))
    return {
        'enregistrement_prefet_domicile': domicile,
        'enregistrement_duplicata_etranger': demande_duplicata_etranger and concours_autorite_consulaire,
        'reduction_delai_probatoire_appliquee': attestation_formation_complementaire_enregistree and not infraction_retrait_ou_mesure_restriction,
        'enregistrement_reconstitution_conforme': not reconstitution_partielle_decidee or enregistree_par_prefet_stage,
    }


def r_r312_2(i):
    poids_réel = i['poids_réel']
    poids_autorisé = i['poids_autorisé']
    charge_essieu = i['charge_essieu']
    charge_max_essieu = i['charge_max_essieu']
    ensemble_routier = i['ensemble_routier']
    poids_roulant_réel = i['poids_roulant_réel']
    poids_roulant_autorisé = i['poids_roulant_autorisé']
    tranches_entamées = i['tranches_entamées']
    if min(poids_réel, poids_autorisé, charge_essieu, charge_max_essieu, poids_roulant_réel, poids_roulant_autorisé, tranches_entamées) < 0:
        return None
    def tranches(exces, taille):
        return int(-(-exces // taille)) if exces > 0 else 0
    def taille_poids(autorise):
        return Fraction(1, 2) if autorise <= Fraction(7, 2) else Fraction(1)
    poids = poids_réel - poids_autorisé
    essieu = charge_essieu - charge_max_essieu
    roulant = poids_roulant_réel - poids_roulant_autorisé if ensemble_routier else 0
    taille_essieu = Fraction(3, 10)
    # La sortie scalaire indique la première tranche applicable : PTAC, essieu, puis PTRA.
    taille = (taille_poids(poids_autorisé) if poids > 0 else taille_essieu if essieu > 0
              else taille_poids(poids_roulant_autorisé) if roulant > 0 else Fraction(0))
    total = (tranches(poids, taille_poids(poids_autorisé)) + tranches(essieu, taille_essieu)
             + tranches(roulant, taille_poids(poids_roulant_autorisé)))
    return {
        'infraction_poids': total > 0,
        'tranche_dépassement_tonnes': taille,
        'amendes_quatrième_classe': total,
    }


def r_r313_17(i):
    véhicule_moteur_ou_remorque = i['véhicule_moteur_ou_remorque']
    motocyclette_cyclo_deux_trois_roues_ou_quadricycle_léger = i['motocyclette_cyclo_deux_trois_roues_ou_quadricycle_léger']
    agricole_tp_automoteur = i['agricole_tp_automoteur']
    tp_remorqué = i['tp_remorqué']
    signal_détresse_fonctionnel = i['signal_détresse_fonctionnel']
    obligation = véhicule_moteur_ou_remorque and not (motocyclette_cyclo_deux_trois_roues_ou_quadricycle_léger or agricole_tp_automoteur or tp_remorqué)
    infraction = obligation and not signal_détresse_fonctionnel
    return {
        'obligation_signal_détresse': obligation,
        'infraction_signal_détresse': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r313_26(i):
    véhicule_moteur = i['véhicule_moteur']
    remorque = i['remorque']
    poids_total_autorisé_t = i['poids_total_autorisé_t']
    doublement_installé = i['doublement_installé']
    doublement_conforme_arrêté = i['doublement_conforme_arrêté']
    if poids_total_autorisé_t < 0:
        return None
    autorise = (véhicule_moteur and poids_total_autorisé_t > Fraction(7, 2)) or (remorque and poids_total_autorisé_t > Fraction(3, 4))
    infraction = doublement_installé and not (autorise and doublement_conforme_arrêté)
    return {
        'infraction_doublement': infraction,
        'contravention_troisième_classe': infraction,
    }


def r_r313_7(i):
    catégorie = i['catégorie']
    poids_total_autorisé_t = i['poids_total_autorisé_t']
    largeur_m = i['largeur_m']
    feux_stop_arrière = i['feux_stop_arrière']
    nuit_ou_visibilité_insuffisante = i['nuit_ou_visibilité_insuffisante']
    if min(poids_total_autorisé_t, largeur_m, feux_stop_arrière) < 0:
        return None
    # L'entier n'est pas codifié. Convention : numéros des paragraphes I, IV, V, VI,
    # VII et VIII, et 0 pour VI bis. VIII désigne une remorque masquant les feux.
    seuil = 0
    maximum = 3
    if catégorie == 0:
        maximum = 1
    elif catégorie == 1:
        seuil = 2 if poids_total_autorisé_t > Fraction(1, 2) else 0
    elif catégorie in (4, 5, 6, 8):
        seuil = 2 if catégorie in (6, 8) and largeur_m > Fraction('1.30') else 1
        if catégorie == 5:
            maximum = 1
        elif catégorie == 6 and seuil == 2:
            maximum = 2
    elif catégorie == 7:
        seuil = 2 if feux_stop_arrière else 0
    else:
        return None
    infraction = not seuil <= feux_stop_arrière <= maximum
    return {
        'seuil_requis_feux_stop': seuil,
        'infraction_feux_stop': infraction,
        'contravention_troisième_classe': infraction and catégorie != 0,
        'contravention_première_classe': infraction and catégorie == 0,
        'immobilisation_possible': infraction and nuit_ou_visibilité_insuffisante,
    }


def r_r317_1(i):
    vehicule_agricole = i['vehicule_agricole']
    tracteur_enjambeur = i['tracteur_enjambeur']
    vitesse_max_construction_km_h = i['vitesse_max_construction_km_h']
    materiel_agricole_ou_tp = i['materiel_agricole_ou_tp']
    cyclomoteur_tricycle_quadricycle = i['cyclomoteur_tricycle_quadricycle']
    edpm = i['edpm']
    vehicule_special_armees = i['vehicule_special_armees']
    appreciation_compatible_caracteristiques = i['appreciation_compatible_caracteristiques']
    indicateur_present = i['indicateur_present']
    appreciation_indicateur_bien_en_vue = i['appreciation_indicateur_bien_en_vue']
    indicateur_en_bon_etat = i['indicateur_en_bon_etat']
    arrete_non_respecte = i['arrete_non_respecte']
    appreciation_immobilisation_justifiee = i['appreciation_immobilisation_justifiee']
    if vitesse_max_construction_km_h < 0:
        return None
    # « Hors les tracteurs enjambeurs » exclut ces tracteurs de la dispense agricole.
    dispense_agricole = vehicule_agricole and not (tracteur_enjambeur and vitesse_max_construction_km_h <= 30)
    exclu = (dispense_agricole or materiel_agricole_ou_tp or cyclomoteur_tricycle_quadricycle or (edpm and vitesse_max_construction_km_h <= 25)
             or (vehicule_special_armees and not appreciation_compatible_caracteristiques))
    manquement = not exclu and not (indicateur_present and appreciation_indicateur_bien_en_vue and indicateur_en_bon_etat)
    infraction = not exclu and (manquement or arrete_non_respecte)
    return {
        'exclu_indicateur_vitesse': exclu,
        'obligation_indicateur_vitesse': not exclu,
        'manquement_indicateur_vitesse': manquement,
        'infraction_indicateur_vitesse': infraction,
        'immobilisation_possible': infraction and appreciation_immobilisation_justifiee,
    }


def r_r318_10(i):
    voiture_ou_camionnette = i['voiture_ou_camionnette']
    substance_classe_danger_visee = i['substance_classe_danger_visee']
    appreciation_utilisation_non_limitee = i['appreciation_utilisation_non_limitee']
    utilisation_plomb_mercure_cadmium_chrome_non_conforme = i['utilisation_plomb_mercure_cadmium_chrome_non_conforme']
    appreciation_conception_demontable = i['appreciation_conception_demontable']
    composants_codifies = i['composants_codifies']
    return {
        'manquement_substances': voiture_ou_camionnette and ((substance_classe_danger_visee and appreciation_utilisation_non_limitee) or utilisation_plomb_mercure_cadmium_chrome_non_conforme),
        'manquement_demontage': voiture_ou_camionnette and not (appreciation_conception_demontable and composants_codifies),
    }


def r_r321_20(i):
    poids_max_autorise_kg = i['poids_max_autorise_kg']
    poids_max_declare_kg = i['poids_max_declare_kg']
    poids_essieu_autorise_kg = i['poids_essieu_autorise_kg']
    poids_essieu_declare_kg = i['poids_essieu_declare_kg']
    poids_roulant_autorise_kg = i['poids_roulant_autorise_kg']
    poids_roulant_declare_kg = i['poids_roulant_declare_kg']
    vehicule_moteur = i['vehicule_moteur']
    declaration_poids_faite = i['declaration_poids_faite']
    if min(poids_max_autorise_kg, poids_max_declare_kg, poids_essieu_autorise_kg, poids_essieu_declare_kg, poids_roulant_autorise_kg, poids_roulant_declare_kg) < 0:
        return None
    return {
        'limites_dans_declaration': poids_max_autorise_kg <= poids_max_declare_kg and poids_essieu_autorise_kg <= poids_essieu_declare_kg and (not vehicule_moteur or poids_roulant_autorise_kg <= poids_roulant_declare_kg),
        'manquement_declaration': not declaration_poids_faite,
    }


def r_r322_16(i):
    amende_forfaitaire_majoree = i['amende_forfaitaire_majoree']
    domicile_quitte = i['domicile_quitte']
    amende_payee = i['amende_payee']
    jour_envoi_avis = i['jour_envoi_avis']
    jour_de_decision = i['jour_de_decision']
    if jour_de_decision < jour_envoi_avis:
        return None
    mois_index = jour_envoi_avis.month - 1 + 4
    annee = jour_envoi_avis.year + mois_index // 12
    mois = mois_index % 12 + 1
    fin = datetime.date(annee, mois, min(jour_envoi_avis.day, calendar.monthrange(annee, mois)[1]))
    return {
        'opposition_possible': amende_forfaitaire_majoree and (domicile_quitte or (not amende_payee and jour_de_decision > fin)),
    }


def r_r323_12(i):
    conditions_non_respectees = i['conditions_non_respectees']
    urgence = i['urgence']
    duree_suspension_mois = i['duree_suspension_mois']
    if duree_suspension_mois < 0:
        return None
    # La sortie commune est vraie si au moins une des mesures est disponible.
    urgence_valide = urgence and 0 < duree_suspension_mois <= 2
    return {
        'retrait_suspension_possible': conditions_non_respectees or urgence_valide,
        'suspension_urgence_valide': urgence_valide,
    }


def r_r323_18_2(i):
    titre_professionnel_existe_dans_etat = i['titre_professionnel_existe_dans_etat']
    titre_professionnel_utilise = i['titre_professionnel_utilise']
    titre_formation_suivi_nom_lieu = i['titre_formation_suivi_nom_lieu']
    langue_titre_officielle = i['langue_titre_officielle']
    return {
        'titre_conforme': langue_titre_officielle and (titre_professionnel_utilise if titre_professionnel_existe_dans_etat else not titre_professionnel_utilise and titre_formation_suivi_nom_lieu),
    }


def r_r323_6(i):
    ptac_inferieur_ou_egal_3_5 = i['ptac_inferieur_ou_egal_3_5']
    categorie_m1_ou_n1 = i['categorie_m1_ou_n1']
    tracteur_7_3 = i['tracteur_7_3']
    marchandises_dangereuses = i['marchandises_dangereuses']
    categorie_m2_m3_n2_n3_o3_o4 = i['categorie_m2_m3_n2_n3_o3_o4']
    categorie_m1_ptac_superieur_3_5 = i['categorie_m1_ptac_superieur_3_5']
    navette_urbaine_ou_o2_passagers = i['navette_urbaine_ou_o2_passagers']
    categorie_l1e_a_l7e = i['categorie_l1e_a_l7e']
    return {
        'vehicule_leger': ptac_inferieur_ou_egal_3_5 and categorie_m1_ou_n1 and not (tracteur_7_3 or marchandises_dangereuses),
        'vehicule_lourd': tracteur_7_3 or marchandises_dangereuses or categorie_m2_m3_n2_n3_o3_o4 or categorie_m1_ptac_superieur_3_5 or navette_urbaine_ou_o2_passagers,
        'vehicule_deux_trois_roues': categorie_l1e_a_l7e,
    }


def r_r325_12(i):
    transfert_par_vehicule_enlevement = i['transfert_par_vehicule_enlevement']
    deux_roues_levees = i['deux_roues_levees']
    deplacement_commence = i['deplacement_commence']
    return {
        'commencement_execution': (transfert_par_vehicule_enlevement and deux_roues_levees) or deplacement_commence,
    }


def r_r325_23(i):
    mainlevee_effective = i['mainlevee_effective']
    return {
        'garde_juridique_gardien': not mainlevee_effective,
    }


def r_r325_26(i):
    infraction_consecutive = i['infraction_consecutive']
    pv_transmis_procureur_et_prefet = i['pv_transmis_procureur_et_prefet']
    rapport_transmis_prefet = i['rapport_transmis_prefet']
    return {
        'transmission_conforme': pv_transmis_procureur_et_prefet if infraction_consecutive else rapport_transmis_prefet,
    }


def r_r325_44(i):
    besoin_destruction = i['besoin_destruction']
    véhicule_hors_d_usage = i['véhicule_hors_d_usage']
    centre_vhu = i['centre_vhu']
    installation_autorisée_environnement = i['installation_autorisée_environnement']
    return {
        'destruction_conforme': not besoin_destruction or (centre_vhu if véhicule_hors_d_usage else installation_autorisée_environnement),
    }


def r_d326_15(i):
    usager_membre_expert = i['usager_membre_expert']
    usager_membre_assurance = i['usager_membre_assurance']
    annees_depuis_nomination = i['annees_depuis_nomination']
    if annees_depuis_nomination < 0:
        return None
    return {
        'nombre_membres_titulaires': 1 + 4 + 4 + 2 + 2,
        'incompatibilite_respectee': not (usager_membre_expert or usager_membre_assurance),
        'mandat_echu': annees_depuis_nomination >= 3,
    }


def r_r327_4(i):
    professionnel_acquéreur_véhicule_endommagé = i['professionnel_acquéreur_véhicule_endommagé']
    déclaration_envoyée = i['déclaration_envoyée']
    jours_depuis_achat = i['jours_depuis_achat']
    if jours_depuis_achat < 0:
        return None
    return {
        'déclaration_régulière': not professionnel_acquéreur_véhicule_endommagé or (déclaration_envoyée and jours_depuis_achat <= 15),
    }


def r_r328_4(i):
    observations_écrites_présentées = i['observations_écrites_présentées']
    mise_en_demeure_notifiée = i['mise_en_demeure_notifiée']
    délai_mise_en_demeure_écoulé = i['délai_mise_en_demeure_écoulé']
    mise_en_demeure_respectée = i['mise_en_demeure_respectée']
    sanction_prononcée = i['sanction_prononcée']
    montant_sanction_par_diffusion = i['montant_sanction_par_diffusion']
    nouveau_manquement_même_obligation = i['nouveau_manquement_même_obligation']
    appréciation_montant_proportionné = i['appréciation_montant_proportionné']
    années_depuis_manquement = i['années_depuis_manquement']
    sanction_motivée_notifiée = i['sanction_motivée_notifiée']
    if min(montant_sanction_par_diffusion, années_depuis_manquement) < 0:
        return None
    # Les entrées modélisent la possibilité de présenter des observations par leur présentation.
    # Le temps est compté depuis le dernier point de départ applicable, faute d'entrée d'interruption.
    plafond = 100000 if nouveau_manquement_même_obligation else 50000
    dans_delai = années_depuis_manquement < 3
    possible = observations_écrites_présentées and mise_en_demeure_notifiée and délai_mise_en_demeure_écoulé and not mise_en_demeure_respectée and dans_delai
    procedure = (not mise_en_demeure_notifiée or observations_écrites_présentées) and (not sanction_prononcée or (possible and sanction_motivée_notifiée))
    return {
        'procédure_régulière': procedure,
        'sanction_possible': possible,
        'plafond_respecté': not sanction_prononcée or montant_sanction_par_diffusion <= plafond,
        'sanction_proportionnée': not sanction_prononcée or appréciation_montant_proportionné,
        'prescription_respectée': dans_delai,
        'recours_pleine_juridiction': sanction_prononcée,
    }


def r_r330_5(i):
    personne_visee_par_l330_4 = i['personne_visee_par_l330_4']
    demande_formulée = i['demande_formulée']
    return {
        'communication_par_ministere_ou_services': personne_visee_par_l330_4 and demande_formulée,
    }


def r_r343_2(i):
    vehicule_transport_marchandises = i['vehicule_transport_marchandises']
    transport_en_commun = i['transport_en_commun']
    poids_total_autorise_tonnes = i['poids_total_autorise_tonnes']
    conducteur_respecte_immobilisation = i['conducteur_respecte_immobilisation']
    infraction_r343_3_prescrite = i['infraction_r343_3_prescrite']
    appréciation_nécessité_faire_cesser_sans_delai = i['appréciation_nécessité_faire_cesser_sans_delai']
    agent_habilite_opj_contraventions = i['agent_habilite_opj_contraventions']
    policier_adjoint_ou_volontaire = i['policier_adjoint_ou_volontaire']
    motif_1_2_10_r343_3 = i['motif_1_2_10_r343_3']
    conducteur_qualifie_present = i['conducteur_qualifie_present']
    motif_etat_ou_equipement = i['motif_etat_ou_equipement']
    accompagnement_securite = i['accompagnement_securite']
    remorquage_professionnel_autorise = i['remorquage_professionnel_autorise']
    motif_13_visite_technique = i['motif_13_visite_technique']
    infraction_non_cessee_au_depart_agent = i['infraction_non_cessee_au_depart_agent']
    appréciation_plus_brefs_delais = i['appréciation_plus_brefs_delais']
    proces_verbal_etabli = i['proces_verbal_etabli']
    circonstance_motivante_cessee = i['circonstance_motivante_cessee']
    agent_prescripteur_present = i['agent_prescripteur_present']
    opj_saisi = i['opj_saisi']
    justification_cessation_fournie = i['justification_cessation_fournie']
    heures_depuis_immobilisation = i['heures_depuis_immobilisation']
    double_fiche_remis = i['double_fiche_remis']
    if min(poids_total_autorise_tonnes, heures_depuis_immobilisation) < 0:
        return None
    lourd = (vehicule_transport_marchandises and poids_total_autorise_tonnes > Fraction(7, 2)) or transport_en_commun
    infraction = infraction_r343_3_prescrite and not conducteur_respecte_immobilisation
    prescription = infraction_r343_3_prescrite and appréciation_nécessité_faire_cesser_sans_delai and (agent_habilite_opj_contraventions or policier_adjoint_ou_volontaire)
    # L'entrée de prescription indique qu'une immobilisation est déjà en cours.
    justificatifs = infraction_r343_3_prescrite and infraction_non_cessee_au_depart_agent and opj_saisi
    cause_cessee = infraction_r343_3_prescrite and circonstance_motivante_cessee
    return {
        'contravention_5e_classe_immobilisation': infraction and lourd,
        'contravention_4e_classe_immobilisation': infraction and not lourd,
        'prescription_opj_ou_agent_habilite': prescription,
        'poursuite_avec_conducteur_qualifie': infraction_r343_3_prescrite and motif_1_2_10_r343_3 and conducteur_qualifie_present,
        'stationnement_par_agents': infraction_r343_3_prescrite and motif_1_2_10_r343_3 and not conducteur_qualifie_present,
        'immobilisation_differee_au_lieu_reparation': infraction_r343_3_prescrite and motif_etat_ou_equipement and (accompagnement_securite or remorquage_professionnel_autorise),
        'visite_technique_requise': infraction_r343_3_prescrite and motif_13_visite_technique,
        'carte_grise_remise_opj': justificatifs and poids_total_autorise_tonnes <= Fraction(7, 2) and not lourd,
        'pieces_administratives_remises_opj': justificatifs and lourd,
        'transmission_pv_conforme': infraction_r343_3_prescrite and appréciation_plus_brefs_delais and proces_verbal_etabli,
        'immobilisation_maintenue': infraction_r343_3_prescrite and not circonstance_motivante_cessee,
        'levee_par_agent': cause_cessee and agent_prescripteur_present,
        'levee_par_opj': cause_cessee and not agent_prescripteur_present and opj_saisi and justification_cessation_fournie,
        'conversion_en_fourriere_possible': infraction_r343_3_prescrite and opj_saisi and not justification_cessation_fournie and heures_depuis_immobilisation >= 48,
        'circulation_vers_residence_autorisee': cause_cessee and double_fiche_remis,
    }


def r_r412_7(i):
    circule_sur_trottoir = i['circule_sur_trottoir']
    nécessité_absolue = i['nécessité_absolue']
    franchit_pour_accès_riverain_ou_accès_non_ouvert = i['franchit_pour_accès_riverain_ou_accès_non_ouvert']
    franchit_pour_rejoindre_chaussée_aménagée = i['franchit_pour_rejoindre_chaussée_aménagée']
    engin_entretien_trottoir_mission_sans_disposition_contraire = i['engin_entretien_trottoir_mission_sans_disposition_contraire']
    entretien_voies_bandes_pistes_voies_vertes_mission = i['entretien_voies_bandes_pistes_voies_vertes_mission']
    collecte_ordures_bande_cyclable_même_sens = i['collecte_ordures_bande_cyclable_même_sens']
    circule_sur_voie_réservée_hors_catégorie = i['circule_sur_voie_réservée_hors_catégorie']
    motorisé_en_aire_piétonne = i['motorisé_en_aire_piétonne']
    cas_R411_3_autorisé = i['cas_R411_3_autorisé']
    motorisé_sur_voie_verte = i['motorisé_sur_voie_verte']
    cas_R411_3_2_autorisé = i['cas_R411_3_2_autorisé']
    trottoir = circule_sur_trottoir and not (nécessité_absolue or franchit_pour_accès_riverain_ou_accès_non_ouvert or franchit_pour_rejoindre_chaussée_aménagée or engin_entretien_trottoir_mission_sans_disposition_contraire)
    voie_reservee = circule_sur_voie_réservée_hors_catégorie and not (entretien_voies_bandes_pistes_voies_vertes_mission or collecte_ordures_bande_cyclable_même_sens)
    aire = motorisé_en_aire_piétonne and not cas_R411_3_autorisé
    voie_verte = motorisé_sur_voie_verte and not (cas_R411_3_2_autorisé or entretien_voies_bandes_pistes_voies_vertes_mission)
    infraction = trottoir or voie_reservee or aire or voie_verte
    return {
        'infraction': infraction,
        'classe_de_contravention': 4 if infraction else None,
    }


def r_r412_38(i):
    traversée_réglée_par_feux_piétons = i['traversée_réglée_par_feux_piétons']
    piéton_engagé_au_vert = i['piéton_engagé_au_vert']
    traversée_réglée_par_agent = i['traversée_réglée_par_agent']
    piéton_engagé_au_signal_agent = i['piéton_engagé_au_signal_agent']
    return {
        'manquement_feu_piéton': traversée_réglée_par_feux_piétons and not piéton_engagé_au_vert,
        'manquement_signal_agent': traversée_réglée_par_agent and not piéton_engagé_au_signal_agent,
    }


def r_r412_47(i):
    avertissement_non_donné = i['avertissement_non_donné']
    changement_de_direction_animaux = i['changement_de_direction_animaux']
    infraction = avertissement_non_donné and changement_de_direction_animaux
    return {
        'infraction': infraction,
        'classe_de_contravention': 2 if infraction else None,
    }


def r_r413_12_1(i):
    ensemble_agricole_moteur_et_remorqué = i['ensemble_agricole_moteur_et_remorqué']
    chaque_véhicule_réceptionné_40_km_h = i['chaque_véhicule_réceptionné_40_km_h']
    largeur_hors_tout_mètres = i['largeur_hors_tout_mètres']
    if largeur_hors_tout_mètres < 0:
        return None
    vitesse = 40 if chaque_véhicule_réceptionné_40_km_h and largeur_hors_tout_mètres <= Fraction('2.55') else 25
    return {
        'vitesse_maximale_km_h': vitesse if ensemble_agricole_moteur_et_remorqué else None,
    }


def r_r413_6(i):
    nouveau_permis_sans_epreuve_pratique = i['nouveau_permis_sans_epreuve_pratique']
    conducteur_vehicule_militaire = i['conducteur_vehicule_militaire']
    vehicule_services_incendie_secours_ou_securite_civile = i['vehicule_services_incendie_secours_ou_securite_civile']
    return {
        'exclusion_r413_5': nouveau_permis_sans_epreuve_pratique or conducteur_vehicule_militaire or vehicule_services_incendie_secours_ou_securite_civile,
    }


def r_r414_2(i):
    appréciation_croisement_difficile = i['appréciation_croisement_difficile']
    largeur_metres = i['largeur_metres']
    longueur_metres = i['longueur_metres']
    transport_en_commun_agglo = i['transport_en_commun_agglo']
    vehicule_interet_general_avertisseurs = i['vehicule_interet_general_avertisseurs']
    transport_exceptionnel_ou_accompagnement = i['transport_exceptionnel_ou_accompagnement']
    ralentit_ou_s_arrete = i['ralentit_ou_s_arrete']
    if min(largeur_metres, longueur_metres) < 0:
        return None
    refuse = appréciation_croisement_difficile and not ralentit_ou_s_arrete
    # L'interface ne détaille ni le véhicule plus petit ni la qualité du conducteur du transport exceptionnel.
    gabarit = refuse and not transport_en_commun_agglo and (largeur_metres > 2 or longueur_metres > 7)
    prioritaire = refuse and (vehicule_interet_general_avertisseurs or transport_exceptionnel_ou_accompagnement)
    return {
        'infraction_gabarit_large_ou_long': gabarit,
        'infraction_passage_interet_general': prioritaire,
        'classe_contravention': 4 if gabarit or prioritaire else 0,
    }


def r_r415_10(i):
    aborde_carrefour_giratoire = i['aborde_carrefour_giratoire']
    usager_circulant_sur_anneau = i['usager_circulant_sur_anneau']
    cede_passage = i['cede_passage']
    infraction = aborde_carrefour_giratoire and usager_circulant_sur_anneau and not cede_passage
    return {
        'infraction_priorite_giratoire': infraction,
        'classe_contravention': 4 if infraction else 0,
        'suspension_max_ans_si_infraction': 3 if infraction else 0,
        'points_retires_si_infraction': 4 if infraction else 0,
    }


def r_r416_1(i):
    en_agglomeration = i['en_agglomeration']
    avertisseur_utilise = i['avertisseur_utilise']
    appréciation_danger_immediat = i['appréciation_danger_immediat']
    appréciation_avertissement_necessaire = i['appréciation_avertissement_necessaire']
    signal_prolonge_au_dela_necessaire = i['signal_prolonge_au_dela_necessaire']
    motif_permis = appréciation_danger_immediat if en_agglomeration else appréciation_avertissement_necessaire
    infraction = avertisseur_utilise and (not motif_permis or signal_prolonge_au_dela_necessaire)
    return {
        'infraction_avertisseur': infraction,
        'classe_contravention': 2 if infraction else 0,
    }


def r_r416_5(i):
    vehicule_a_moteur = i['vehicule_a_moteur']
    en_circulation = i['en_circulation']
    feux_route_allumes = i['feux_route_allumes']
    arret_ou_stationnement = i['arret_ou_stationnement']
    feux_croisement_imposes_code = i['feux_croisement_imposes_code']
    absence = vehicule_a_moteur and en_circulation and not feux_route_allumes and not feux_croisement_imposes_code
    arret = vehicule_a_moteur and arret_ou_stationnement and feux_route_allumes
    return {
        'infraction_feux_route_absents': absence,
        'infraction_feux_route_a_l_arret': arret,
        'classe_contravention': 4 if absence or arret else 0,
    }


def r_r417_3_1(i):
    stationnement_soumis_redevance = i['stationnement_soumis_redevance']
    justificatif_avant_lisible = i['justificatif_avant_lisible']
    justificatif_transmis_dematerialise = i['justificatif_transmis_dematerialise']
    return {
        'justificatif_manquant_sans_sanction': stationnement_soumis_redevance and not (justificatif_avant_lisible or justificatif_transmis_dematerialise),
    }


def r_r417_13(i):
    zone_touristique = i['zone_touristique']
    surface_max_m2 = i['surface_max_m2']
    stationnement_genant_pv = i['stationnement_genant_pv']
    duree_apres_proces_verbal_heures = i['duree_apres_proces_verbal_heures']
    if min(surface_max_m2, duree_apres_proces_verbal_heures) < 0:
        return None
    abusif = zone_touristique and surface_max_m2 > 20 and stationnement_genant_pv and duree_apres_proces_verbal_heures > 2
    return {
        'stationnement_abusif_zone_touristique': abusif,
        'classe_contravention': 4 if abusif else 0,
    }


def r_r419_1(i):
    peage_regulier = i['peage_regulier']
    autorisation_speciale = i['autorisation_speciale']
    refus_ou_evasion = i['refus_ou_evasion']
    conducteur = i['conducteur']
    sans_barriere = i['sans_barriere']
    continu_meme_sens_meme_vehicule = i['continu_meme_sens_meme_vehicule']
    paiement = peage_regulier and not autorisation_speciale
    contravention = paiement and refus_ou_evasion and conducteur
    # En flux libre, la continuité détermine si la séquence relève d'un trajet unique.
    return {
        'paiement_du': paiement,
        'contravention_peage': contravention,
        'trajet_retenu': not sans_barriere or continu_meme_sens_meme_vehicule,
    }


def r_r422_3(i):
    conducteur = i['conducteur']
    materiel_circulant_normalement = i['materiel_circulant_normalement']
    tramway_guide_rails = i['tramway_guide_rails']
    engage_passage_niveau = i['engage_passage_niveau']
    risque_immobilisation = i['risque_immobilisation']
    barrieres_ou_demi_barrieres = i['barrieres_ou_demi_barrieres']
    barrieres_fermees_ou_mouvement = i['barrieres_fermees_ou_mouvement']
    signal_lumineux = i['signal_lumineux']
    absence_train_verifiee = i['absence_train_verifiee']
    passage_garde = i['passage_garde']
    injonction_garde_respectee = i['injonction_garde_respectee']
    entrave_fermeture = i['entrave_fermeture']
    train_approche = i['train_approche']
    voie_degagee_immediatement = i['voie_degagee_immediatement']
    troupeau = i['troupeau']
    mesures_interruption_rapide = i['mesures_interruption_rapide']
    immobilisation_forcee = i['immobilisation_forcee']
    obstruction_levee = i['obstruction_levee']
    agents_prevenus_sans_delai = i['agents_prevenus_sans_delai']
    franchissement = engage_passage_niveau and ((conducteur and risque_immobilisation) or (barrieres_ou_demi_barrieres and barrieres_fermees_ou_mouvement)
                            or (not (barrieres_ou_demi_barrieres or signal_lumineux) and not absence_train_verifiee))
    faute_passage = franchissement or (passage_garde and (not injonction_garde_respectee or entrave_fermeture))
    degagement = conducteur and train_approche and not voie_degagee_immediatement
    faute_troupeau = conducteur and troupeau and not mesures_interruption_rapide
    obstruction = conducteur and immobilisation_forcee and not (obstruction_levee or agents_prevenus_sans_delai)
    infraction = conducteur and (faute_passage or degagement or faute_troupeau or obstruction)
    # Le stage est une peine encourue, représentée par le booléen prévu par l'interface.
    return {
        'priorite_ferroviaire': materiel_circulant_normalement and not tramway_guide_rails,
        'faute_passage_niveau': faute_passage,
        'faute_degagement': degagement,
        'faute_troupeau': faute_troupeau,
        'faute_obstruction': obstruction,
        'contravention_quatrieme_classe': infraction,
        'suspension_permis_max_ans': 3 if infraction else 0,
        'interdiction_conduire_max_ans': 3 if infraction else 0,
        'points_retires': 4 if infraction else 0,
        'stage_sensibilisation_obligatoire': infraction,
    }


def r_r435_2(i):
    machine_2_essieux_agri_forest = i['machine_2_essieux_agri_forest']
    depasse_limites_poids = i['depasse_limites_poids']
    poids_total_t = i['poids_total_t']
    charge_essieu_t = i['charge_essieu_t']
    non_respect_regles_arrete = i['non_respect_regles_arrete']
    if min(poids_total_t, charge_essieu_t) < 0:
        return None
    regime = machine_2_essieux_agri_forest and depasse_limites_poids and poids_total_t <= 26 and charge_essieu_t <= 14
    return {
        'regime_particulier_r435_2': regime,
        'contravention_quatrieme_classe': regime and non_respect_regles_arrete,
    }
