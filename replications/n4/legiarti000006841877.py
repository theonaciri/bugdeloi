"""Référence de l'article R325-2 (LEGIARTI000006841877), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre5/section2/article_r325-2.catala_fr"


def ref(i):
    infraction = not i["vehicule_reste_sur_place"]
    cinquieme = bool(infraction and (i["transport_marchandises_plus_3_5_t"] or i["transport_en_commun"]))
    quatrieme = bool(infraction and not cinquieme)
    return {
        "infraction_immobilisation": bool(infraction),
        "infraction_cinquieme_classe": cinquieme,
        "infraction_quatrieme_classe": quatrieme,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
