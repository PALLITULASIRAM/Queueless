/**
 * Gradient Boosted Regression Trees for waiting-time prediction.
 *
 * Implemented from scratch (no ML dependency): squared-error gradient
 * boosting over depth-limited regression trees, trained on the
 * waiting_time_history table. Supports train/test split, MAE / RMSE / R2
 * evaluation and per-token prediction with feature snapshots.
 */

export interface Sample {
  features: number[];
  label: number;
}

export interface EvalMetrics {
  mae: number;
  rmse: number;
  r2: number;
  trainSize: number;
  testSize: number;
}

export interface FeatureSchema {
  names: string[];
  build: (input: PredictionInput) => number[];
}

export interface PredictionInput {
  peopleAhead: number;
  activeCounters: number;
  hourOfDay: number;
  dayOfWeek: number;
  baseDuration: number;
}

export const featureSchema: FeatureSchema = {
  names: ['people_ahead', 'active_counters', 'hour_of_day', 'day_of_week', 'base_duration'],
  build: (i: PredictionInput) => [
    i.peopleAhead,
    i.activeCounters,
    i.hourOfDay,
    i.dayOfWeek,
    i.baseDuration,
  ],
};

interface TreeNode {
  leaf: boolean;
  value?: number;
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

interface Tree {
  root: TreeNode;
  learningRate: number;
}

const MAX_TREES = 120;
const LEARNING_RATE = 0.12;
const MAX_DEPTH = 4;
const MIN_SAMPLES_SPLIT = 8;

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function buildTree(
  samples: Sample[],
  indices: number[],
  depth: number,
  residuals: number[]
): TreeNode {
  const n = indices.length;
  const mean = indices.reduce((a, i) => a + residuals[i], 0) / n;

  if (depth >= MAX_DEPTH || n < MIN_SAMPLES_SPLIT) {
    return { leaf: true, value: mean };
  }

  let bestSse = Infinity;
  let bestFeature = -1;
  let bestThreshold = 0;

  const nFeatures = samples[0].features.length;
  for (let f = 0; f < nFeatures; f++) {
    const values = indices.map((i) => samples[i].features[f]);
    const uniq = [...new Set(values)].sort((a, b) => a - b);
    const candidates: number[] = [];
    for (let k = 1; k < uniq.length; k++) candidates.push((uniq[k - 1] + uniq[k]) / 2);
    const step = Math.max(1, Math.floor(candidates.length / 16));
    for (let k = 0; k < candidates.length; k += step) {
      const thr = candidates[k];
      let sumL = 0, sumR = 0, cL = 0;
      for (const i of indices) {
        if (samples[i].features[f] <= thr) { sumL += residuals[i]; cL++; }
        else sumR += residuals[i];
      }
      const cR = n - cL;
      if (cL < 2 || cR < 2) continue;
      const meanL = sumL / cL, meanR = sumR / cR;
      let sse = 0;
      for (const i of indices) {
        const d = residuals[i] - (samples[i].features[f] <= thr ? meanL : meanR);
        sse += d * d;
      }
      if (sse < bestSse) { bestSse = sse; bestFeature = f; bestThreshold = thr; }
    }
  }

  if (bestFeature < 0) return { leaf: true, value: mean };

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (const i of indices) {
    (samples[i].features[bestFeature] <= bestThreshold ? leftIdx : rightIdx).push(i);
  }

  return {
    leaf: false,
    feature: bestFeature,
    threshold: bestThreshold,
    left: buildTree(samples, leftIdx, depth + 1, residuals),
    right: buildTree(samples, rightIdx, depth + 1, residuals),
  };
}

function predictNode(node: TreeNode, features: number[]): number {
  let cur = node;
  while (!cur.leaf) {
    cur = features[cur.feature!] <= cur.threshold! ? cur.left! : cur.right!;
  }
  return cur.value!;
}

export class GBTRegressor {
  private trees: Tree[] = [];
  private baseValue = 0;
  private schema: FeatureSchema;

  constructor(schema: FeatureSchema) {
    this.schema = schema;
  }

  fit(samples: Sample[], onProgress?: (frac: number) => void) {
    if (samples.length === 0) return;
    const labels = samples.map((s) => s.label);
    this.baseValue = median(labels);
    const residuals = labels.map((l) => l - this.baseValue);
    this.trees = [];

    for (let t = 0; t < MAX_TREES; t++) {
      const root = buildTree(samples, samples.map((_, i) => i), 0, residuals);
      for (let i = 0; i < samples.length; i++) {
        residuals[i] -= LEARNING_RATE * predictNode(root, samples[i].features);
      }
      this.trees.push({ root, learningRate: LEARNING_RATE });
      if (onProgress && t % 20 === 0) onProgress(t / MAX_TREES);
    }
    onProgress?.(1);
  }

  /** Predict from the structured input (schema-ordered features). */
  predict(input: PredictionInput): number {
    return this.predictFromFeatures(this.schema.build(input));
  }

  /** Predict from a raw feature vector already in schema order. */
  predictFromFeatures(features: number[]): number {
    if (this.trees.length === 0) return Math.max(0, this.baseValue);
    let out = this.baseValue;
    for (const tree of this.trees) {
      out += tree.learningRate * predictNode(tree.root, features);
    }
    return Math.max(0, out);
  }

  get trained() {
    return this.trees.length > 0;
  }

  get treeCount() {
    return this.trees.length;
  }
}

export function evaluate(model: GBTRegressor, samples: Sample[]): EvalMetrics {
  if (samples.length === 0) {
    return { mae: 0, rmse: 0, r2: 0, trainSize: 0, testSize: 0 };
  }
  const labels = samples.map((s) => s.label);
  const mean = labels.reduce((a, b) => a + b, 0) / labels.length;
  let mae = 0, sqSum = 0, ssRes = 0, ssTot = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = model.predictFromFeatures(samples[i].features);
    const e = p - labels[i];
    mae += Math.abs(e);
    sqSum += e * e;
    ssRes += e * e;
    ssTot += (labels[i] - mean) ** 2;
  }
  mae /= samples.length;
  const rmse = Math.sqrt(sqSum / samples.length);
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
  return { mae, rmse, r2, trainSize: samples.length, testSize: samples.length };
}

export function trainTestSplit(samples: Sample[], testFrac = 0.2) {
  const shuffled = [...samples];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const cut = Math.max(1, Math.floor(shuffled.length * (1 - testFrac)));
  return { train: shuffled.slice(0, cut), test: shuffled.slice(cut) };
}
