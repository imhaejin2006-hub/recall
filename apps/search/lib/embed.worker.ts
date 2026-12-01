/// <reference lib="webworker" />
/**
 * 브라우저 안에서 다국어 임베딩 모델(Transformers.js)을 실행하는 Web Worker.
 * 모델 가중치만 내려받고(최초 1회, 브라우저 캐시에 저장), 대화 텍스트는 이 워커 밖으로 나가지 않는다.
 * 색인 생성이 UI 스레드를 막지 않게 워커로 분리했다(11.1).
 */
import { createTransformersEmbedder, type Embedder } from '@recall/core';

type Req =
  | { type: 'load'; model: string }
  | { type: 'embed'; id: number; texts: string[]; kind: 'query' | 'passage' };

let embedder: Embedder | null = null;
let loading: Promise<Embedder> | null = null;

const post = (msg: unknown, transfer: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);

self.onmessage = async (e: MessageEvent<Req>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    try {
      loading ??= createTransformersEmbedder(msg.model, {
        onProgress: (p) => {
          const x = p as { status?: string; progress?: number; file?: string };
          if (x.status === 'progress') post({ type: 'progress', file: x.file, progress: x.progress });
        },
      });
      embedder = await loading;
      post({ type: 'ready', model: embedder.modelId });
    } catch (err) {
      loading = null;
      post({ type: 'error', message: (err as Error).message });
    }
    return;
  }
  if (msg.type === 'embed') {
    try {
      if (!embedder) throw new Error('모델이 아직 로딩되지 않았습니다.');
      const vecs = await embedder.embed(msg.texts, msg.kind);
      post({ type: 'result', id: msg.id, vectors: vecs }, vecs.map((v) => v.buffer));
    } catch (err) {
      post({ type: 'result', id: msg.id, error: (err as Error).message });
    }
  }
};
