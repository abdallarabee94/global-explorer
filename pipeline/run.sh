#!/bin/sh
# Rebuild everything from the source copies: pipeline/run.sh <sources-dir>
set -e
cd "$(dirname "$0")/.."
N="node --disable-warning=ExperimentalWarning"
python3 -I pipeline/extract.py "$1" pipeline/out
python3 -I pipeline/companies.py "$1" pipeline/out
python3 -I pipeline/boards.py "$1/career-ops" pipeline/out
rm -f data/explorer.sqlite data/explorer.sqlite-shm data/explorer.sqlite-wal
$N pipeline/build-db.ts
$N pipeline/build-client.ts
