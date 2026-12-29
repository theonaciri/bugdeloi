#!/usr/bin/env python3
"""Rejeu indépendant de F-2026-2404 directement depuis les archives DILA."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import verifier_tous

raise SystemExit(verifier_tous.main(["F-2026-2404", *sys.argv[1:]]))
