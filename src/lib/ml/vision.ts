/**
 * Frame-based blob detection for the crowd camera.
 *
 * Runs a genuine image-processing pipeline on canvas pixel data:
 * luma thresholding -> binary mask -> connected-component labelling ->
 * area filter -> centroids. The camera feed is simulated, but detection
 * operates purely on the rendered frame — it never sees the simulation state.
 */

export interface Blob {
  x: number;
  y: number;
  area: number;
}

export interface DetectionResult {
  blobs: Blob[];
  processingMs: number;
  width: number;
  height: number;
}

/**
 * Detect dark, person-sized blobs on a light floor.
 * @param sensitivity 0-100; higher exposes fainter/smaller blobs
 * @param minAreaPx blobs smaller than this are treated as noise
 */
export function detectBlobs(
  img: ImageData,
  sensitivity: number,
  minAreaPx: number,
): DetectionResult {
  const t0 = performance.now();
  const { data, width: w, height: h } = img;

  // luma cut: people are drawn dark on a light floor; higher sensitivity
  // lowers the cut so shadows / partial occlusions also pass
  const cut = 160 - sensitivity * 0.8;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma < cut) mask[i] = 1;
  }

  // connected components (4-neighbour BFS with explicit stack)
  const blobs: Blob[] = [];
  const labels = new Int32Array(w * h); // 0 = unvisited
  let next = 0;
  const stack = new Int32Array(w * h);

  for (let start = 0; start < w * h; start++) {
    if (mask[start] === 0 || labels[start] !== 0) continue;
    next++;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = next;
    let sumX = 0, sumY = 0, area = 0;

    while (sp > 0) {
      const p = stack[--sp];
      const px = p % w, py = (p / w) | 0;
      sumX += px; sumY += py; area++;
      // neighbours
      if (px > 0 && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = next; stack[sp++] = p - 1; }
      if (px < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = next; stack[sp++] = p + 1; }
      if (py > 0 && mask[p - w] && !labels[p - w]) { labels[p - w] = next; stack[sp++] = p - w; }
      if (py < h - 1 && mask[p + w] && !labels[p + w]) { labels[p + w] = next; stack[sp++] = p + w; }
    }

    if (area >= minAreaPx) {
      blobs.push({ x: sumX / area, y: sumY / area, area });
    }
  }

  return { blobs, processingMs: performance.now() - t0, width: w, height: h };
}

/** Exponential moving average for smoothing frame-to-frame estimates. */
export function ema(prev: number, next: number, alpha = 0.3): number {
  return prev == null ? next : Math.round((alpha * next + (1 - alpha) * prev) * 10) / 10;
}
