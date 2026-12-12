"""Référence de l'article R322-9 (LEGIARTI000046669818), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre2/section1/article_r322-9.catala_fr"


def ref(i):
    if i["certificat_remis"] and i["certificat_absent"]:
        return None
    remise = bool(
        (i["certificat_remis"] and i["mention_destruction_et_signature"])
        or (i["certificat_absent"] and i["justificatif_remis"])
    )
    centre = i["declaration_centre_vhu_electronique"]
    return {
        "remise_conforme": remise,
        "immatriculation_annulee": bool(centre),
        "infraction_centre_vhu": bool(not i["certificat_destruction_delivre"] or not centre),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
