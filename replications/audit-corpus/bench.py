"""Banc hors ligne : index historique, paquets sans corrigé, score d'invariants."""
import argparse
from collections import Counter
import csv
from datetime import date
import hashlib
import io
import json
from pathlib import Path
import os
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
KEY = re.compile(r"C\d{3}")
LEGI = re.compile(r"LEGIARTI\d{12}")
FINDING = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
CSV_FIELDS = ("PR historique", "LEGIARTI", "ID du constat")
MAX_BYTES = 12_000
MAX_CASES = 3
MAX_HITS = 8


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def load(path):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"Clé JSON dupliquée : {key}")
            result[key] = value
        return result

    def invalid(number):
        raise ValueError(f"Nombre JSON invalide : {number}")

    return json.loads(path.read_text(), object_pairs_hook=unique, parse_constant=invalid)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build_index(path):
    source = path.read_bytes()
    reader = csv.DictReader(io.StringIO(source.decode("utf-8-sig"), newline=""), delimiter=";", strict=True)
    if (not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames)
            or not set(CSV_FIELDS).issubset(reader.fieldnames)):
        raise ValueError("En-tête CSV d'audit inconnu")
    rows = []
    for i, row in enumerate(reader, 1):
        if None in row or any(row.get(key) is None for key in CSV_FIELDS):
            raise ValueError(f"Enregistrement CSV malformé : {i}")
        pr, legi, finding = (row[key].strip() for key in CSV_FIELDS)
        if not re.fullmatch(r"#[1-9]\d*", pr):
            raise ValueError(f"PR invalide dans l'enregistrement {i}")
        articles = list(dict.fromkeys(LEGI.findall(legi)))
        if finding and not FINDING.fullmatch(finding):
            raise ValueError(f"Identifiant de constat invalide dans l’enregistrement {i}")
        links = [int(pr[1:]), ",".join(articles) or "-", finding or "-"]
        if any("\t" in field or "\n" in field or "\r" in field for field in links[1:]):
            raise ValueError(f"Index TSV non représentable : {i}")
        rows.append(links)
    header = f"# sha256={digest(source)} rows={len(rows)} prs={len({r[0] for r in rows})}"
    return header + "\n" + "".join("\t".join(map(str, r)) + "\n" for r in rows)


def load_index():
    header, *rows = (ROOT / "index.tsv").read_text().splitlines()
    m = re.fullmatch(r"# sha256=([a-f0-9]{64}) rows=(\d+) prs=(\d+)", header)
    if not m:
        raise ValueError("En-tête index invalide")
    result = []
    for record, line in enumerate(rows, 1):
        pr, legi, finding = line.split("\t")
        articles = legi.split(",") if legi != "-" else []
        if (not re.fullmatch(r"[1-9][0-9]*", pr)
                or any(not LEGI.fullmatch(a) for a in articles) or len(set(articles)) != len(articles)
                or (finding != "-" and not FINDING.fullmatch(finding))):
            raise ValueError(f"Index invalide : enregistrement {record}")
        result.append(dict(record=record, pr=int(pr), legi=articles, finding="" if finding == "-" else finding))
    counts = {"sha256": m[1], "records": len(result), "prs": len({r["pr"] for r in result})}
    if (int(m[2]), int(m[3])) != (counts["records"], counts["prs"]):
        raise ValueError("Index incomplet")
    return counts, result


def fixtures():
    catalog = load(ROOT / "cases.json")
    if catalog["version"] != 1 or not re.fullmatch(r"[0-9a-f]{40}", catalog["sourceCommit"]):
        raise ValueError("Version ou commit LEGI absent")
    cases = {}
    for c in catalog["cases"]:
        key = c["id"]
        if not KEY.fullmatch(key) or key in cases or not LEGI.fullmatch(c["legi"]):
            raise ValueError(f"Identifiant du cas invalide : {key}")
        if c["kind"] not in {"invariant", "qualification"} or len(c["questions"]) < 2:
            raise ValueError(f"Cas incomplet : {key}")
        if (not c["source"]
                or digest(c["source"].encode()) != c["sourceSha256"]
                or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", c["versionDate"])):
            raise ValueError(f"Source invalide : {key}")
        date.fromisoformat(c["versionDate"])
        for i, q in enumerate(c["questions"], 1):
            if q["id"] != f"Q{i}" or not q["question"] or not q["why"]:
                raise ValueError(f"Question invalide : {key}/Q{i}")
            if type(q["expected"]) not in {bool, int, str}:
                raise ValueError(f"Attendu invalide : {key}/Q{i}")
        cases[key] = c
    return catalog["sourceCommit"], cases


def verify_source_text(case, fiche):
    """Vérifie la version et un extrait contigu du premier bloc de citation officiel."""
    lines = fiche.splitlines()
    metadata = [line for line in lines if line.startswith("Source [LEGI ")]
    expected = re.compile(r"^Source \[LEGI " + re.escape(case["legi"]) + r"\]\([^)]*\), version "
                          r"(?:applicable )?du " + re.escape(case["versionDate"]) + r"(?:[ .(]|$)")
    if len(metadata) != 1 or not expected.search(metadata[0]):
        raise ValueError(f"Version de source différente : {case['id']}")
    quote = []
    for line in lines[lines.index(metadata[0]) + 1:]:
        if line.startswith("> "):
            quote.append(line[2:])
        elif quote and line != ">":
            break
        elif line.startswith("#"):
            break
    if not quote or case["source"] not in " ".join(quote):
        raise ValueError(f"Extrait absent de la citation officielle épinglée : {case['id']}")


def verify_sources(commit, cases):
    """Lit uniquement les fiches du snapshot Git, sans interroger LEGI ni un LLM."""
    for case in cases.values():
        path = f"corpus/analyses/{case['legi']}.md"
        result = subprocess.run(["git", "-C", str(ROOT), "show", f"{commit}:{path}"],
                                capture_output=True, encoding="utf-8", check=False,
                                env={**os.environ, "GIT_NO_LAZY_FETCH": "1"})
        if result.returncode != 0:
            raise ValueError(f"Snapshot local indisponible : {commit}:{path}")
        verify_source_text(case, result.stdout)
    return {"sourceCommit": commit, "verifiedCases": len(cases)}


def packet(ids, budget, cases):
    if not 1 <= len(ids) <= MAX_CASES or len(set(ids)) != len(ids):
        raise ValueError(f"Choisir de 1 à {MAX_CASES} cas distincts")
    if not 1 <= budget <= MAX_BYTES:
        raise ValueError(f"Le budget doit être entre 1 et {MAX_BYTES} octets")
    out = {"consigne": "Travaille uniquement sur les textes et faits fournis, sans ouvrir le dépôt ni chercher les réponses. "
                      "Rends pour chaque question un booléen JSON true/false, un entier ou le libellé demandé, "
                      "dans un seul objet JSON de forme {identifiant_du_cas:{identifiant_de_question:valeur}}. "
                      "Si le texte ne permet pas de décider, réponds \"indetermine\".",
           "cas": []}
    for key in ids:
        c = cases[key]
        out["cas"].append({
            "id": key, "legi": c["legi"], "version": c["versionDate"], "texte": c["source"],
            "questions": [{"id": q["id"], "question": q["question"]} for q in c["questions"]],
        })
    payload = dump(out)
    size = len(payload.encode("utf-8")) + 1
    if size > budget:
        raise ValueError(f"Paquet de {size} octets > budget {budget} ; rejouer avec moins de cas")
    return payload


def score(ids, submission, cases):
    if not ids or len(set(ids)) != len(ids):
        raise ValueError("Le lot doit contenir des cas distincts")
    if not isinstance(submission, dict) or set(submission) - set(ids):
        raise ValueError("La soumission contient des cas hors du lot")
    out = {}
    for key in ids:
        case = cases[key]
        questions = {q["id"]: q for q in case["questions"]}
        answers = submission.get(key, {})
        if not isinstance(answers, dict) or set(answers) - questions.keys():
            raise ValueError(f"Réponses hors du lot ou format invalide pour {key}")
        group = out.setdefault(case["kind"], {"correct": 0, "total": 0, "casesAllCorrect": 0, "cases": 0,
                                              "missing": 0, "errors": []})
        group["cases"] += 1
        case_ok = True
        for qid, q in questions.items():
            group["total"] += 1
            if qid not in answers:
                group["missing"] += 1
                verdict = "manquant"
            elif type(answers[qid]) not in {bool, int, str}:
                raise ValueError(f"Réponse non scalaire : {key}/{qid}")
            elif type(answers[qid]) is type(q["expected"]) and answers[qid] == q["expected"]:
                group["correct"] += 1
                continue
            else:
                verdict = "incorrect"
            case_ok = False
            group["errors"].append({"case": key, "question": qid, "verdict": verdict})
        group["casesAllCorrect"] += int(case_ok)
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="cmd", required=True)
    index = commands.add_parser("index", help="Reconstruire le TSV sur la sortie standard")
    index.add_argument("csv", type=Path)
    commands.add_parser("stats")
    commands.add_parser("verify-sources", help="Comparer les extraits et dates au snapshot Git local")
    find = commands.add_parser("find", help="Chercher dans l'index et trouver les cas du même article")
    target = find.add_mutually_exclusive_group(required=True)
    target.add_argument("--pr", type=int)
    target.add_argument("--legi")
    find.add_argument("--offset", type=int, default=0)
    find.add_argument("--limit", type=int, default=5)
    make = commands.add_parser("packet")
    make.add_argument("ids", nargs="+")
    make.add_argument("--bytes", type=int, default=6000)
    grade = commands.add_parser("score")
    grade.add_argument("submission", type=Path)
    grade.add_argument("ids", nargs="+")
    explain = commands.add_parser("explain", help="Corrigé d'un seul cas, après évaluation")
    explain.add_argument("id")
    args = parser.parse_args(argv)

    try:
        if args.cmd == "index":
            print(build_index(args.csv), end="")
            return 0
        commit, cases = fixtures()
        if args.cmd in {"stats", "find"}:
            counts, rows = load_index()
        if args.cmd == "stats":
            print(dump({**counts, "sourceCommit": commit, "casesByKind": Counter(c["kind"] for c in cases.values()),
                        "questions": sum(len(c["questions"]) for c in cases.values())}))
        elif args.cmd == "verify-sources":
            print(dump(verify_sources(commit, cases)))
        elif args.cmd == "find":
            if not 1 <= args.limit <= MAX_HITS or args.offset < 0:
                raise ValueError(f"Limite 1–{MAX_HITS}, offset positif ou nul")
            if args.legi is not None and not LEGI.fullmatch(args.legi):
                raise ValueError("Identifiant LEGIARTI exact attendu")
            if args.pr is not None and args.pr < 1:
                raise ValueError("Numéro PR positif attendu")
            hits = [r for r in rows if (r["pr"] == args.pr if args.pr is not None else args.legi in r["legi"])]
            related = [k for k, c in cases.items()
                       if (args.pr in c["prs"] if args.pr is not None else args.legi == c["legi"])]
            end = args.offset + args.limit
            print(dump({"count": len(hits), "hits": hits[args.offset:end],
                        "nextOffset": end if end < len(hits) else None,
                        "caseCount": len(related), "cases": related[:MAX_HITS]}))
        elif args.cmd == "packet":
            print(packet(args.ids, args.bytes, cases))
        elif args.cmd == "score":
            if len(set(args.ids)) != len(args.ids):
                raise ValueError("Identifiants du lot dupliqués")
            print(dump(score(args.ids, load(args.submission), cases)))
        elif args.cmd == "explain":
            c = cases[args.id]
            print(dump({key: value for key, value in c.items() if key not in {"source", "sourceSha256"}}))
    except (OSError, ValueError, KeyError, csv.Error) as error:
        print(f"Banc corpus : {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
