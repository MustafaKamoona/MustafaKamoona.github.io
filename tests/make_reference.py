"""Independent reference values for tests/engcalc.test.html.

Computed with NumPy/SciPy using closed-form formulas and transfer-function simulation
(scipy.signal.lsim / dlsim), i.e. a different method from the JavaScript implementation
(which uses explicit formulas, Durand-Kerner roots and RK4 / difference equations).
Run:  python tests/make_reference.py   -> writes tests/reference.json
"""
import json
import math
import os

import numpy as np
from scipy import signal

R3 = math.sqrt(3)
ref = {"threePhase": [], "perUnit": [], "compliance": [], "converter": [], "pi": []}


def tp(mode, inp, character="lag"):
    V = inp["V"]
    if mode == "VIpf":
        S = R3 * V * inp["I"] / 1e3; P = S * inp["pf"]
    elif mode == "VPpf":
        P = inp["P"]; S = P / inp["pf"]
    elif mode == "VSpf":
        S = inp["S"]; P = S * inp["pf"]
    elif mode == "VPQ":
        P, Q = inp["P"], inp["Q"]; S = math.hypot(P, Q)
    elif mode == "VIP":
        S = R3 * V * inp["I"] / 1e3; P = inp["P"]
    if mode != "VPQ":
        Q = math.sqrt(S * S - P * P) * (-1 if character == "lead" else 1)
    z = complex(P, Q)
    return {"P": P, "Q": Q, "S": abs(z), "pf": abs(P) / abs(z), "I": abs(z) * 1e3 / (R3 * V),
            "phiDeg": math.degrees(np.angle(z))}


for mode, inp, ch in [("VIpf", dict(V=400, I=100, pf=0.8), "lag"), ("VPpf", dict(V=400, P=50, pf=0.9), "lead"),
                      ("VPQ", dict(V=11000, P=3000, Q=-4000), ""), ("VSpf", dict(V=690, S=1000, pf=1.0), "lag"),
                      ("VIP", dict(V=400, I=50, P=30), "lag")]:
    ref["threePhase"].append({"mode": mode, "input": dict(inp, character=ch), "expect": tp(mode, inp, ch)})
ref["threePhaseErrors"] = [{"mode": "VIpf", "input": dict(V=400, I=10, pf=1.2)},
                           {"mode": "VIP", "input": dict(V=400, I=10, P=10)},   # P > S = 6.93 kVA
                           {"mode": "VSpf", "input": dict(V=0, S=10, pf=0.9)}]

# per-unit
S, V = 100.0, 132.0
ref["perUnit"].append({"system": "3ph", "S": S, "V": V,
                       "expect": {"Ibase": S * 1e6 / (R3 * V * 1e3), "Zbase": V ** 2 / S, "VbaseLN": V / R3},
                       "conv": [["Z", 34.848, "toPu", 34.848 / (V ** 2 / S)], ["V_LN", 76.21, "toPu", 76.21 / (V / R3)],
                                ["I", 1.2, "fromPu", 1.2 * S * 1e6 / (R3 * V * 1e3)], ["S", 0.35, "fromPu", 35.0]]})
ref["perUnit"].append({"system": "1ph", "S": 0.01, "V": 0.23,
                       "expect": {"Ibase": 0.01e6 / 230, "Zbase": 0.23 ** 2 / 0.01}, "conv": [["Z", 2.645, "toPu", 0.5]]})
ref["changeBase"] = [[0.1, 50, 11, 100, 11, 0.2], [0.1, 100, 13.8, 100, 13.2, 0.1 * (13.8 / 13.2) ** 2]]

# compliance
for nom, meas, lo, hi in [(400, 380, 0.95, 1.05), (400, 372, 0.95, 1.05), (800, 830, 0.95, 1.05), (230, 241.5, 0.9, 1.1)]:
    pu = meas / nom
    m = min(pu - lo, hi - pu)
    ref["compliance"].append({"in": [nom, meas, lo, hi], "expect": {"pu": pu, "deviationPct": (pu - 1) * 100,
                              "status": "below" if pu < lo else ("above" if pu > hi else "within"), "marginPu": m, "marginV": m * nom}})

# converter
for Sr, VLL, P, Q, Vdc, eta in [(100, 400, 80, 30, 800, 0.97), (100, 400, -50, 0, 750, 0.97), (250, 690, 200, -120, 1200, 0.985)]:
    s = math.hypot(P, Q)
    pdc = P / eta if P >= 0 else P * eta
    ref["converter"].append({"in": dict(Srated=Sr, VLL=VLL, P=P, Q=Q, Vdc=Vdc, eta=eta),
                             "expect": {"S": s, "Iac": s * 1e3 / (R3 * VLL), "loading": s / Sr, "Pdc": pdc, "Idc": pdc * 1e3 / Vdc,
                                        "losses": abs(abs(pdc) - abs(P)), "VdcMinSPWM": 2 * math.sqrt(2) / R3 * VLL,
                                        "VdcMinSVPWM": math.sqrt(2) * VLL}})


# PI — continuous: closed loop T(s) = K(Kp s + Ki) / (tau s^2 + (1+K Kp) s + K Ki)
def pi_cont(K, tau, Kp, Ki, tend):
    num = [K * Kp, K * Ki]
    den = [tau, 1 + K * Kp, K * Ki]
    poles = np.roots(den)
    t = np.linspace(0, tend, 4001)
    _, y, _ = signal.lsim((num, den), np.ones_like(t), t)
    return poles, t, y


def metrics(t, y):
    yf = y[-1]
    i10 = np.argmax(y >= 0.1); i90 = np.argmax(y >= 0.9)
    out = np.where(np.abs(y - 1) > 0.02)[0]
    ts = t[out[-1] + 1] if len(out) and out[-1] + 1 < len(t) else (0.0 if not len(out) else float("nan"))
    return {"final": float(yf), "overshootPct": float(max(0, (y.max() - 1) * 100)), "riseTime": float(t[i90] - t[i10]),
            "settlingTime": float(ts)}


def cplx(r):
    return [[float(np.real(z)), float(np.imag(z))] for z in sorted(r, key=lambda z: (-np.real(z), -np.imag(z)))]


# case A: pole-zero-cancellation design (K=2, tau=10 ms, Tcl=2 ms) -> Kp=2.5, Ki=250
K, tau, Tcl = 2.0, 0.01, 0.002
Kp, Ki = tau / (K * Tcl), 1 / (K * Tcl)
poles, t, y = pi_cont(K, tau, Kp, Ki, 0.02)
ref["pi"].append({"name": "cancellation design", "mode": "continuous", "K": K, "tau": tau, "Tcl": Tcl,
                  "expect": {"Kp": Kp, "Ki": Ki, "poles": cplx(poles), "stable": True,
                             "metrics": metrics(t, y), "analytic_rise": math.log(9) * Tcl, "analytic_settle": -math.log(0.02) * Tcl},
                  "tEnd": 0.02, "samples": [[float(t[i]), float(y[i])] for i in range(0, 4001, 400)]})
# case B: underdamped
K, tau, Kp, Ki = 1.0, 0.05, 0.5, 400.0
poles, t, y = pi_cont(K, tau, Kp, Ki, 0.5)
wn = math.sqrt(K * Ki / tau); zeta = (1 + K * Kp) / (2 * math.sqrt(tau * K * Ki))
ref["pi"].append({"name": "underdamped", "mode": "continuous", "K": K, "tau": tau, "Kp": Kp, "Ki": Ki,
                  "expect": {"poles": cplx(poles), "stable": True, "wn": wn, "zeta": zeta, "metrics": metrics(t, y)},
                  "tEnd": 0.5, "samples": [[float(t[i]), float(y[i])] for i in range(0, 4001, 400)]})


# discrete: G(z) = b/(z-a), C(z) = ((Kp+Ki Ts) z - Kp)/(z-1), delay z^-d
def pi_disc(K, tau, Kp, Ki, Ts, d, n):
    a = math.exp(-Ts / tau); b = K * (1 - a)
    numL = np.polymul([b], [Kp + Ki * Ts, -Kp])
    denL = np.polymul(np.polymul([1, -1], [1, -a]), [1] + [0] * d)
    den = np.polyadd(denL, np.concatenate([np.zeros(len(denL) - len(numL)), numL]))
    num = np.concatenate([np.zeros(len(den) - len(numL)), numL])
    _, yout = signal.dlsim((num, den, Ts), np.ones(n + 1))
    t = np.arange(n + 1) * Ts
    return np.roots(den), t, yout.ravel()


for name, (K, tau, Kp, Ki, Ts, d, n) in {"discrete 10 kHz, 1-sample delay": (2.0, 0.01, 2.5, 250.0, 1e-4, 1, 300),
                                          "discrete no delay": (2.0, 0.01, 2.5, 250.0, 1e-4, 0, 300),
                                          "discrete high gain, unstable": (2.0, 0.01, 60.0, 6000.0, 1e-4, 1, 60)}.items():
    poles, t, y = pi_disc(K, tau, Kp, Ki, Ts, d, n)
    ref["pi"].append({"name": name, "mode": "discrete", "K": K, "tau": tau, "Kp": Kp, "Ki": Ki, "Ts": Ts, "delay": d,
                      "expect": {"poles": cplx(poles), "stable": bool(np.all(np.abs(poles) < 1)),
                                 "maxPoleMag": float(np.max(np.abs(poles)))},
                      "tEnd": n * Ts, "samples": [[float(t[i]), float(y[i])] for i in range(0, n + 1, max(1, n // 10))]})

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference.json")
with open(out, "w", encoding="utf-8", newline="\n") as f:
    json.dump(ref, f, indent=1)
print("wrote", out)
for c in ref["pi"]:
    print(c["name"], c["expect"]["stable"], c["expect"]["poles"])
