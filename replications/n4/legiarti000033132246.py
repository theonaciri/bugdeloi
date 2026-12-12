"""Référence de l'article R431-1-1 (LEGIARTI000033132246), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre1/article_r431-1-1.catala_fr"


def ref(i):
    manquement = bool(
        i["cycle_conducteur_ou_passager"]
        and i["hors_agglomeration"]
        and i["circule_nuit_ou_visibilite_insuffisante"]
        and not i["porte_gilet_conforme"]
    )
    return {"contravention_deuxieme_classe": manquement}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
