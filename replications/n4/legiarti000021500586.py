"""Référence de l'article R317-25 (LEGIARTI000021500586), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section6/article_r317-25.catala_fr"


def ref(i):
    # R. 317-25 : véhicules d'apprentissage. Exclus : apprentissage anticipé, supervisé ou encadré.
    soumis = i["apprentissage_vehicule"] and not i["apprentissage_anticipe_supervisee_encadree"]
    exclu_ret = i["exclu_retroviseurs_double_commande"]
    exclu_pan = i["exclu_panneau_toit"]
    retro_manque = (
        not i["retro_interieur_eleve"]
        or not i["retro_ext_gauche_eleve"]
        or not i["retro_ext_droit_eleve"]
        or (i["retro_interieur_conducteur_regl"] and not i["retro_interieur_enseignant"])
        or not i["retro_ext_droit_enseignant"]
    )
    manq_retro = soumis and not exclu_ret and retro_manque
    manq_dc = soumis and not exclu_ret and not i["dispositif_double_commande"]
    manq_pan = soumis and not exclu_pan and not i["panneau_ou_inscriptions_presents"]
    manq_gilet = soumis and exclu_pan and (
        not i["gilet_eleve"] or (i["enseignant_assis_arriere"] and not i["gilet_enseignant"])
    )
    manq_suiveur = soumis and (
        (i["suiveur_quatre_roues"] and not i["panneau_toit_suiveur"])
        or (i["suiveur_deux_trois_roues"] and not i["gilet_suiveur"])
    )
    infraction = manq_retro or manq_dc or manq_pan or manq_gilet or manq_suiveur or (
        soumis and i["arrete_non_respecte"]
    )
    return {
        "apprentissage_soumis": soumis,
        "manquement_retroviseurs": manq_retro,
        "manquement_double_commande": manq_dc,
        "manquement_panneau": manq_pan,
        "manquement_gilet": manq_gilet,
        "manquement_suiveur": manq_suiveur,
        "infraction_apprentissage": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
