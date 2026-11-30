import { describe, expect, it } from 'vitest';
import { appealAlert, claimAlert, plan, type FsDoc } from './notify-telegram.ts';

const doc = (path: string, fields: FsDoc['fields']): FsDoc => ({ name: `projects/p/databases/(default)/documents/${path}`, fields });

describe('notify-telegram', () => {
  const claim = doc('claims/u1', {
    player: { stringValue: 'Луна' }, googleName: { stringValue: 'Anna <A&B>' }, createdAt: { timestampValue: '2026-11-30T10:00:00Z' },
  });
  const appeal = doc('appeals/g1_u1', {
    player: { stringValue: 'Seezov' }, season: { integerValue: '32' }, date: { stringValue: '2026-11-29' },
    table: { integerValue: '1' }, gameNumber: { integerValue: '3' }, host: { stringValue: 'Серпень' },
    requested: { doubleValue: 0.3 }, text: { stringValue: 'x'.repeat(400) }, createdAt: { timestampValue: '2026-11-30T11:00:00Z' },
  });

  it('formats a claim and escapes HTML', () => {
    const a = claimAlert(claim);
    expect(a.key).toBe('claims/u1@2026-11-30T10:00:00Z');
    expect(a.text).toContain('Anna &lt;A&amp;B&gt; → «Луна»');
  });

  it('formats an appeal with a capped text', () => {
    const a = appealAlert(appeal);
    expect(a.text).toContain('Seezov · S32 · 2026-11-29, стіл 1, гра 3 (ведучий Серпень)');
    expect(a.text).toContain('Просить: +0.3');
    expect(a.text).toContain(`${'x'.repeat(300)}…`);
  });

  it('sends only new keys and keeps only still-pending ones', () => {
    const a = claimAlert(claim), b = appealAlert(appeal);
    const p = plan([a, b], new Set([a.key, 'claims/old@t']));
    expect(p.toSend).toEqual([b]);
    expect(p.keep).toEqual([a.key, b.key]);
  });

  it('a re-submitted claim (new createdAt) is a new alert', () => {
    const again = claimAlert(doc('claims/u1', { ...claim.fields, createdAt: { timestampValue: '2026-12-01T10:00:00Z' } }));
    expect(plan([again], new Set([claimAlert(claim).key])).toSend).toHaveLength(1);
  });
});
