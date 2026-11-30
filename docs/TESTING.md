# Testing

All calculations live in pure-function libraries, separate from the user interface:

| Library | Used by |
| --- | --- |
| `assets/js/engcalc.js` | Power & Control Calculators (`tools.html`) |
| `assets/js/instcalc.js` | Instrumentation Lab calculators, device simulators, workbench |
| `assets/js/loopsim.js` | Loop builder (netlist solver, exercises, file format) and simulator loops |

## Browser test suites

Reference values are generated independently in Python and compared with the JavaScript results.

```bash
python tests/make_reference.py         # power & control references (needs numpy, scipy)
python tests/make_inst_reference.py    # instrumentation references
python -m http.server 8000
```

Then open in a browser:

- `http://localhost:8000/tests/engcalc.test.html` (power & control calculators)
- `http://localhost:8000/tests/instcalc.test.html` (instrumentation library, device models, calibration,
  loop check, loop simulator, guided exercises and import of saved circuit files)

Each page reports the number of passed and failed checks at the top. Both suites must report zero failures.

Coverage of `instcalc.test.html` includes:

- 4–20 mA scaling, NE43 diagnostics, loop voltage budget and process formulas;
- PIT, TIT (IEC 60751 Pt100), FIT (DP with and without square-root extraction) and LIT (hydrostatic, density
  error) models, the control valve response and the PLC/DCS analog input (counts, scaling, alarms);
- fault injection (open circuit, low supply, excessive resistance, NE43 alarms, invalid range, RTD burnout);
- five-point calibration, as-found simulation and loop check;
- loop-simulator topology validation, and guided exercises that must fail for incorrect circuits;
- import compatibility with circuit files saved by earlier versions (`mk-instrument-loop` v1).

## ORCID scripts

```bash
python -m unittest discover -s scripts -p "test_*.py" -v
```

These tests run offline and also run in the weekly GitHub Actions check (see [ORCID_SYNC.md](ORCID_SYNC.md)).

## Manual checks before publishing

- Pages render at phone, tablet and desktop widths without horizontal scrolling.
- Simulators and the loop builder work with the keyboard; focus is visible.
- With the operating system's *reduce motion* setting, animations are disabled.
- External links open in a new tab with `rel="noopener noreferrer"`; internal links stay in the same tab.
