#!/bin/bash
# Tests the built app with throwaway plans, in two parts side by side. Leaves pictures in mac/build/test.
cd "$(dirname "$0")"; mkdir -p build/test; R=0; P=()
for X in checks mouse; do ( D="$(mktemp -d)"; DAFCAL_PART=$X DAFCAL_TEST="$PWD/build/test" DAFCAL_DATA="$D" "build/DafCal.app/Contents/MacOS/DafCal"; Q=$?; rm -rf "$D"; exit $Q ) >"build/test/$X.txt" 2>&1 & P+=($!); done
for X in "${P[@]}"; do wait "$X" || R=1; done; cat build/test/checks.txt build/test/mouse.txt; exit $R
