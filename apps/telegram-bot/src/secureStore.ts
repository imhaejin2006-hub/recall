import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MemoryRecordStore, type RecordStore, type StoreName } from '@recall/core';

/**
 * 암호화된 로컬 파일 저장소 (Telegram Bot Developer Terms 4.4: 저장 데이터 암호화).
 * - 메모리에서 동작하고 flush() 때 AES-256-GCM 으로 암호화해 파일 하나에 쓴다.
 * - 키는 RECALL_DATA_KEY 패스프레이즈에서 scrypt 로 유도(파일마다 무작위 salt).
 * - 원자적 쓰기(임시 파일 → rename), 권한 0600.
 */

interface Envelope {
  v: 1;
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

const F32 = '__f32';

function encodeValue(_k: string, v: unknown) {
  if (v instanceof Float32Array) return { [F32]: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') };
  return v;
}
function decodeValue(_k: string, v: unknown) {
  if (v && typeof v === 'object' && F32 in (v as object)) {
    const b = Buffer.from((v as Record<string, string>)[F32]!, 'base64');
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return v;
}

export class EncryptedFileStore implements RecordStore {
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;

  private constructor(
    private readonly mem: MemoryRecordStore,
    private readonly path: string,
    private readonly passphrase: string,
  ) {}

  static open(path: string, passphrase: string): EncryptedFileStore {
    if (!passphrase || passphrase.length < 12) throw new Error('RECALL_DATA_KEY 는 12자 이상이어야 해요.');
    const mem = new MemoryRecordStore();
    if (existsSync(path)) {
      const env = JSON.parse(readFileSync(path, 'utf8')) as Envelope;
      const key = scryptSync(passphrase, Buffer.from(env.salt, 'base64'), 32);
      const d = createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
      d.setAuthTag(Buffer.from(env.tag, 'base64'));
      let plain: string;
      try {
        plain = Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8');
      } catch {
        throw new Error('저장소를 복호화하지 못했어요. RECALL_DATA_KEY 가 다르거나 파일이 손상됐어요.');
      }
      mem.importTables(JSON.parse(plain, decodeValue));
    }
    return new EncryptedFileStore(mem, path, passphrase);
  }

  private touch() {
    this.dirty = true;
    this.timer ??= setTimeout(() => void this.flush(), 2000);
  }

  async flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.dirty) return;
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = scryptSync(this.passphrase, salt, 32);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(JSON.stringify(this.mem.exportTables(), encodeValue), 'utf8'), c.final()]);
    const env: Envelope = {
      v: 1,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: c.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    };
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(env), { mode: 0o600 });
    renameSync(tmp, this.path);
    this.dirty = false;
  }

  get<T>(store: StoreName, id: string) {
    return this.mem.get<T>(store, id);
  }
  getAll<T>(store: StoreName) {
    return this.mem.getAll<T>(store);
  }
  getByConversation<T>(store: 'messages' | 'segments' | 'bookmarks', conversationId: string) {
    return this.mem.getByConversation<T>(store, conversationId);
  }
  async putMany<T extends { id: string }>(store: StoreName, records: T[]) {
    await this.mem.putMany(store, records);
    if (records.length) this.touch();
  }
  async deleteMany(store: StoreName, ids: string[]) {
    await this.mem.deleteMany(store, ids);
    if (ids.length) this.touch();
  }
  async clearAll() {
    await this.mem.clearAll();
    this.touch();
  }
}
