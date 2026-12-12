"""Référence de l'article R421-4 (LEGIARTI000006842315), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre2/chapitre1/article_r421-4.catala_fr"


def ref(i):
    obligation = bool(
        i["conducteur"] and i["sur_autoroute"] and (
            (i["bretelle_sortie_annoncee"] and i["veut_bretelle_sortie"])
            or (i["bifurcation_annoncee"] and i["veut_branche_bifurcation"])
        )
    )
    contravention = bool(obligation and not i["voie_atteinte_avant_signaux"])
    return {
        "obligation_changer_voie": obligation,
        "contravention_deuxieme_classe": contravention,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
