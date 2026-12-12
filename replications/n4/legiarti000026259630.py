"""Référence de l'article R422-5 (LEGIARTI000026259630), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre2/chapitre2/article_r422-5.catala_fr"


def ref(i):
    infraction = bool(
        i["activite_depannage"]
        and i["ouvrage_art_concede_ou_dependance"]
        and not i["agrement_prefectoral"]
    )
    return {"infraction_depannage_sans_agrement": infraction}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
