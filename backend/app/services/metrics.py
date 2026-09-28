"""
FR6: metric computation. Section 9 risk #2, the second-highest architectural
risk in the whole build: "It is easy to write a plausible but wrong PSI/KS
function... verify against ground truth, don't just check it runs." Every
function here is unit-tested in tests/test_metrics.py against hand-computed
examples with a known correct answer, not just checked for "doesn't crash".

Definitions used (per the SRS's own definitions, Section 9.1):
  - AUC: area under the ROC curve, for a binary classifier's scores.
  - Gini = 2*AUC - 1.
  - KS: the two-sample Kolmogorov-Smirnov statistic between the score
    distributions of the positive and negative classes (the standard
    "scorecard KS" used in credit risk, not a KS goodness-of-fit test
    against a theoretical distribution).
  - PSI: Population Stability Index between an "expected" (baseline/training)
    score distribution and an "actual" (current/live) distribution, using
    quantile bins of the expected distribution.
  - Backtest: Brier score (mean squared error between predicted probability
    and realized binary outcome), a standard, well-defined calibration
    metric. The SRS does not specify a particular backtesting methodology,
    so this is a deliberate, documented choice, not an assumption.
"""
import numpy as np
from scipy.stats import ks_2samp
from sklearn.metrics import brier_score_loss, roc_auc_score


def compute_auc(y_true: list[int], y_score: list[float]) -> float:
    """Area under the ROC curve. Requires both classes present."""
    y_true_arr = np.asarray(y_true)
    if len(set(y_true_arr.tolist())) < 2:
        raise ValueError("AUC requires both classes (0 and 1) to be present in y_true")
    return float(roc_auc_score(y_true_arr, np.asarray(y_score)))


def compute_gini(y_true: list[int], y_score: list[float]) -> float:
    """Gini = 2*AUC - 1, per the SRS's own stated definition (Section 9.1).
    Deliberately derived from compute_auc rather than reimplemented, so a
    fix to AUC can't silently diverge from Gini."""
    return 2.0 * compute_auc(y_true, y_score) - 1.0


def compute_ks(y_true: list[int], y_score: list[float]) -> float:
    """
    Scorecard KS: the two-sample KS statistic between the score
    distributions of the positive class (y_true == 1) and negative class
    (y_true == 0). This is scipy's own validated implementation, not a
    hand-rolled ECDF, per Section 7's guidance to use mature libraries for
    solved problems.
    """
    y_true_arr = np.asarray(y_true)
    y_score_arr = np.asarray(y_score)
    pos_scores = y_score_arr[y_true_arr == 1]
    neg_scores = y_score_arr[y_true_arr == 0]
    if len(pos_scores) == 0 or len(neg_scores) == 0:
        raise ValueError("KS requires both classes (0 and 1) to be present in y_true")
    return float(ks_2samp(pos_scores, neg_scores).statistic)


def compute_backtest_brier(y_true: list[int], y_pred_proba: list[float]) -> float:
    """Brier score: mean((p - y)^2). 0 = perfect, 1 = worst possible."""
    return float(brier_score_loss(np.asarray(y_true), np.asarray(y_pred_proba)))


def _psi_from_proportions(expected_props: np.ndarray, actual_props: np.ndarray) -> float:
    """
    The actual PSI formula, isolated as pure math so it can be unit-tested
    against a hand-computed example independent of any binning logic:
        PSI = sum( (actual_i - expected_i) * ln(actual_i / expected_i) )

    A small epsilon guards against div-by-zero / ln(0) for empty bins
    (Section 9's explicit warning: "division-by-zero on sparse bins" is
    exactly the kind of silent-wrong-number bug this function must not have).
    """
    eps = 1e-6
    expected_props = np.clip(expected_props, eps, None)
    actual_props = np.clip(actual_props, eps, None)
    return float(np.sum((actual_props - expected_props) * np.log(actual_props / expected_props)))


def compute_psi(expected: list[float], actual: list[float], bins: int = 10) -> tuple[float, dict]:
    """
    Population Stability Index. Bins are quantile-based cut points of the
    expected (baseline) distribution, which is the standard PSI methodology,
    so each expected bin holds ~1/bins of the baseline population by
    construction, and the actual distribution's proportions are computed
    against those same fixed edges.

    Returns (psi_value, details) where details carries the bin edges and
    per-bin proportions, so a computed PSI can be spot-checked/audited later
    rather than trusted at face value (Section 9's "verify, don't just
    check it runs" applies just as much to production use as to testing).
    """
    expected_arr = np.asarray(expected, dtype=float)
    actual_arr = np.asarray(actual, dtype=float)
    if len(expected_arr) == 0 or len(actual_arr) == 0:
        raise ValueError("PSI requires non-empty expected and actual arrays")

    quantiles = np.linspace(0, 1, bins + 1)
    edges = np.unique(np.quantile(expected_arr, quantiles))
    if len(edges) < 3:
        raise ValueError(
            "Expected distribution has too little variation to form distinct bins "
            "(all values identical or near-identical); PSI is not meaningful here"
        )
    # Extend outer edges so out-of-range actual values fall into the first/last bin
    # rather than being silently dropped from the count.
    edges[0] = -np.inf
    edges[-1] = np.inf

    expected_counts, _ = np.histogram(expected_arr, bins=edges)
    actual_counts, _ = np.histogram(actual_arr, bins=edges)

    expected_props = expected_counts / expected_counts.sum()
    actual_props = actual_counts / actual_counts.sum()

    psi = _psi_from_proportions(expected_props, actual_props)
    details = {
        "bin_edges": [None if not np.isfinite(e) else float(e) for e in edges],
        "expected_proportions": expected_props.tolist(),
        "actual_proportions": actual_props.tolist(),
        "n_bins": len(edges) - 1,
    }
    return psi, details
