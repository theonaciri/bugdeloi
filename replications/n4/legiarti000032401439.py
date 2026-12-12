"""Référence de l'article R317-26 (LEGIARTI000032401439), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section6/article_r317-26.catala_fr"


def ref(i):
    # R. 317-26 : dispositifs antiprojections des véhicules de catégories N et O.
    obligation = i["categorie_n_o"]
    infraction = obligation and (not i["antiprojection_homologue_present"] or i["arrete_non_respecte"])
    return {"infraction_antiprojection": infraction}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
