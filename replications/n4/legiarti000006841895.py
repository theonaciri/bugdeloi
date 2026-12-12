"""Référence de l'article R325-12 (LEGIARTI000006841895), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre5/section3/sous-section1/article_r325-12.catala_fr"


def ref(i):
    commencement = bool(
        (i["transfert_par_vehicule_enlevement"] and i["deux_roues_levees"]) or i["deplacement_commence"]
    )
    return {"commencement_execution": commencement}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
