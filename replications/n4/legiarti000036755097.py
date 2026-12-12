"""Référence de l'article R322-3 (LEGIARTI000036755097), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre2/section1/article_r322-3.catala_fr"


def ref(i):
    titre = bool(
        i["titre_provisoire_ou_coupon"]
        or i["certificat_w_garage"]
        or i["certificat_ww_dptc"]
        or i["certificat_transit_ou_ue"]
    )
    infraction = bool(i["utilisation_titre_provisoire"] and not i["utilisation_conforme"])
    return {
        "circulation_sous_titre_provisoire": titre,
        "infraction_quatrieme_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
