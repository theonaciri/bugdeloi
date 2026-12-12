"""Référence de l'article R413-17 (LEGIARTI000047794480), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre3/section2/article_r413-17.catala_fr"


def ref(i):
    cas_presents = [
        i["cas_1_piétons_cyclistes"],
        i["cas_1_bis_véhicule_immobilisé_feux"],
        i["cas_2_convoi_arrêt"],
        i["cas_3_transport_enfants_ou_commun"],
        i["appréciation_route_non_dégagée_ou_glissante"],
        i["cas_5_visibilité_insuffisante"],
        i["cas_6_virage"],
        i["cas_7_descente_rapide"],
        i["cas_8_route_étroite_encombrée"],
        i["cas_9_sommet_ou_intersection"],
        i["cas_10_éclairage_spécial"],
        i["cas_11_animaux"],
    ]
    infraction = bool(
        i["appréciation_non_maître_de_sa_vitesse"]
        or (i["non_réduction_vitesse_dans_cas"] and any(cas_presents))
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
