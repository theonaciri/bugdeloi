"""Référence de l'article R419-1 (LEGIARTI000042593605), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre9/article_r419-1.catala_fr"


def ref(i):
    paiement = bool(i["peage_regulier"] and not i["autorisation_speciale"])
    if i["sans_barriere"]:
        trajet = bool(i["continu_meme_sens_meme_vehicule"])
    else:
        trajet = True
    contravention = bool(paiement and i["conducteur"] and i["refus_ou_evasion"])
    return {
        "paiement_du": paiement,
        "contravention_peage": contravention,
        "trajet_retenu": trajet,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
