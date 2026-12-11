"""Mutations unitaires des règles, avec les tests Catala originaux comme témoins."""
import json
from pathlib import Path
import re
import subprocess
import tempfile

# Les cibles sont cherchées dans le code des règles, avant la suite #[test].
# Format : (id, description, old, new, expected_count).
MUTANTS = [
    ("M01", "CGI 197 I.1, première borne abaissée (mutation groupée sur 3 seuils)", "11600,0", "11500,0", 3),
    ("M02", "CGI 193, revenu sans arrondi", "arrondi de revenu_net_imposable", "revenu_net_imposable", 1),
    ("M03", "CGI 194 I, demi-part à partir du troisième enfant", ")) * 1,0", ")) * 0,5", 1),
    ("M04", "CGI 194 II, majoration du parent isolé supprimée", "si parent_isolé alors 0,5", "si parent_isolé alors 0,0", 1),
    ("M05", "CGI 197 I.2, plafonnement supprimé",
     "    impôt_référence_euros - plafond_avantage_qf / 1€\n", "    impôt_brut_euros\n", 1),
    ("M06a", "CGI 197 I.2, ancien plafond par demi-part (régime général)",
     "demi_parts_supp * 1 807€\n", "demi_parts_supp * 1 759€\n", 1),
    ("M06b", "CGI 197 I.2, ancien plafond par demi-part (veuf)",
     "demi_parts_supp * 1 807€ + 2 011€", "demi_parts_supp * 1 759€ + 2 011€", 1),
    ("M06c", "CGI 197 I.2, ancien plafond par demi-part (parent isolé)",
     "(demi_parts_supp - 2,0) * 1 807€", "(demi_parts_supp - 2,0) * 1 759€", 1),
    ("M07", "CGI 197 I.2, réduction supplémentaire du veuf supprimée", " + 2 011€", "", 1),
    ("M08", "CGI 197 I.3, réduction de 30 % supprimée", " * 30% dans", " * 0% dans", 1),
    ("M09", "CGI 197 I.3, plafond de 4 050 € supprimé", "si r40 > 4 050€ alors 4 050€ sinon r40", "r40", 1),
    ("M10", "CGI 197 I.4.a, impôt net sans déduction de la décote", " égal à impôt_après_réfaction - décote\n",
     " égal à impôt_après_réfaction\n", 1),
    ("M11", "CGI 197 I.4.a, décote à 45 %", " * 45,25%", " * 45%", 1),
    ("M12", "CGI 197 I.4.a, forfait de décote du célibataire appliqué au couple", "-- ImpositionCommune : 1 483€",
     "-- ImpositionCommune : 897€", 1),
    ("M13", "CGI 1657 1 bis, recouvrement dès le premier euro", "si impôt_arrondi_euro < 61€",
     "si impôt_arrondi_euro < 0€", 1),
    ("M14", "CGI 1657 1 bis, recouvrement à partir de 62 €", "si impôt_arrondi_euro < 61€",
     "si impôt_arrondi_euro <= 61€", 1),
    ("M15", "CGI 1657 1, cotisation avec arrondi intermédiaire au centime", "1€ * (arrondi de impôt_après_plafond_qf_euros)",
     "arrondi de impôt_après_plafond_qf", 1),
    ("M16", "CGI 197 I.3 et I.4.a, décote calculée avant la réfaction", "(décimal de impôt_après_réfaction) * 45,25%",
     "(décimal de impôt_plafonné_arrondi) * 45,25%", 1),
]


def clerk(command, path):
    return subprocess.run(
        ["clerk", command, "--color=never", path.name],
        cwd=path.parent, capture_output=True, text=True, timeout=30
    )


def suite(run):
    result = re.search(r"Interpreted\s+\d+\s+(\d+)\s+(\d+)", run.stdout + run.stderr)
    if not result:
        raise RuntimeError(run.stdout + run.stderr)
    return tuple(map(int, result.groups()))


name = "noyau_ir.catala_fr"
original = Path("/work", name).read_text(encoding="utf-8")
rules, separator, tests = original.partition("#[test]")
with tempfile.TemporaryDirectory() as workdir:
    path = Path(workdir, name)
    path.write_text(original, encoding="utf-8")
    baseline = clerk("test", path)
    passed, total = suite(baseline)
    if baseline.returncode != 0 or passed != total or total == 0:
        raise RuntimeError(baseline.stdout + baseline.stderr)

    details = []
    for mid, description, old, new, expected_count in MUTANTS:
        actual = rules.count(old)
        if actual != expected_count:
            raise RuntimeError(f"Nombre d'occurrences inattendu pour {mid}: {actual} != {expected_count} ({old!r})")
        path.write_text(rules.replace(old, new) + separator + tests, encoding="utf-8")
        check = clerk("typecheck", path)
        if check.returncode != 0:
            raise RuntimeError(f"{mid}: {check.stdout}{check.stderr}")
        result = clerk("test", path)
        passed, executed = suite(result)
        killed = passed < total
        if executed != total or (result.returncode != 0) != killed:
            raise RuntimeError(f"{mid}: {result.stdout}{result.stderr}")
        details.append({"id": mid, "description": description, "passedTests": passed, "killed": killed})

killed = sum(entry["killed"] for entry in details)
score = round(100 * killed / len(details), 2)
print(json.dumps({
    "totalMutants": len(details), "killedMutants": killed, "survivedMutants": len(details) - killed,
    "killScorePct": score, "thresholdN4Pct": 80, "meetsN4Threshold": score >= 80, "suiteCases": total,
    "note": "Un compte, pas une probabilité. Chaque mutant modifie une règle du fichier Catala, avec clerk typecheck puis clerk test.",
    "details": details,
}, ensure_ascii=False))
