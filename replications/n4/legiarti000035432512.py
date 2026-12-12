"""Référence de l'article R411-30 (LEGIARTI000035432512), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section5/article_r411-30.catala_fr"


def ref(i):
    return {
        "priorite_applicable": bool(i["priorite_accordee"] and i["signalisation_conforme_arrete"]),
        "contravention_4e_classe": bool(i["restriction_epreuve_non_respectee"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
