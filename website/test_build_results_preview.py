"""Numerical checks for the measured results exporter."""
import unittest

import pandas as pd
from sklearn.metrics import precision_recall_fscore_support

from build_results_preview import class_scores, rank_scores


class ClassScoresTests(unittest.TestCase):
    def test_supported_scores_match_sklearn_with_false_positives(self):
        truth = pd.Series(['oak', 'oak', 'pine', 'pine', 'pine'])
        predicted = pd.Series(['oak', 'pine', 'oak', 'pine', 'absent'])
        labels = ['oak', 'pine', 'absent', 'never_predicted']
        scores = class_scores(truth, predicted, labels)
        _, recall, f1, support = precision_recall_fscore_support(
            truth, predicted, labels=labels, zero_division=0)
        for index, label in enumerate(labels):
            self.assertEqual(scores[label]['n'], support[index])
            if support[index]:
                self.assertAlmostEqual(scores[label]['accuracy'], recall[index])
                self.assertAlmostEqual(scores[label]['f1'], f1[index])
            else:
                self.assertIsNone(scores[label]['accuracy'])
                self.assertIsNone(scores[label]['f1'])

    def test_no_correct_predictions_is_measured_zero(self):
        scores = class_scores(pd.Series(['oak', 'pine']), pd.Series(['pine', 'oak']), ['oak', 'pine'])
        self.assertEqual(scores['oak'], {'n': 1, 'accuracy': 0., 'f1': 0.})

    def test_empty_cohort_is_missing(self):
        scores = class_scores(pd.Series([], dtype=str), pd.Series([], dtype=str), ['oak'])
        self.assertEqual(scores['oak'], {'n': 0, 'accuracy': None, 'f1': None})


class DirectRankScoresTests(unittest.TestCase):
    def test_parent_and_child_use_their_own_predictions(self):
        # Parent P has only child C, but their separately trained classifiers err differently.
        parent_truth = pd.Series(['P', 'P', 'Q'])
        parent_predictions = pd.Series(['P', 'Q', 'Q'])
        child_truth = pd.Series(['C', 'C', 'D'])
        child_predictions = pd.Series(['C', 'C', 'C'])
        parent = rank_scores(parent_truth, parent_predictions, [{'id': 'parent', 'name': 'P'}, {'id': 'other_parent', 'name': 'Q'}])
        child = rank_scores(child_truth, child_predictions, [{'id': 'child', 'name': 'C'}, {'id': 'other_child', 'name': 'D'}])
        self.assertEqual(parent['parent']['accuracy'], .5)
        self.assertEqual(child['child']['accuracy'], 1.)
        self.assertAlmostEqual(child['child']['f1'], .8)

    def test_wrong_rank_cannot_be_substituted(self):
        with self.assertRaisesRegex(ValueError, 'missing from the displayed rank'):
            rank_scores(pd.Series(['Alliance A']), pd.Series(['Alliance A']), [{'id': 'group', 'name': 'Group G'}])


if __name__ == '__main__':
    unittest.main()
