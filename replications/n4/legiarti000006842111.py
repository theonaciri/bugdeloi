"""Référence de l'article R412-2 (LEGIARTI000006842111), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section1/article_r412-2.catala_fr"


def ref(i):
    if i["véhicule_9_places_ou_moins"]:
        ceinture_passager_mineur = bool(i["passager_moins_18_ans"] and not i["maintenu_par_retenue_ou_ceinture"])
        siege_sans_ceinture = bool(i["siège_sans_ceinture"] and i["enfant_moins_3_ans_transporté_sur_siège"])
    else:
        ceinture_passager_mineur = False
        siege_sans_ceinture = False
    retenue_enfant_ok = bool(
        (i["enfant_retenu_par_système_homologué"] and i["appréciation_système_adapté_morphologie_poids"])
        or i["morphologie_adaptée_ceinture"]
        or i["certificat_exemption_valide"]
        or i["transporté_taxi_ou_transport_commun"]
    )
    retenue_enfant_manquante = bool(i["enfant_moins_10_ans"] and not retenue_enfant_ok)
    infraction = bool(ceinture_passager_mineur or siege_sans_ceinture or retenue_enfant_manquante)
    return {
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
