import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ImportFile } from '../src';

export const FIXTURES = fileURLToPath(new URL('../../../fixtures/synthetic/', import.meta.url));

export const fixturePaths = [
  'kakaotalk_pc_minji.txt',
  'kakaotalk_mobile_team.txt',
  'instagram/inbox/jiho_1029384756/message_1.json',
  'instagram/inbox/seoyeon_5647382910/message_1.html',
  'telegram/result.json',
];

export function readFixture(rel: string): string {
  return readFileSync(FIXTURES + rel, 'utf8');
}

export function fixtureFile(rel: string): ImportFile {
  return { name: rel, data: new Uint8Array(readFileSync(FIXTURES + rel)) };
}

export const allFixtureFiles = () => fixturePaths.map(fixtureFile);
