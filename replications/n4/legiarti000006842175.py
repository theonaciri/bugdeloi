"""Référence de l'article R412-51 (LEGIARTI000006842175), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section8/article_r412-51.catala_fr"


def ref(i):
    infraction = bool(
        i["objet_placé_sur_voie_ou_abords_troublant"]
        and i["injonction_d_enlèvement_donnée"]
        and not i["injonction_obtempérée"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
