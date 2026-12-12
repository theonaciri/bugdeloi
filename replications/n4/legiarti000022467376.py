"""Référence de l'article R435-1 (LEGIARTI000022467376), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre5/section1/article_r435-1.catala_fr"


def ref(i):
    longueur = i["longueur_m"]
    largeur = i["largeur_m"]
    depasse = bool(
        i["depasse_limites_livre3"]
        or (i["machine_automotrice_ou_remorquee"] and largeur > Fraction("2.55"))
    )
    regime = bool(depasse and longueur <= 25 and largeur <= Fraction("4.5"))
    return {
        "regime_particulier_r435_1": regime,
        "contravention_quatrieme_classe": bool(i["non_respect_regles_arrete"] and regime),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
