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


HEX64_RE = __import__("re").compile(r"^[0-9a-f]{64}$")


def _select_manifest_entries(
    raw: dict[str, str],
    source_label: str,
    up_to_stamp: str | None = None,
    global_archive: str | None = None,
) -> dict[str, str]:
    if not isinstance(raw, dict) or not raw:
        raise ValueError(f"Manifeste d'archives vide ou invalide : {source_label}")
    all_stamps: set[str] = set()
    validated: list[tuple[str, str, str]] = []
    for name, sha in raw.items():
        if not isinstance(name, str) or not isinstance(sha, str):
            raise ValueError(f"Entrée invalide dans {source_label} : {name!r}")
        sha_low = sha.lower()
        if not HEX64_RE.match(sha_low):
            raise ValueError(f"SHA-256 invalide dans {source_label} pour {name!r}")
        if not (dila_reader.GLOBAL_RE.match(name) or dila_reader.INCR_RE.match(name)):
            raise ValueError(f"Nom d'archive inconnu dans {source_label} : {name!r}")
        st = dila_reader.archive_stamp(name)
        if not st:
            raise ValueError(f"Horodatage absent dans {source_label} : {name!r}")
        all_stamps.add(st)
        validated.append((name, st, sha_low))

    max_stamp = max(all_stamps)
    if up_to_stamp is not None:
        if up_to_stamp > max_stamp:
            raise ValueError(
                f"Coupure {up_to_stamp} postérieure à la couverture du manifeste {source_label} ({max_stamp})."
            )
        if up_to_stamp not in all_stamps:
            raise ValueError(
                f"Coupure {up_to_stamp} absente du manifeste {source_label} (dernière borne : {max_stamp})."
            )

    global_stamp = dila_reader.archive_stamp(global_archive) if global_archive else None
    selected: dict[str, str] = {}
    for name, st, sha_low in validated:
        if global_archive and name.startswith("Freemium_legi_global_"):
            if name != global_archive:
                continue
        elif global_stamp and st <= global_stamp:
            continue
        if up_to_stamp and st > up_to_stamp:
            continue
        selected[name] = sha_low
    if global_archive and global_archive not in selected:
        raise ValueError(f"Archive globale absente du manifeste {source_label} : {global_archive}")
    if not selected:
        raise ValueError(f"Aucune archive sélectionnée dans le manifeste {source_label}.")
    return selected


def load_archive_manifest(
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
    up_to_stamp: str | None = None,
    global_archive: str | None = None,
) -> dict[str, str]:
    """Charge la liste exhaustive d'archives DILA (noms + SHA-256) jusqu'à `up_to_stamp`."""
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifeste d'archives introuvable : {manifest_path}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("sha256"), dict):
        raise ValueError(f"Manifeste d'archives invalide : {manifest_path}")
    return _select_manifest_entries(
        data["sha256"],
        source_label=str(manifest_path),
        up_to_stamp=up_to_stamp,
        global_archive=global_archive,
    )


def replay_dossiers(
    dossier_paths: list[Path],
    dila_dir: Path = dila_reader.DEFAULT_DILA_DIR,
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
    manifest: dict[str, str] | None = None,
    *,
    allow_unmanifested_fixture: bool = False,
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

    # Épingler l'archive globale et la borne d'incréments sur l'instantané homogène des dossiers.
    global_names = sorted(
        {
            s["archive"]
            for _, d in loaded
            for s in d.get("sources_officielles", [])
            if isinstance(s, dict) and str(s.get("archive", "")).startswith("Freemium_legi_global_")
        }
    )
    if len(global_names) > 1:
        raise ValueError(f"Plusieurs archives globales incompatibles : {global_names}")
    pinned_global = global_names[0] if len(global_names) == 1 else None
    stamps = [
        st
        for _, d in loaded
        for s in d.get("sources_officielles", [])
        if isinstance(s, dict) and (st := dila_reader.archive_stamp(str(s.get("archive", ""))))
    ]
    explicit_cutoffs = sorted(
        {
            d["snapshot_up_to_stamp"]
            for _, d in loaded
            if isinstance(d.get("snapshot_up_to_stamp"), str) and d["snapshot_up_to_stamp"]
        }
    )
    if len(explicit_cutoffs) > 1:
        raise ValueError(f"Coupures d'instantané incompatibles entre dossiers : {explicit_cutoffs}")
    up_to_stamp = explicit_cutoffs[0] if explicit_cutoffs else (max(stamps) if stamps else None)
    if not up_to_stamp:
        raise ValueError("Impossible de déterminer la coupure d'instantané (snapshot_up_to_stamp absent).")
    if explicit_cutoffs and any(st > up_to_stamp for st in stamps):
        raise ValueError(f"Archive citée postérieure à la coupure {up_to_stamp}.")

    use_strict_manifest = not allow_unmanifested_fixture
    if manifest is not None:
        pinned_archives = _select_manifest_entries(
            manifest,
            source_label="manifest (paramètre)",
            up_to_stamp=up_to_stamp,
            global_archive=pinned_global,
        )
        use_strict_manifest = True
    elif allow_unmanifested_fixture:
        pinned_archives = {}
    else:
        pinned_archives = load_archive_manifest(
            manifest_path=manifest_path,
            up_to_stamp=up_to_stamp,
            global_archive=pinned_global,
        )

    for _, d in loaded:
        for s in d.get("sources_officielles", []):
            if isinstance(s, dict) and s.get("archive") and s.get("archive_sha256"):
                name = s["archive"]
                sha = s["archive_sha256"].lower()
                if use_strict_manifest:
                    if name not in pinned_archives:
                        raise ValueError(f"Archive du dossier absente du manifeste : {name}")
                    if pinned_archives[name] != sha:
                        raise ValueError(
                            f"SHA-256 divergent entre manifeste ({pinned_archives[name]}) et dossier ({sha}) pour {name}"
                        )
                else:
                    pinned_archives[name] = sha
    articles, _ = dila_reader.load_articles_from_dila(
        wanted,
        dila_dir=dila_dir,
        up_to_stamp=up_to_stamp,
        global_archive=pinned_global,
        pinned_archives=pinned_archives or None,
        require_integrity=True,
        strict_manifest=use_strict_manifest,
    )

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
    parser.add_argument("--json", action="store_true", dest="as_json")
    args = parser.parse_args(argv)

    if args.ids:
        paths = [HERE / fid / "dossier.yaml" for fid in args.ids]
    else:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
    if not paths:
        print("Aucun dossier trouvé.", file=sys.stderr)
        return 1
    ok, results = replay_dossiers(paths, dila_dir=args.dila_dir)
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
