"""Référence de l'article L234-1 (LEGIARTI000054724895), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre4/article_l234-1.catala_fr"


def ref(i):
    # Texte : 0,80 g/l de sang ou 0,40 mg/l d'air expiré (égal ou supérieur) ; 3 ans et 9 000 € ;
    # applicable à l'accompagnateur d'un élève conducteur (V).
    sang = Fraction(i["alcool_sang_g_l"])
    air = Fraction(i["alcool_air_mg_l"])
    if sang < 0 or air < 0:
        return None
    seuil = bool(sang >= Fraction("0.80") or air >= Fraction("0.40"))
    delit = bool((i["est_conducteur"] or i["est_accompagnateur_eleve"]) and seuil)
    return {
        "delit": delit,
        "emprisonnement_ans": 3 if delit else 0,
        "amende": Fraction(9000) if delit else Fraction(0),
        "immobilisation_prescrite": bool(delit and i["appréciation_immobilisation"]),
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
