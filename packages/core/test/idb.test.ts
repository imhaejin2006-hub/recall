import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { HashEmbedder, IdbRecordStore, RecallService } from '../src';
import { allFixtureFiles } from './helpers';

describe('IndexedDB 저장소', () => {
  it('가져온 데이터와 임베딩이 다시 열어도 유지되고, 전체 삭제된다', async () => {
    const store = await IdbRecordStore.open('recall-test');
    const svc = new RecallService(store);
    await svc.importFiles(allFixtureFiles(), { embedder: new HashEmbedder() });
    const before = await svc.stats();
    store.close();

    const reopened = new RecallService(await IdbRecordStore.open('recall-test'));
    const after = await reopened.stats();
    expect(after).toEqual(before);
    const res = await reopened.search('렌터카', { embedder: new HashEmbedder() });
    expect(res.mode).toBe('hybrid');
    expect(res.results[0]!.conversation.title).toBe('서연');

    await reopened.deleteAll();
    expect((await reopened.stats()).messages).toBe(0);
  });
});
