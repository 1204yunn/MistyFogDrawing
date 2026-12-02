const GRID_SIZE = 50;
const MIN_STROKE = .008;
const MIN_STEP = .001;
const MAX_MOVEMENT_GAP = 250;

export class DrawingStats {
  constructor(start, end) {
    this.start = start;
    this.end = end;
    this.strokeCount = 0;
    this.length = 0;
    this.drawingMs = 0;
    this.firstStrokeMs = null;
    this.cells = new Set();
    this.cellVisits = 0;
  }

  begin(point) {
    this.stroke = { origin: point, last: point, pending: [], valid: false, lastCell: null };
  }

  move(point, paint) {
    const stroke = this.stroke;
    if (!stroke || point.time < stroke.last.time || point.time >= this.end) return;
    const from = stroke.last;
    const length = Math.hypot(point.x - from.x, point.y - from.y);
    if (length < MIN_STEP) return;
    stroke.last = point;
    const segment = { from, to: point, length };
    if (stroke.valid) {
      this.record(segment, paint);
      return;
    }
    stroke.pending.push(segment);
    if (Math.hypot(point.x - stroke.origin.x, point.y - stroke.origin.y) < MIN_STROKE) return;
    stroke.valid = true;
    this.strokeCount++;
    this.firstStrokeMs ??= stroke.origin.time - this.start;
    for (const pending of stroke.pending) this.record(pending, paint);
    stroke.pending = [];
  }

  record({ from, to, length }, paint) {
    paint(from, to);
    this.length += length;
    const elapsed = to.time - from.time;
    if (elapsed <= MAX_MOVEMENT_GAP) this.drawingMs += elapsed;
    // Sample the line through a fixed normalized grid. Repeated passes share cells.
    const steps = Math.ceil(length * GRID_SIZE * 2);
    for (let i = 0; i <= steps; i++) {
      const x = Math.min(GRID_SIZE - 1, Math.floor((from.x + (to.x - from.x) * i / steps) * GRID_SIZE));
      const y = Math.min(GRID_SIZE - 1, Math.floor((from.y + (to.y - from.y) * i / steps) * GRID_SIZE));
      const cell = y * GRID_SIZE + x;
      // Adjacent samples in the same cell are one visit, even across pointer events.
      if (cell === this.stroke.lastCell) continue;
      this.stroke.lastCell = cell;
      this.cellVisits++;
      this.cells.add(cell);
    }
  }

  endStroke() {
    this.stroke = null;
  }

  summary() {
    return {
      firstStrokeMs: this.firstStrokeMs,
      strokeCount: this.strokeCount,
      length: this.length,
      drawingMs: this.drawingMs,
      pauseMs: this.end - this.start - this.drawingMs,
      coverage: this.cells.size / GRID_SIZE ** 2,
      repeatRatio: this.cellVisits ? 1 - this.cells.size / this.cellVisits : 0,
    };
  }
}
