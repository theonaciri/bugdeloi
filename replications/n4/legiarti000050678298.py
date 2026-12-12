"""Référence de l'article R431-7 (LEGIARTI000050678298), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre1/article_r431-7.catala_fr"


def ref(i):
    if i["nombre_de_front"] < 0:
        return None
    cycle = bool(i["conducteur"] and i["cycle_deux_roues_sans_remorque"])
    trop_de_front = bool(i["nombre_de_front"] > 2)
    file_requise = bool(
        (not i["zone_exceptee_file"])
        and (i["jour_tombe"] or i["circulation_exige_file"] or i["depassement_annonce"])
        and not i["file_simple_mise"]
    )
    return {
        "contravention_deuxieme_classe": bool(cycle and (trop_de_front or file_requise)),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
