import { hash, nfc } from './text';

/** 임베딩 모델 추상화. 브라우저(Web Worker)·Node·테스트에서 각기 다른 구현을 꽂는다. */
export interface Embedder {
  /** 저장된 벡터와 호환 여부를 판단하는 모델 식별자 */
  readonly modelId: string;
  embed(texts: string[], kind: 'query' | 'passage'): Promise<Float32Array[]>;
}

export const DEFAULT_MODEL = 'Xenova/multilingual-e5-small';

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** e5 계열 모델은 입력 앞에 "query: " / "passage: " 접두사를 요구한다. */
export function e5Prefix(text: string, kind: 'query' | 'passage'): string {
  return `${kind}: ${text}`;
}

/**
 * Transformers.js 기반 로컬 임베더. 모델 가중치만 내려받고 대화 내용은 기기 밖으로 나가지 않는다.
 * 패키지는 동적 import — 키워드 전용 모드나 테스트에서는 불러오지 않는다.
 */
export async function createTransformersEmbedder(
  modelId = DEFAULT_MODEL,
  opts: { dtype?: 'fp32' | 'q8'; onProgress?: (p: unknown) => void; batchSize?: number; cacheDir?: string } = {},
): Promise<Embedder> {
  const { pipeline, env } = await import('@huggingface/transformers');
  // 서버·컨테이너에서는 모델 파일을 영구 볼륨에 두어 재시작할 때마다 다시 받지 않게 한다
  if (opts.cacheDir) env.cacheDir = opts.cacheDir;
  const extractor = await pipeline('feature-extraction', modelId, {
    dtype: opts.dtype ?? 'q8',
    progress_callback: opts.onProgress,
  });
  const batchSize = opts.batchSize ?? 16;
  const isE5 = /e5/i.test(modelId);
  return {
    modelId,
    async embed(texts, kind) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize).map((t) => (isE5 ? e5Prefix(t, kind) : t));
        const tensor = await extractor(batch, { pooling: 'mean', normalize: true });
        const [n, dim] = tensor.dims as [number, number];
        const data = tensor.data as Float32Array;
        for (let r = 0; r < n; r++) out.push(Float32Array.from(data.subarray(r * dim, (r + 1) * dim)));
      }
      return out;
    },
  };
}

/**
 * 테스트용 결정적 임베더: 문자 3-gram 해시 특징 벡터.
 * 의미를 이해하지 못하므로 검색 품질 평가가 아니라 파이프라인 동작 검증에만 쓴다.
 */
export class HashEmbedder implements Embedder {
  readonly modelId = 'test/char-trigram-hash';
  constructor(private readonly dim = 256) {}
  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => {
      const v = new Float32Array(this.dim);
      const s = ` ${nfc(t).toLowerCase().replace(/\s+/g, ' ')} `;
      for (let i = 0; i + 3 <= s.length; i++) {
        const h = parseInt(hash(s.slice(i, i + 3)).slice(0, 8), 16);
        v[h % this.dim]! += 1;
      }
      let norm = 0;
      for (const x of v) norm += x * x;
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < v.length; i++) v[i]! /= norm;
      return v;
    });
  }
}
