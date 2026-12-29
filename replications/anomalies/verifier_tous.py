#!/usr/bin/env python3
"""Rejeu indépendant de tous les dossiers `replications/anomalies/F-*/dossier.yaml` en une seule passe DILA."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import checks  # noqa: E402
import dila_reader  # noqa: E402
import schema  # noqa: E402

DEFAULT_MANIFEST_PATH = HERE / "contexte-archives.json"


def load_archive_manifest(
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
    up_to_stamp: str | None = None,
    global_archive: str | None = None,
) -> dict[str, str]:
    """Charge la liste exhaustive d'archives DILA (noms + SHA-256) jusqu'à `up_to_stamp`."""
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    raw = data.get("sha256", {})
    if not isinstance(raw, dict) or not raw:
        raise ValueError(f"Manifeste d'archives invalide : {manifest_path}")
    global_stamp = dila_reader.archive_stamp(global_archive) if global_archive else None
    selected: dict[str, str] = {}
    for name, sha in raw.items():
        if not isinstance(name, str) or not isinstance(sha, str):
            raise ValueError(f"Entrée invalide dans {manifest_path} : {name!r}")
        st = dila_reader.archive_stamp(name)
        if not st:
            continue
        if global_archive and name.startswith("Freemium_legi_global_"):
            if name != global_archive:
                continue
        elif global_stamp and st <= global_stamp:
            continue
        if up_to_stamp and st > up_to_stamp:
            continue
        selected[name] = sha.lower()
    if global_archive and global_archive not in selected:
        raise ValueError(f"Archive globale absente du manifeste {manifest_path} : {global_archive}")
    return selected


def load_articles_from_xml_dir(xml_dir: Path, wanted_ids: set[str]) -> dict[str, dila_reader.LegiArticle]:
    manifest_path = xml_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
    articles: dict[str, dila_reader.LegiArticle] = {}
    for lid in sorted(wanted_ids):
        fp = xml_dir / f"{lid}.xml"
        if not fp.is_file():
            continue
        meta = manifest.get(lid, {})
        art = dila_reader.parse_article_xml(
            fp.read_bytes(),
            meta.get("archive", "(xml-dir)"),
            meta.get("archive_sha256", ""),
            meta.get("member_path", ""),
        )
        art.deleted_by = meta.get("deleted_by")
        articles[lid] = art
    return articles


def replay_dossiers(
    dossier_paths: list[Path],
    dila_dir: Path = dila_reader.DEFAULT_DILA_DIR,
    xml_dir: Path | None = None,
    manifest_path: Path | None = DEFAULT_MANIFEST_PATH,
    manifest: dict[str, str] | None = None,
) -> tuple[bool, list[dict]]:
    loaded: list[tuple[Path, dict]] = []
    wanted: set[str] = set()
    schema_errors: dict[str, list[str]] = {}

    for p in dossier_paths:
        data = schema.load_dossier(p)
        errs = schema.validate_dossier(data, expected_dir_name=p.parent.name)
        if errs:
            schema_errors[str(p)] = errs
        loaded.append((p, data))
        for s in data.get("sources_officielles", []):
            if isinstance(s, dict) and isinstance(s.get("legiarti"), str):
                wanted.add(s["legiarti"])

    if xml_dir is not None:
        articles = load_articles_from_xml_dir(xml_dir, wanted)
        check_archive_sha = False
    else:
        # Épingler l'archive globale et la borne d'incréments sur l'instantané des dossiers.
        global_names = sorted(
            {
                s["archive"]
                for _, d in loaded
                for s in d.get("sources_officielles", [])
                if isinstance(s, dict) and str(s.get("archive", "")).startswith("Freemium_legi_global_")
            }
        )
        pinned_global = global_names[0] if len(global_names) == 1 else None
        stamps = [
            st
            for _, d in loaded
            for s in d.get("sources_officielles", [])
            if isinstance(s, dict) and (st := dila_reader.archive_stamp(str(s.get("archive", ""))))
        ]
        # Si un dossier épingle explicitement snapshot_up_to_stamp, l'utiliser ; sinon le plus récent des dossiers.
        explicit_cutoffs = [
            d["snapshot_up_to_stamp"]
            for _, d in loaded
            if isinstance(d.get("snapshot_up_to_stamp"), str) and d["snapshot_up_to_stamp"]
        ]
        up_to_stamp = max(explicit_cutoffs) if explicit_cutoffs else (max(stamps) if stamps else None)
        if manifest is not None:
            global_stamp = dila_reader.archive_stamp(pinned_global) if pinned_global else None
            pinned_archives = {
                name: sha.lower()
                for name, sha in manifest.items()
                if (st := dila_reader.archive_stamp(name))
                and (not up_to_stamp or st <= up_to_stamp)
                and (
                    (pinned_global and name == pinned_global)
                    or (not name.startswith("Freemium_legi_global_") and (not global_stamp or st > global_stamp))
                )
            }
        elif manifest_path is not None and manifest_path.is_file():
            pinned_archives = load_archive_manifest(
                manifest_path=manifest_path,
                up_to_stamp=up_to_stamp,
                global_archive=pinned_global,
            )
        else:
            pinned_archives = {}
        for _, d in loaded:
            for s in d.get("sources_officielles", []):
                if isinstance(s, dict) and s.get("archive") and s.get("archive_sha256"):
                    name = s["archive"]
                    sha = s["archive_sha256"].lower()
                    if name in pinned_archives and pinned_archives[name] != sha:
                        raise ValueError(
                            f"SHA-256 divergent entre manifeste ({pinned_archives[name]}) et dossier ({sha}) pour {name}"
                        )
                    pinned_archives[name] = sha
        articles, _ = dila_reader.load_articles_from_dila(
            wanted,
            dila_dir=dila_dir,
            up_to_stamp=up_to_stamp,
            global_archive=pinned_global,
            pinned_archives=pinned_archives or None,
            require_integrity=True,
        )
        check_archive_sha = True

    all_ok = True
    results: list[dict] = []
    for p, data in loaded:
        fid = data.get("id", p.parent.name)
        s_errs = schema_errors.get(str(p), [])
        checker_name = data.get("verification", "")
        checker = checks.CHECKERS.get(checker_name)
        if s_errs or checker is None:
            all_ok = False
            errs = [*s_errs]
            if checker is None:
                errs.append(f"Vérificateur inconnu : {checker_name!r}")
            results.append({"id": fid, "ok": False, "errors": errs, "details": {}})
            continue
        res = checker(data, articles)
        if not check_archive_sha:
            res["errors"] = [e for e in res["errors"] if "archive_sha256" not in e]
            res["ok"] = not res["errors"]
        if res["conclusion"] != data["conclusion"]:
            res["ok"] = False
            res["errors"].append(
                f"Conclusion divergente : dossier={data['conclusion']!r} vs rejeu={res['conclusion']!r}"
            )
        if not res["ok"]:
            all_ok = False
        results.append({"id": fid, "expected": data["conclusion"], **res})
    return all_ok, results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Rejeu indépendant des dossiers d'anomalies.")
    parser.add_argument("ids", nargs="*", help="Identifiants F-2026-... (défaut : tous)")
    parser.add_argument("--dila-dir", type=Path, default=dila_reader.DEFAULT_DILA_DIR)
    parser.add_argument("--xml-dir", type=Path, default=None, help="Répertoire XML déjà extrait (optionnel)")
    parser.add_argument("--json", action="store_true", dest="as_json")
    args = parser.parse_args(argv)

    if args.ids:
        paths = [HERE / fid / "dossier.yaml" for fid in args.ids]
    else:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
    if not paths:
        print("Aucun dossier trouvé.", file=sys.stderr)
        return 1
    ok, results = replay_dossiers(paths, dila_dir=args.dila_dir, xml_dir=args.xml_dir)
    if args.as_json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        for r in results:
            status = "OK" if r["ok"] else "ECHEC"
            print(f"{status} {r['id']} -> {r.get('conclusion', '?')}")
            for e in r["errors"]:
                print(f"  - {e}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
