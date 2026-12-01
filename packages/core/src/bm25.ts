import { tokenize } from './text';

/** 고전 BM25 (k1=1.2, b=0.75). 문서 = 대화 세그먼트. */
export class Bm25Index {
  private readonly docs: Map<string, Map<string, number>> = new Map();
  private readonly lengths: Map<string, number> = new Map();
  private readonly df: Map<string, number> = new Map();
  private avgLen = 0;

  constructor(
    docs: { id: string; text: string }[],
    private readonly k1 = 1.2,
    private readonly b = 0.75,
  ) {
    let total = 0;
    for (const d of docs) {
      const tf = new Map<string, number>();
      const toks = tokenize(d.text);
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      this.docs.set(d.id, tf);
      this.lengths.set(d.id, toks.length);
      total += toks.length;
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = docs.length ? total / docs.length : 0;
  }

  get size(): number {
    return this.docs.size;
  }

  private idf(term: string): number {
    const n = this.docs.size;
    const df = this.df.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  /** 문서 id → BM25 점수 (0보다 큰 것만) */
  score(query: string, only?: Set<string>): Map<string, number> {
    const terms = [...new Set(tokenize(query))];
    const out = new Map<string, number>();
    for (const [docId, tf] of this.docs) {
      if (only && !only.has(docId)) continue;
      const len = this.lengths.get(docId) ?? 0;
      let s = 0;
      for (const t of terms) {
        const f = tf.get(t);
        if (!f) continue;
        s += (this.idf(t) * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * len) / (this.avgLen || 1)));
      }
      if (s > 0) out.set(docId, s);
    }
    return out;
  }
}
