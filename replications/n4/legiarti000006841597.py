"""Référence de l'article R312-12 (LEGIARTI000006841597), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section2/article_r312-12.catala_fr"


def ref(i):
    # Trains routiers : écart (distance brute - distance moteur/remorque) <= 15,65 m ; distance brute <= 16,40 m.
    # Hors trains routiers : non applicable, conformité vraie par défaut (à confirmer).
    if not i["train_routier"]:
        return {"respect_limite_1_conforme": True, "respect_limite_2_conforme": True, "amende_cinquième_classe": False}
    brute = i["distance_brute_mètres"]
    ecart = brute - i["distance_entre_moteur_et_remorque_mètres"]
    conf1 = bool(ecart <= Fraction("15.65"))
    conf2 = bool(brute <= Fraction("16.40"))
    amende5 = bool(ecart > Fraction("15.65") * Fraction("1.2")) or bool(brute > Fraction("16.40") * Fraction("1.2"))
    return {
        "respect_limite_1_conforme": conf1,
        "respect_limite_2_conforme": conf2,
        "amende_cinquième_classe": amende5,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
