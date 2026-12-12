"""Référence de l'article R323-6 (LEGIARTI000043928389), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre3/section2/article_r323-6.catala_fr"


def ref(i):
    leger_base = i["ptac_inferieur_ou_egal_3_5"] and i["categorie_m1_ou_n1"]
    vehicule_leger = bool(leger_base and not i["tracteur_7_3"] and not i["marchandises_dangereuses"])
    vehicule_lourd = bool(
        i["categorie_m2_m3_n2_n3_o3_o4"]
        or i["tracteur_7_3"]
        or i["marchandises_dangereuses"]
        or i["categorie_m1_ptac_superieur_3_5"]
        or i["navette_urbaine_ou_o2_passagers"]
    )
    return {
        "vehicule_leger": vehicule_leger,
        "vehicule_lourd": vehicule_lourd,
        "vehicule_deux_trois_roues": bool(i["categorie_l1e_a_l7e"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
