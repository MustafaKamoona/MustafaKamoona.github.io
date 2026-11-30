"""Independent reference values for tests/instcalc.test.html (Oil & Gas Instrumentation Lab).

The values are computed here by methods that differ from the JavaScript implementation:
- pressure units derived from first principles (rho_Hg = 13595.1 kg/m3, rho_w = 1000 kg/m3, g_n)
  and from scipy.constants where the definition is identical;
- PT100 inverse via numpy.roots on the Callendar-Van Dusen polynomial (JS uses closed form + Newton);
- tank level from an explicit forward pressure model of each arrangement;
- process-control responses from the analytic FOPDT step response and from scipy.signal.dlsim on
  the closed-loop transfer function assembled by polynomial algebra (JS uses time-stepping);
- instrument-loop examples from hand-derived series-loop formulas.
Run:  python tests/make_inst_reference.py  -> tests/inst_reference.json
"""
import json
import math
import os

import numpy as np
from scipy import constants, signal

g = 9.80665
ref = {}

# ---------------------------------------------------------------- 4-20 mA scaling
sc = []
for lrv, urv, pv in [(0, 10, 5), (0, 10, 0), (0, 10, 10), (-50, 150, 25), (0, 250, 187.5), (100, 0, 25), (0, 6000, 1500)]:
    sc.append({"lrv": lrv, "urv": urv, "pv": pv, "I": 4 + 16 * (pv - lrv) / (urv - lrv), "pct": 100 * (pv - lrv) / (urv - lrv)})
ref["scaling"] = sc
inv = []
for lrv, urv, I in [(0, 10, 12), (0, 10, 4), (0, 10, 20), (-50, 150, 8), (0, 250, 3.8), (0, 250, 20.5), (100, 0, 16)]:
    inv.append({"lrv": lrv, "urv": urv, "I": I, "pv": lrv + (I - 4) / 16 * (urv - lrv)})
ref["inverse"] = inv
ref["sqrt"] = [{"I": I, "qMax": 500.0, "flowPct": 100 * math.sqrt(max(0, (I - 4) / 16)), "flow": 500 * math.sqrt(max(0, (I - 4) / 16))}
               for I in (4, 5, 8, 12, 16, 20)]

# ---------------------------------------------------------------- loop budget
lb = []
for Vs, Vmin, Rrx, Rc, Rot, Vd, I, Iw in [(24, 10.5, 250, 50, 0, 0, 20, 22), (24, 12, 250, 120, 340, 0.9, 20, 22), (24, 10.5, 500, 0, 0, 0, 12, 20)]:
    Rt = Rrx + Rc + Rot
    lb.append({"in": dict(Vs=Vs, Vmin=Vmin, Rrx=Rrx, Rcable=Rc, Rother=Rot, Vdrop=Vd, I=I, Iworst=Iw),
               "expect": {"Rtot": Rt, "VRrx": I / 1e3 * Rrx, "Vtx": Vs - I / 1e3 * Rt - Vd, "margin": Vs - I / 1e3 * Rt - Vd - Vmin,
                          "RmaxAllowed": (Vs - Vd - Vmin) / (Iw / 1e3), "VsMinRequired": Vmin + Iw / 1e3 * Rt + Vd,
                          "ok": bool(Vs - Iw / 1e3 * Rt - Vd >= Vmin)}})
ref["loopBudget"] = lb
ref["resistor"] = [{"R": R, "Vmin": 4e-3 * R, "Vmax": 20e-3 * R, "Pmax": (20e-3) ** 2 * R} for R in (250, 500)]

# ---------------------------------------------------------------- diagnostics (NAMUR NE43 bands)
ref["diag"] = [[0.0, "open"], [0.4, "open"], [3.6, "failLow"], [3.7, "gapLow"], [3.8, "underRange"], [3.95, "underRange"], [4.0, "normal"],
               [12.0, "normal"], [20.0, "normal"], [20.3, "overRange"], [20.5, "overRange"], [20.8, "gapHigh"], [21.0, "failHigh"],
               [22.5, "failHigh"], [25.0, "implausible"]]

# ---------------------------------------------------------------- pressure units (Pa)
rho_hg = 13595.1
units = {"Pa": 1.0, "kPa": 1e3, "MPa": 1e6, "bar": constants.bar, "mbar": constants.bar / 1000, "psi": constants.psi,
         "atm": constants.atm, "kgf/cm²": g / 1e-4, "mmHg": rho_hg * g * 1e-3, "inHg": rho_hg * g * 0.0254,
         "mmH2O": 1000 * g * 1e-3, "mH2O": 1000 * g, "inH2O": 1000 * g * 0.0254}
pc = []
for v, a, b in [(1, "bar", "psi"), (100, "psi", "bar"), (1, "atm", "kPa"), (10, "mH2O", "bar"), (1, "kgf/cm²", "bar"), (760, "mmHg", "kPa"),
                (29.92, "inHg", "psi"), (400, "inH2O", "mbar"), (2.5, "MPa", "psi"), (-0.5, "bar", "kPa")]:
    pc.append({"v": v, "from": a, "to": b, "out": v * units[a] / units[b]})
ref["pressure"] = pc
ref["hydro"] = [{"rho": 1000, "h": 10, "p": 1000 * g * 10}, {"rho": 850, "h": 4.2, "p": 850 * g * 4.2}, {"rho": 1025, "h": 0, "p": 0.0}]
ref["gaugeAbs"] = [{"pg": 5.0, "patm": 1.01325, "pa": 6.01325}, {"pg": -1.01325, "patm": 1.01325, "pa": 0.0}]

# ---------------------------------------------------------------- PT100 (IEC 60751)
A, B, Cc = 3.9083e-3, -5.775e-7, -4.183e-12


def r_pt(t, R0=100.0):
    return R0 * (1 + A * t + B * t * t + (Cc * (t - 100) * t ** 3 if t < 0 else 0))


def t_from_r(R, R0=100.0):
    if R >= R0:
        roots = np.roots([B, A, 1 - R / R0])
    else:
        roots = np.roots([Cc, -100 * Cc, B, A, 1 - R / R0])
    cand = [z.real for z in roots if abs(z.imag) < 1e-9 and -200.0001 <= z.real <= 850.0001]
    return min(cand, key=lambda x: abs(r_pt(x, R0) - R))


ref["pt100"] = [{"t": t, "R": r_pt(t)} for t in (-200, -150, -100, -40, -0.5, 0, 0.5, 25, 100, 200, 400, 660, 850)]
ref["pt100inv"] = [{"R": R, "t": t_from_r(R)} for R in (18.52008, 40, 60.25584, 84.27, 99.9, 100, 100.1, 109.73, 138.5055, 175.86, 247.09, 390.48)]
ref["pt1000"] = [{"t": t, "R": r_pt(t, 1000.0)} for t in (-50, 0, 150)]

# ---------------------------------------------------------------- flow
ref["dpflow"] = [{"dp": dp, "dpMax": 250, "qMax": 120, "q": 120 * math.sqrt(dp / 250), "Ilin": 4 + 16 * dp / 250, "Isqrt": 4 + 16 * math.sqrt(dp / 250)}
                 for dp in (0, 2.5, 25, 62.5, 160, 250)]
ref["qconv"] = [{"v": 100, "from": "m³/h", "to": "US gpm", "out": 100 / 3600 / (3.785411784e-3 / 60)},
                {"v": 10000, "from": "bbl/d", "to": "m³/h", "out": 10000 * 0.158987294928 / 24},
                {"v": 1, "from": "L/s", "to": "m³/h", "out": 3.6}]
ref["mconv"] = [{"v": 10, "from": "t/h", "to": "kg/s", "out": 10000 / 3600}, {"v": 1000, "from": "lb/h", "to": "kg/h", "out": 453.59237}]

# ---------------------------------------------------------------- level: explicit forward model, then invert in JS
lv = []
for mode, rhoL, h, d, hMax, rhoW, H in [("open", 1000, 2.5, 0, 5, 0, 0), ("open", 850, 3.1, 0.4, 6, 0, 0), ("dry", 920, 1.2, 0.2, 4, 0, 0),
                                        ("wet", 850, 2.0, 0.5, 5, 1000, 5), ("wet", 1000, 0.0, 0.0, 3, 1100, 3)]:
    p_v = 2.0e5                                   # vapour-space pressure (cancels)
    p_hp = p_v + rhoL * g * (h + d)
    p_lp = p_v + (rhoW * g * (H + d) if mode == "wet" else 0.0)
    if mode == "open":
        p_hp -= p_v; p_lp = 0.0
    dp = p_hp - p_lp
    def dp_at(x):
        return rhoL * g * (x + d) - (rhoW * g * (H + d) if mode == "wet" else 0.0)
    lv.append({"in": dict(mode=mode, dp=dp, rhoL=rhoL, d=d, hMax=hMax, rhoW=rhoW, H=H), "h": h, "lrv": dp_at(0), "urv": dp_at(hMax)})
ref["level"] = lv

# ---------------------------------------------------------------- valve
ref["valve"] = [{"I": I, "action": a, "pct": max(0, min(100, ((I - 4) / 16 * 100) if a == "direct" else 100 - (I - 4) / 16 * 100))}
                for I, a in [(4, "direct"), (12, "direct"), (20, "direct"), (8, "reverse"), (20, "reverse"), (21, "direct")]]
ref["inherent"] = [{"x": x, "kind": k, "f": (x if k == "linear" else 50 ** (x - 1) if k == "equal" else math.sqrt(x))}
                   for x in (0, 0.25, 0.5, 1.0) for k in ("linear", "equal", "quick")]

# ---------------------------------------------------------------- process control
K, tau, theta, dt = 1.5, 10.0, 2.0, 0.1
t = np.arange(0, 60 + dt / 2, dt)
tU, du = 5.0, 10.0
y_ol = [K * 20 + (K * du * (1 - math.exp(-(tk - tU - theta) / tau)) if tk >= tU + theta + 1e-9 else 0.0) for tk in t]
ref["openLoop"] = {"in": dict(mode="open", K=K, tau=tau, theta=theta, dt=dt, tEnd=60, sp0=30, sp1=30, tSp=0, u0=20, uStep=du, tU=tU),
                   "samples": [[float(t[i]), float(y_ol[i])] for i in range(0, len(t), 50)]}


def closed_loop(K, tau, theta, dt, Kc, Ti, Td, N, tSp, tEnd):
    a = math.exp(-dt / tau); b = K * (1 - a); n = int(round(theta / dt))
    # plant in z^-1: b z^-1 z^-n / (1 - a z^-1)
    Pn = np.zeros(n + 2); Pn[n + 1] = b; Pd = np.array([1.0, -a])
    # controller on error: Kc + Kc dt/Ti /(1 - z^-1) + Kc Td/(Td/N + dt) (1 - z^-1)/(1 - alpha z^-1),
    # written over the common denominator (1 - z^-1)(1 - alpha z^-1); coefficients in ascending powers of z^-1
    alpha = (Td / N) / (Td / N + dt) if Td > 0 else 0.0
    kd = Kc * Td / (Td / N + dt) if Td > 0 else 0.0
    one_m = np.array([1.0, -1.0]); one_al = np.array([1.0, -alpha])
    # coefficients are in ASCENDING powers of z^-1, so sums must be left-aligned (np.polyadd right-aligns)
    def pm(a_, b_): return np.convolve(a_, b_)
    def padd(a_, b_):
        L = max(len(a_), len(b_)); return np.pad(np.asarray(a_, float), (0, L - len(a_))) + np.pad(np.asarray(b_, float), (0, L - len(b_)))
    den = pm(one_m, one_al)                                  # (1 - z^-1)(1 - alpha z^-1)
    num = Kc * den
    if Ti:
        num = padd(num, Kc * dt / Ti * one_al)
    if Td > 0:
        num = padd(num, kd * pm(one_m, one_m))
    # closed loop Y/R = C P / (1 + C P)
    CPn = pm(num, Pn); CPd = pm(den, Pd)
    Tn = CPn; Td_ = padd(CPd, CPn)
    L = max(len(Tn), len(Td_)); Tn = np.pad(Tn, (0, L - len(Tn))); Td_ = np.pad(Td_, (0, L - len(Td_)))
    steps = int(round(tEnd / dt)); kSp = int(round(tSp / dt))
    r = np.zeros(steps + 1); r[kSp:] = 1.0
    _, y = signal.dlsim((Tn, Td_, dt), r)
    poles = np.roots(Td_)
    return np.arange(steps + 1) * dt, y.ravel(), float(np.max(np.abs(poles)))


cl = []
for name, Kc, Ti, Td in [("PI", 1.2, 12.0, 0.0), ("PID on error", 2.0, 10.0, 1.0), ("P only", 0.8, 0.0, 0.0)]:
    tt, yy, pmax = closed_loop(K, tau, theta, dt, Kc, Ti, Td, 10.0, 1.0, 80.0)
    cl.append({"name": name, "in": dict(mode="closed", K=K, tau=tau, theta=theta, dt=dt, tEnd=80, sp0=0, sp1=1, tSp=1.0, u0=0,
                                        Kc=Kc, Ti=Ti if Ti else None, Td=Td, N=10, dOnPv=False, limits=False),
               "maxPole": pmax, "samples": [[float(tt[i]), float(yy[i])] for i in range(0, len(tt), 40)]})
ref["closedLoop"] = cl

# ---------------------------------------------------------------- instrument loop examples (hand formulas)
loop = {}
loop["correct"] = {"I": 12.0, "Vai": 12e-3 * 250, "Vtx": 24 - 12e-3 * 250, "pv": 5.0}
Rsum2 = 250 + 340 + 1500 / 1000 * 40 * 2
Ilim2 = (24 - 0.9 - 12) / Rsum2 * 1000
loop["lowVoltage"] = {"Rsum": Rsum2, "Icmd": 4 + 16 * 0.9, "I": Ilim2, "pvShown": (Ilim2 - 4) / 16 * 10}
Rsum5 = 250 + 500 / 1000 * 36.7 * 2
loop["hart"] = {"Rsum": Rsum5, "I": 4 + 16 * 0.75, "Vtx": 24 - (4 + 16 * 0.75) / 1000 * Rsum5}
ref["loop"] = loop


# ---------------------------------------------------------------- Phase 4: device models, AI module, calibration, loop check, valve dynamics
p4 = {}
p4["ai"] = []
for I, R, lo, hi, mn, mx, eLo, eHi in [(12, 250, 0, 32000, -2000, 34000, 0, 10), (4, 250, 0, 32000, -2000, 34000, 0, 10), (20, 250, 0, 32000, -2000, 34000, 0, 10),
                                        (7.3, 250, 6400, 32000, 0, 32767, -50, 150), (22.5, 250, 0, 27648, -4864, 32511, 0, 100), (0.0, 250, 0, 32000, -2000, 34000, 0, 10)]:
    exact = lo + (I - 4) / 16 * (hi - lo)
    counts = math.floor(exact + 0.5)                   # half-up, like Math.round (no .5 cases are used)
    clv = min(mx, max(mn, counts))
    p4["ai"].append({"in": dict(I=I, R=R, rawLo=lo, rawHi=hi, rawMin=mn, rawMax=mx, euLo=eLo, euHi=eHi), "V": I / 1000 * R, "counts": clv,
                     "eu": eLo + (clv - lo) / (hi - lo) * (eHi - eLo), "clipped": clv != counts})
pts = [0, 25, 50, 75, 100]
meas = [4.02, 8.05, 11.96, 16.10, 20.03]
p4["cal"] = {"lrv": 0, "urv": 10, "tol": 0.5, "rows": [{"pct": q, "pv": q / 10, "Iexp": 4 + 16 * q / 100, "errPct": (m - (4 + 16 * q / 100)) / 16 * 100,
                                                         "pass": abs((m - (4 + 16 * q / 100)) / 16 * 100) <= 0.5} for q, m in zip(pts, meas)], "meas": meas}
p4["asfound"] = [{"pct": q, "z": 0.4, "s": -1.0, "I": 4 + 16 * (q / 100 * (1 - 0.01) + 0.004)} for q in pts]
p4["loopcheck"] = [{"in": dict(I=12, txLrv=0, txUrv=10, aiLrv=0, aiUrv=10, tolPct=0.5, observed=5.03), "dcs": 5.0, "field": 5.0, "diffPct": 0.3, "pass": True},
                   {"in": dict(I=12, txLrv=0, txUrv=10, aiLrv=0, aiUrv=16, tolPct=0.5, observed=8.0), "dcs": 8.0, "field": 5.0, "diffPct": 0.0, "pass": True},
                   {"in": dict(I=16, txLrv=-50, txUrv=150, aiLrv=-50, aiUrv=150, tolPct=0.25, observed=101.2), "dcs": 100.0, "field": 100.0, "diffPct": 0.6, "pass": False}]
tau, dt = 2.0, 0.1
p4["valve"] = [{"n": n, "x": 60 * (1 - math.exp(-n * dt / tau))} for n in (1, 10, 30, 100)]
p4["tit"] = [{"t": t, "R": r_pt(t), "I": 4 + 16 * (t + 50) / 200} for t in (-50, -20, 0, 60, 150)]
p4["fit"] = []
for q in (0, 50, 125, 200, 250):
    r = q / 250
    p4["fit"].append({"q": q, "dp": 250 * r * r, "Idp": 4 + 16 * r * r, "Isqrt": 4 + 16 * r,
                      "ok": q, "missing": 250 * r * r, "double": 250 * math.sqrt(r)})
p4["lit"] = []
for h, ra, rc in [(2.5, 1000, 1000), (2.5, 850, 1000), (4.0, 1050, 1000), (0.0, 900, 900)]:
    urv = rc * g * 5
    dp = ra * g * h
    I = 4 + 16 * dp / urv
    p4["lit"].append({"h": h, "ra": ra, "rc": rc, "dp": dp, "I": I, "ind": (I - 4) / 16 * 5})
p4["loop"] = {"tRTD60": r_pt(60), "flowI150": 4 + 16 * (150 / 250) ** 2, "ex2V": (4 + 16 * 0.7) / 1000 * 250,
              "ex4Vneeded": 12 + 0.0205 * 710 + 0.9}
ref["p4"] = p4

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inst_reference.json")
with open(out, "w", encoding="utf-8", newline="\n") as f:
    json.dump(ref, f, indent=1, ensure_ascii=False)
print("wrote", out)
print("lowVoltage", loop["lowVoltage"], "hart", loop["hart"])
print("closed loop max |pole|:", [c["maxPole"] for c in cl])
print("pt100 inv sample:", ref["pt100inv"][:3])
