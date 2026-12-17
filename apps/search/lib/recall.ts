'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_MODEL, IdbRecordStore, RecallService, type Embedder } from '@recall/core';

/**
 * 브라우저 전역 싱글턴: IndexedDB 기반 RecallService + Web Worker 임베더.
 * 데이터가 바뀌면 version 이 올라가 화면이 다시 읽는다.
 */

let servicePromise: Promise<RecallService> | null = null;

export function getService(): Promise<RecallService> {
  servicePromise ??= IdbRecordStore.open('recall').then((store) => new RecallService(store));
  return servicePromise;
}

// ---------- 작은 외부 스토어 ----------

type Listener = () => void;
function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

const dataVersion = createStore(0);
export const bumpData = () => dataVersion.set(dataVersion.get() + 1);
export const useDataVersion = () => useSyncExternalStore(dataVersion.subscribe, dataVersion.get, () => 0);

// ---------- 임베딩 모델 (Web Worker) ----------

export type ModelStatus =
  | { state: 'off' }
  | { state: 'idle' }
  | { state: 'loading'; progress: number }
  | { state: 'ready'; model: string }
  | { state: 'error'; message: string };

const SETTING_KEY = 'recall.semanticSearch';
const IDLE: ModelStatus = { state: 'idle' };
const modelStatus = createStore<ModelStatus>(IDLE);
export const useModelStatus = () => useSyncExternalStore(modelStatus.subscribe, modelStatus.get, () => IDLE);

/** 휴대폰·태블릿(터치 위주) 또는 데이터 절약 모드 — 120MB 모델을 묻지 않고 받지 않는다 */
export function isConstrainedDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return true;
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

/** 사용자가 의미 검색을 직접 켜거나 끈 적이 있는지 */
export function semanticChoiceMade(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== null;
  } catch {
    return false;
  }
}

export function semanticEnabled(): boolean {
  try {
    const v = localStorage.getItem(SETTING_KEY);
    // 기본값: 컴퓨터는 켜짐, 휴대폰은 사용자가 켤 때까지 꺼짐(모바일 데이터 120MB 보호)
    if (v === null) return !isConstrainedDevice();
    return v !== 'off';
  } catch {
    return !isConstrainedDevice();
  }
}

export function setSemanticEnabled(on: boolean) {
  try {
    localStorage.setItem(SETTING_KEY, on ? 'on' : 'off');
  } catch {
    /* 저장 불가 환경 — 이번 세션에만 적용 */
  }
  if (!on) modelStatus.set({ state: 'off' });
  else if (modelStatus.get().state === 'off') modelStatus.set({ state: 'idle' });
}

class WorkerEmbedder implements Embedder {
  readonly modelId = DEFAULT_MODEL;
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: Float32Array[]) => void; reject: (e: Error) => void }>();
  readonly ready: Promise<void>;

  constructor() {
    this.worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
    const files = new Map<string, number>();
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m.type === 'progress') {
          files.set(m.file ?? '?', m.progress ?? 0);
          const avg = [...files.values()].reduce((a, b) => a + b, 0) / files.size;
          modelStatus.set({ state: 'loading', progress: Math.round(avg) });
        } else if (m.type === 'ready') {
          modelStatus.set({ state: 'ready', model: m.model });
          resolve();
        } else if (m.type === 'error') {
          modelStatus.set({ state: 'error', message: m.message });
          reject(new Error(m.message));
        } else if (m.type === 'result') {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          if (!p) return;
          if (m.error) p.reject(new Error(m.error));
          else p.resolve(m.vectors as Float32Array[]);
        }
      };
    });
    modelStatus.set({ state: 'loading', progress: 0 });
    this.worker.postMessage({ type: 'load', model: this.modelId });
  }

  embed(texts: string[], kind: 'query' | 'passage'): Promise<Float32Array[]> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'embed', id, texts, kind });
    });
  }
}

let embedderPromise: Promise<Embedder | null> | null = null;

/** 의미 검색이 켜져 있으면 모델을 로딩해 돌려주고, 꺼져 있거나 실패하면 null(키워드 모드). */
export function getEmbedder(): Promise<Embedder | null> {
  if (!semanticEnabled()) {
    modelStatus.set({ state: 'off' });
    return Promise.resolve(null);
  }
  embedderPromise ??= (async () => {
    try {
      const e = new WorkerEmbedder();
      await e.ready;
      return e as Embedder;
    } catch {
      embedderPromise = null;
      return null;
    }
  })();
  return embedderPromise;
}

// ---------- 의미 색인 (백그라운드, 어느 페이지에서든 이어서) ----------

export type IndexProgress = { done: number; total: number } | null;
const indexProgress = createStore<IndexProgress>(null);
export const useIndexProgress = () => useSyncExternalStore(indexProgress.subscribe, indexProgress.get, () => null);

let indexing: Promise<number> | null = null;

/**
 * 저장된 세그먼트 중 아직 임베딩이 없는 것을 백그라운드에서 색인한다.
 * 동시에 한 번만 돈다(이미 돌고 있으면 그 작업을 기다린다). 페이지를 옮기거나
 * 브라우저가 탭을 다시 불러와도 IndexKeeper가 다시 호출해 남은 것부터 이어 간다.
 * Safari는 탭 메모리 한도가 낮아 한 번에 8개씩만 처리한다.
 */
export function indexInBackground(onProgress?: (done: number, total: number) => void): Promise<number> {
  if (indexing) {
    if (onProgress) {
      const unsub = indexProgress.subscribe(() => {
        const p = indexProgress.get();
        if (p) onProgress(p.done, p.total);
      });
      void indexing.finally(unsub);
    }
    return indexing;
  }
  indexing = (async () => {
    try {
      const embedder = await getEmbedder();
      if (!embedder) return 0;
      const svc = await getService();
      const n = await svc.indexPending(
        embedder,
        (done, total) => {
          indexProgress.set({ done, total });
          onProgress?.(done, total);
        },
        8,
      );
      if (n) bumpData();
      return n;
    } finally {
      indexProgress.set(null);
      indexing = null;
    }
  })();
  return indexing;
}
