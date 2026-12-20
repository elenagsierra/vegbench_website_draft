"""Export measured fixed-imagery, full-budget hierarchy results for the static site.

Run with the research environment from vegbench_test/:
  uv run ../vegbench_website_draft/website/build_results_preview.py
The historical filename is retained; this no longer generates illustrative scores.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
COHORTS = {'acc': 'test_aa', 'strat': 'test_strat'}
METRICS = ('accuracy', 'balanced_accuracy', 'hierarchical_accuracy', 'f1_macro')
TEMPORAL = {'alphaearth', 'tessera_v1', 'olmoearth_v1_3'}
REMOTE = {'satclip', 'werk_lidar', 'naip_center_pixel', 'sentinel_center_pixel', 'landsat_center_pixel'}
FEATURE = {'lat_lon', 'lat_lon_copernicus', 'copernicus_glo30', 'polaris'}
NAMES = {'alphaearth': 'AlphaEarth', 'olmoearth_v1_3': 'OlmoEarth v1.3', 'tessera_v1': 'TESSERA',
         'dinov3_sat': 'DINOv3-Sat', 'dinov3': 'DINOv3', 'clay_naip': 'Clay',
         'clay_sentinel': 'Clay', 'ResNet50': 'ResNet-50', 'ViT-Large': 'ViT-Large',
         'prithvi_v2_hls': 'Prithvi v2 HLS'}
SENSORS = {'naip': 'NAIP', 'sentinel': 'Sentinel-2', 'landsat': 'Landsat', 'hls': 'HLS'}
DEFAULT_MODELS = ['alphaearth:global', 'dinov3_sat:naip', 'olmoearth_v1_3:global',
                  'tessera_v1:global', 'dinov3:naip', 'ResNet50:naip', 'ViT-Large:naip']


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write_json(path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n')


def family(model, source):
    if model in TEMPORAL:
        return 'Time Series GeoFMs'
    if model in REMOTE:
        return 'Other remotely sensed'
    if model in FEATURE:
        return 'Feature baselines'
    return {'naip': 'NAIP images', 'sentinel': 'Sentinel-2 images',
            'landsat': 'Landsat images', 'hls': 'Landsat images'}[source]


def class_scores(truth, predicted, labels):
    """Per-class recall (the figure's accuracy) and one-vs-rest F1.

    Absent ground-truth support is missing, even if there are false positives.
    False positives from every other class still enter supported classes' F1.
    """
    support = truth.value_counts()
    positives = predicted.value_counts()
    correct = truth.loc[truth.eq(predicted)].value_counts()
    result = {}
    for label in labels:
        n = int(support.get(label, 0))
        tp = int(correct.get(label, 0))
        result[label] = dict(n=n, accuracy=tp / n if n else None,
                             f1=2 * tp / (n + int(positives.get(label, 0))) if n else None)
    return result


def rank_scores(truth, predicted, nodes):
    """Score direct predictions against the class labels at one hierarchy rank."""
    names = [node['name'] for node in nodes]
    if len(set(names)) != len(names):
        raise ValueError('Hierarchy contains ambiguous labels at the same rank')
    if not set(truth) <= set(names) or not set(predicted) <= set(names):
        raise ValueError('Direct prediction labels are missing from the displayed rank')
    scores = class_scores(truth, predicted, names)
    return {node['id']: scores[node['name']] for node in nodes}


def build(research, output):
    sys.path.insert(0, str(research / 'reproducability/d_analyze_results'))
    from compute_metrics import HIERARCHY_COLUMNS, prediction_hierarchy_paths, aa_scores, classification_metrics

    suite = research / 'reproducability/c_run_prediction/results'
    benchmark_path = research / 'reproducability/a_make_benchmark/ii_split/benchmark.csv'
    benchmark_hash = digest(benchmark_path)
    identity = json.loads((suite / 'suite_identity.json').read_text())
    if identity['benchmark_sha256'] != benchmark_hash:
        raise ValueError('Suite identity does not match the current benchmark')
    benchmark = pd.read_csv(benchmark_path, dtype={'SurveyID': str}, low_memory=False).set_index('SurveyID')
    targets = list(HIERARCHY_COLUMNS)[:7]
    test_all = benchmark.loc[benchmark.split.isin(COHORTS.values())]
    paths = prediction_hierarchy_paths(benchmark.reset_index())
    figure_path = HERE / 'dist/data/figure/figure.json'
    figure = json.loads(figure_path.read_text())
    nodes = [{**{key: node[key] for key in ('id', 'parent', 'name', 'depth', 'count', 'color')},
              'target': targets[node['depth']]} for node in figure['nodes']]
    leaf_paths = {node['name']: node['path'] for node in figure['nodes'] if node['depth'] == 6}
    if set(leaf_paths) != set(benchmark.Alliance.dropna()):
        raise ValueError('Overview hierarchy and benchmark alliances differ')
    for alliance, path in paths['alliance'].items():
        if any(value is not None and value != leaf_paths[alliance][depth] for depth, value in enumerate(path)):
            raise ValueError('Overview hierarchy differs from the evaluation hierarchy')
    runs = []
    for marker in sorted((suite / 'fixed_all_years').rglob('selection.json')):
        config = json.loads(marker.with_name('config.json').read_text())
        if (config['target'] in targets and float(config['budget']) == 1
                and (config['target'] == 'alliance' or config.get('probe', 'image') in ('linear', 'image'))):
            if config['data_variant'] != 'fixed' or config.get('inference_only'):
                raise ValueError('Unexpected training or imagery configuration')
            runs.append((marker.parent, config))
    if not runs:
        raise ValueError('No completed full-budget hierarchy runs')
    grouped = defaultdict(list)
    tree_seeds = {cohort: defaultdict(lambda: defaultdict(list)) for cohort in COHORTS}
    models = {}
    sources = {}
    checks = 0
    max_difference = 0.
    for index, (run, config) in enumerate(runs):
        configured_benchmark = Path(config['benchmark'])
        if not configured_benchmark.is_absolute():
            configured_benchmark = research / configured_benchmark
        if configured_benchmark.resolve() != benchmark_path.resolve():
            raise ValueError(f'{run}: unexpected benchmark')
        target = config['target']
        column = HIERARCHY_COLUMNS[target]
        training = benchmark.loc[benchmark.split.eq('train') & benchmark[column].notna(), column]
        test = test_all.loc[test_all[column].notna()]
        train = pd.read_csv(run / 'train_ids.csv', dtype=str, keep_default_na=False)
        if train.survey_point_id.duplicated().any() or set(train.survey_point_id) != set(training.index):
            raise ValueError(f'{run}: full-budget training IDs differ from benchmark')
        if not np.array_equal(train.label, training.loc[train.survey_point_id]):
            raise ValueError(f'{run}: saved training labels differ from benchmark')
        classes = pd.read_csv(run / 'classes.csv', dtype=str, keep_default_na=False)
        if classes.label.duplicated().any() or classes.label_index.astype(int).tolist() != list(range(len(classes))):
            raise ValueError(f'{run}: invalid class vocabulary')
        class_names = classes.label.tolist()
        class_ids = {name: i for i, name in enumerate(class_names)}
        train_ids = np.array([class_ids[name] for name in train.label.unique()])
        predicted = pd.read_csv(run / 'test_predictions.csv', dtype=str, keep_default_na=False,
                                usecols=['survey_point_id', 'split', 'true_label', 'predicted_label'])
        if predicted.survey_point_id.duplicated().any() or set(predicted.survey_point_id) != set(test.index):
            raise ValueError(f'{run}: test prediction IDs differ from benchmark')
        predicted = predicted.set_index('survey_point_id').loc[test.index]
        if not predicted.true_label.eq(test[column]).all() or not predicted.split.eq(test.split).all():
            raise ValueError(f'{run}: prediction truth or cohort differs from benchmark')
        if not predicted.predicted_label.isin(class_names).all():
            raise ValueError(f'{run}: predicted labels outside class vocabulary')
        model = config.get('embedding_model', config.get('model'))
        model = {'ViT-L/16': 'ViT-Large'}.get(model, model)
        source, probe, seed = config['source'], config.get('probe', 'image'), int(config['seed'])
        key = (model, source, probe, target)
        model_id = f'{model}:{source}'
        for cohort, split in COHORTS.items():
            frame = predicted.loc[predicted.split.eq(split)].copy()
            total = len(frame)
            frame = frame.loc[frame.true_label.isin(set(train.label))]
            y_true = frame.true_label.map(class_ids).to_numpy(int)
            y_pred = frame.predicted_label.map(class_ids).to_numpy(int)
            metrics = classification_metrics(y_true, y_pred, len(class_names), training_labels=train_ids)
            for hierarchy_column in HIERARCHY_COLUMNS.values():
                frame[hierarchy_column] = test.loc[frame.index, hierarchy_column]
            metrics['balanced_accuracy'] = metrics['recall_macro']
            metrics['hierarchical_accuracy'] = float(aa_scores(frame, paths).mean() / 5) if target == 'alliance' else None
            grouped[(*key, cohort)].append(dict(seed=seed, n=len(frame), total=total, **{m: metrics[m] for m in METRICS}))
            if probe in ('linear', 'image'):
                display = NAMES.get(model, model.replace('_', ' '))
                if source in SENSORS:
                    display += f' · {SENSORS[source]}'
                models[model_id] = dict(id=model_id, name=display, family=family(model, source),
                                        model=model, source=source, probe=probe)
                depth = targets.index(target)
                rank_nodes = [node for node in nodes if node['depth'] == depth]
                scores = rank_scores(frame.true_label, frame.predicted_label, rank_nodes)
                for node_id, score in scores.items():
                    tree_seeds[cohort][node_id][model_id].append(score)
                supported = [score for score in scores.values() if score['n']]
                exact = sum(score['accuracy'] * score['n'] for score in supported) / len(frame)
                balanced = np.mean([score['accuracy'] for score in supported])
                macro_f1 = np.mean([score['f1'] for score in supported])
                for left, right in [(exact, metrics['accuracy']), (balanced, metrics['balanced_accuracy']), (macro_f1, metrics['f1_macro'])]:
                    difference = abs(left - right)
                    max_difference = max(max_difference, difference)
                    if difference > 1e-12:
                        raise ValueError('Per-class scores disagree with aggregate evaluator')
                    checks += 1
        sources[str(run.relative_to(suite))] = {name: digest(run / name) for name in
                                              ('config.json', 'selection.json', 'classes.csv', 'train_ids.csv', 'test_predictions.csv')}
        if (index + 1) % 30 == 0:
            print(f'Validated {index + 1}/{len(runs)} runs', flush=True)
    rows = []
    for (model, source, probe, target, cohort), values in sorted(grouped.items()):
        if sorted(row['seed'] for row in values) != [0, 1, 2] or len({row['n'] for row in values}) != 1:
            raise ValueError('Every configuration must have three seeds with identical support')
        row = dict(model=model, source=source, group=family(model, source), probe=probe,
                   target=target, budget=100, test_type=cohort, n=values[0]['n'],
                   total=values[0]['total'], seeds=[0, 1, 2], seed_count=3)
        for metric in METRICS:
            scores = [value[metric] for value in values]
            row[metric] = float(np.mean(scores)) if scores[0] is not None else None
            row[f'{metric}_std'] = float(np.std(scores, ddof=1)) if scores[0] is not None else None
        rows.append(row)
    tree = {}
    for cohort, by_node in tree_seeds.items():
        tree[cohort] = dict(values={})
        for node in nodes:
            tree[cohort]['values'][node['id']] = {}
            for model_id in models:
                values = by_node[node['id']][model_id]
                if len(values) != 3 or len({value['n'] for value in values}) != 1:
                    raise ValueError('Incomplete hierarchy seed coverage')
                score = dict(n=values[0]['n'], seed_count=3)
                for metric in ('accuracy', 'f1'):
                    scores = [value[metric] for value in values]
                    score[metric] = float(np.mean(scores)) if score['n'] else None
                    score[f'{metric}_std'] = float(np.std(scores, ddof=1)) if score['n'] else None
                tree[cohort]['values'][node['id']][model_id] = score
    snapshot_hash = hashlib.sha256(json.dumps(sources, sort_keys=True).encode()).hexdigest()
    snapshot = dict(id=f'fixed-all-years-hierarchy-budget100-{snapshot_hash[:12]}', runs=len(runs),
                    training_regime='fixed_all_years', data_variant='fixed', targets=targets, prediction_kind='direct', budget=100,
                    seeds=[0, 1, 2], benchmark_sha256=benchmark_hash,
                    eligibility='Ground-truth class at each target rank occurs in the saved full-budget training labels.',
                    source_digest=snapshot_hash)
    split_counts = {split: int(count) for split, count in benchmark.split.value_counts().items()}
    split_counts['test_acc'] = split_counts.pop('test_aa')
    results = dict(schema_version=1, score_kind='measured', paper_snapshot=snapshot,
                   dataset=dict(samples=len(benchmark), split_counts=split_counts), ranks=targets, results=rows)
    preferred = DEFAULT_MODELS
    ordered_models = sorted(models.values(), key=lambda m: (preferred.index(m['id']) if m['id'] in preferred else len(preferred), m['family'], m['name']))
    hierarchy = dict(schema_version=1, score_kind='measured', prediction_kind='direct', paper_snapshot=snapshot,
                     description='Full-budget fixed-imagery models trained separately at each hierarchy rank. '
                                 'Accuracy is per-class recall; F1 is one-vs-rest. Means over three seeds; '
                                 'classes without test support show a dash. Missing annotations are excluded at the corresponding rank.',
                     hierarchy_sha256=digest(figure_path), ranks=figure['ranks'], models=ordered_models,
                     default_models=DEFAULT_MODELS, nodes=nodes, cohorts=tree)
    verification = dict(status='validated_predictions', benchmark_hash_matches_suite=True,
                        benchmark_sha256=benchmark_hash, runs=len(runs), summary_rows=len(rows),
                        figure_models=len(models), hierarchy_nodes=len(nodes),
                        point_summary_checks=checks, point_summary_max_absolute_difference=max_difference,
                        runs_by_target={target: sum(config['target'] == target for _, config in runs) for target in targets},
                        sources=sources, evaluator_sha256=digest(research / 'reproducability/d_analyze_results/compute_metrics.py'))
    # Validate everything before replacing the published bundles.
    output.mkdir(parents=True, exist_ok=True)
    write_json(output / 'results.json', results)
    write_json(output / 'results-preview.json', hierarchy)
    write_json(output / 'results-verification.json', verification)
    print(f'Wrote {len(rows)} measured table rows and {len(models)} hierarchy model columns ({len(nodes)} nodes).')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--research-root', type=Path, default=HERE.parents[1] / 'vegbench_test')
    parser.add_argument('--output-dir', type=Path, default=HERE / 'dist/data')
    args = parser.parse_args()
    build(args.research_root.resolve(), args.output_dir.resolve())
