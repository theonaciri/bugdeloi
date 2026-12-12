"""Référence de l'article R411-21-1 (LEGIARTI000029220526), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-21-1.catala_fr"


def ref(i):
    infraction = bool(i["interdiction_temporaire_non_respectee"])
    descente_ou_tunnel = i["descente_dangereuse_ou_tunnel_sans_evitement"]
    limitee = bool(infraction and i["limitation_prononcee"])
    return {
        "contravention_4e_classe": bool(infraction and not descente_ou_tunnel),
        "contravention_5e_classe": bool(infraction and descente_ou_tunnel),
        "suspension_permis_possible": infraction,
        "suspension_limitee_hors_activite_pro": limitee,
        "reduction_3_points_de_plein_droit": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
