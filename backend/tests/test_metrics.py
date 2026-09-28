"""
Section 9 risk #2, addressed directly: every metric function is checked
against a hand-computed answer worked out independently of the code (shown
in each test's docstring/comment), not just "does it run without an
exception". This is the discipline the build spec is explicit about:
"verify against ground truth, don't just check it runs."
"""
import math

import numpy as np
import pytest

from app.services.metrics import (
    compute_auc,
    compute_backtest_brier,
    compute_gini,
    compute_ks,
    compute_psi,
    _psi_from_proportions,
)


# ---------------------------------------------------------------------------
# AUC
# ---------------------------------------------------------------------------

def test_auc_perfect_separation_is_one():
    y_true = [0, 0, 1, 1]
    y_score = [0.1, 0.2, 0.8, 0.9]
    assert compute_auc(y_true, y_score) == pytest.approx(1.0)


def test_auc_perfect_inversion_is_zero():
    y_true = [0, 0, 1, 1]
    y_score = [0.9, 0.8, 0.2, 0.1]
    assert compute_auc(y_true, y_score) == pytest.approx(0.0)


def test_auc_hand_computed_partial_overlap():
    """
    pos=[0.6, 0.9], neg=[0.7, 0.8]. By hand (Mann-Whitney U):
    sorted combined: 0.6(pos, rank1), 0.7(neg, rank2), 0.8(neg, rank3), 0.9(pos, rank4)
    sum of ranks for positives = 1 + 4 = 5
    U = 5 - n_pos*(n_pos+1)/2 = 5 - 2*3/2 = 5 - 3 = 2
    AUC = U / (n_pos * n_neg) = 2 / (2*2) = 0.5
    """
    y_true = [1, 0, 0, 1]
    y_score = [0.6, 0.7, 0.8, 0.9]
    assert compute_auc(y_true, y_score) == pytest.approx(0.5)


def test_auc_requires_both_classes():
    with pytest.raises(ValueError):
        compute_auc([1, 1, 1], [0.1, 0.2, 0.3])


# ---------------------------------------------------------------------------
# Gini = 2*AUC - 1
# ---------------------------------------------------------------------------

def test_gini_matches_auc_formula():
    y_true = [0, 0, 1, 1]
    y_score = [0.1, 0.2, 0.8, 0.9]
    auc = compute_auc(y_true, y_score)
    gini = compute_gini(y_true, y_score)
    assert gini == pytest.approx(2 * auc - 1)
    assert gini == pytest.approx(1.0)  # perfect separation -> AUC=1 -> Gini=1


def test_gini_at_auc_half_is_zero():
    y_true = [1, 0, 0, 1]
    y_score = [0.6, 0.7, 0.8, 0.9]  # AUC = 0.5, hand-computed above
    assert compute_gini(y_true, y_score) == pytest.approx(0.0, abs=1e-9)


# ---------------------------------------------------------------------------
# KS (scorecard KS: two-sample KS between positive- and negative-class scores)
# ---------------------------------------------------------------------------

def test_ks_identical_distributions_is_zero():
    y_true = [1, 1, 1, 0, 0, 0]
    y_score = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]
    assert compute_ks(y_true, y_score) == pytest.approx(0.0)


def test_ks_complete_separation_is_one():
    y_true = [1, 1, 1, 0, 0, 0]
    y_score = [0.9, 0.8, 0.7, 0.3, 0.2, 0.1]
    assert compute_ks(y_true, y_score) == pytest.approx(1.0)


def test_ks_hand_computed_partial_overlap():
    """
    pos=[1,2,3,4], neg=[2,3,4,5] (as scores). By hand, ECDFs at each value:
      x=1: F_pos=0.25, F_neg=0.00  -> diff 0.25
      x=2: F_pos=0.50, F_neg=0.25  -> diff 0.25
      x=3: F_pos=0.75, F_neg=0.50  -> diff 0.25
      x=4: F_pos=1.00, F_neg=0.75  -> diff 0.25
      x=5: F_pos=1.00, F_neg=1.00  -> diff 0.00
    max diff = 0.25
    """
    y_true = [1, 1, 1, 1, 0, 0, 0, 0]
    y_score = [1, 2, 3, 4, 2, 3, 4, 5]
    assert compute_ks(y_true, y_score) == pytest.approx(0.25)


def test_ks_requires_both_classes():
    with pytest.raises(ValueError):
        compute_ks([1, 1, 1], [0.1, 0.2, 0.3])


# ---------------------------------------------------------------------------
# Backtest (Brier score)
# ---------------------------------------------------------------------------

def test_brier_perfect_predictions_is_zero():
    assert compute_backtest_brier([1, 0, 1, 0], [1.0, 0.0, 1.0, 0.0]) == pytest.approx(0.0)


def test_brier_worst_predictions_is_one():
    assert compute_backtest_brier([1, 0, 1, 0], [0.0, 1.0, 0.0, 1.0]) == pytest.approx(1.0)


def test_brier_always_half_on_balanced_outcomes():
    """p=0.5 always, y balanced 50/50 -> mean((0.5-y)^2) = 0.25 for every row."""
    assert compute_backtest_brier([1, 0, 1, 0], [0.5, 0.5, 0.5, 0.5]) == pytest.approx(0.25)


def test_brier_hand_computed_mixed_case():
    """
    p=[0.8, 0.2, 0.6], y=[1, 0, 1]
    errors: (0.8-1)^2=0.04, (0.2-0)^2=0.04, (0.6-1)^2=0.16
    mean = (0.04+0.04+0.16)/3 = 0.24/3 = 0.08
    """
    assert compute_backtest_brier([1, 0, 1], [0.8, 0.2, 0.6]) == pytest.approx(0.08)


# ---------------------------------------------------------------------------
# PSI
# ---------------------------------------------------------------------------

def test_psi_formula_hand_computed():
    """
    expected = [0.20]*5 (uniform quintiles), actual = [0.10, 0.15, 0.20, 0.25, 0.30]
    PSI = sum((a-e)*ln(a/e)):
      bin1: (0.10-0.20)*ln(0.5)   = -0.10 * -0.693147 = 0.0693147
      bin2: (0.15-0.20)*ln(0.75)  = -0.05 * -0.287682 = 0.0143841
      bin3: (0.20-0.20)*ln(1.0)   =  0.00 *  0        = 0
      bin4: (0.25-0.20)*ln(1.25)  =  0.05 *  0.223144 = 0.0111572
      bin5: (0.30-0.20)*ln(1.5)   =  0.10 *  0.405465 = 0.0405465
    sum = 0.1354025 (approximately)
    """
    expected_props = np.array([0.20, 0.20, 0.20, 0.20, 0.20])
    actual_props = np.array([0.10, 0.15, 0.20, 0.25, 0.30])
    psi = _psi_from_proportions(expected_props, actual_props)
    assert psi == pytest.approx(0.1354025, abs=1e-5)


def test_psi_identical_distributions_is_near_zero():
    rng = np.random.default_rng(42)
    data = rng.normal(size=2000)
    psi, _ = compute_psi(expected=data.tolist(), actual=data.tolist(), bins=10)
    assert psi == pytest.approx(0.0, abs=1e-9)


def test_psi_shifted_distribution_is_clearly_positive():
    """A distribution shifted by a full standard deviation should show
    substantial, unambiguous drift (PSI well above the commonly-cited 0.2
    'significant drift' threshold, not just 'greater than zero', which
    would pass even for a near-meaningless PSI function)."""
    rng = np.random.default_rng(42)
    expected = rng.normal(loc=0.0, scale=1.0, size=5000)
    actual = rng.normal(loc=1.0, scale=1.0, size=5000)
    psi, details = compute_psi(expected=expected.tolist(), actual=actual.tolist(), bins=10)
    assert psi > 0.5
    assert details["n_bins"] == 10
    assert math.isclose(sum(details["expected_proportions"]), 1.0, abs_tol=1e-9)
    assert math.isclose(sum(details["actual_proportions"]), 1.0, abs_tol=1e-9)


def test_psi_rejects_degenerate_expected_distribution():
    with pytest.raises(ValueError):
        compute_psi(expected=[5.0] * 100, actual=[1.0, 2.0, 3.0], bins=10)
