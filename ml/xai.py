"""SHAP + LIME engine and explanation-quality tests (agreement, ablation fidelity)."""
from __future__ import annotations
import numpy as np
import shap
from lime.lime_tabular import LimeTabularExplainer
from scipy.stats import spearmanr


class XAIEngine:
    def __init__(self, bundle: dict):
        self.model = bundle["model"]
        self.features: list[str] = bundle["features"]
        self.baseline = np.asarray(bundle["background_median"], dtype="float64")
        self.lime_bg = np.asarray(bundle["lime_background"], dtype="float64")
        self.cat_idx = bundle.get("categorical_idx", [])
        self.tree = shap.TreeExplainer(self.model)
        self.lime = LimeTabularExplainer(
            self.lime_bg, feature_names=self.features, categorical_features=self.cat_idx,
            class_names=["ok", "risk"], discretize_continuous=True, mode="classification", random_state=7)

    # raw (uncalibrated) model probability; SHAP/LIME both explain this quantity
    def proba(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(np.asarray(X, dtype="float32"))[:, 1]

    def shap_values(self, X: np.ndarray) -> tuple[float, np.ndarray]:
        X = np.asarray(X, dtype="float32")
        v = self.tree.shap_values(X)
        base = float(np.ravel(self.tree.expected_value)[0])
        return base, np.asarray(v, dtype="float64")

    def lime_weights(self, x: np.ndarray, num_samples: int = 1500) -> np.ndarray:
        exp = self.lime.explain_instance(np.asarray(x, dtype="float64"), self.proba_2d, num_features=len(self.features),
                                         labels=(1,), num_samples=num_samples)
        w = np.zeros(len(self.features))
        for idx, val in exp.as_map()[1]:
            w[idx] = val
        return w

    def proba_2d(self, X):
        p = self.proba(X)
        return np.column_stack([1 - p, p])

    # ---- explanation-quality tests
    @staticmethod
    def agreement(shap_row: np.ndarray, lime_row: np.ndarray, k: int = 3) -> dict:
        a, b = np.abs(shap_row), np.abs(lime_row)
        rho = spearmanr(a, b).statistic if np.std(a) > 0 and np.std(b) > 0 else 0.0
        ta, tb = set(np.argsort(-a)[:k]), set(np.argsort(-b)[:k])
        common = ta & tb
        sign = np.mean([np.sign(shap_row[i]) == np.sign(lime_row[i]) for i in common]) if common else 0.0
        return {"spearman": float(0.0 if np.isnan(rho) else rho), "top_k_overlap": len(common) / k, "sign_agreement": float(sign)}

    def ablation_curve(self, x: np.ndarray, order: np.ndarray, kmax: int = 5) -> list[float]:
        """Probability after replacing the top-k ranked features by the training median, k = 0..kmax."""
        rows = [np.asarray(x, dtype="float64").copy()]
        cur = rows[0].copy()
        for i in order[:kmax]:
            cur = cur.copy(); cur[i] = self.baseline[i]; rows.append(cur)
        return [float(p) for p in self.proba(np.vstack(rows))]

    def fidelity_case(self, x, shap_row, lime_row, kmax: int = 5, rng=None) -> dict:
        rng = rng or np.random.default_rng(0)
        return {
            "shap": self.ablation_curve(x, np.argsort(-np.abs(shap_row)), kmax),
            "lime": self.ablation_curve(x, np.argsort(-np.abs(lime_row)), kmax),
            "random": self.ablation_curve(x, rng.permutation(len(self.features)), kmax),
        }
