// Telegram alerts for admins: new player claims (/account/) and new appeals, sent by notify.yml every ~10 min.
// `cd site && node scripts/notify-telegram.ts`
//   FIREBASE_SA     service-account JSON with read access to Firestore (roles/datastore.viewer is enough)
//   TG_TOKEN        bot token from @BotFather
//   TG_CHAT         chat id of the admins' group (negative number) or a person
//   NOTIFY_STATE    file with already-sent keys (default .notify-state.json; notify.yml keeps it in the Actions cache)
// Only pending documents are sent, each once. A first run with no state sends every one pending now.
import crypto from 'node:crypto';
import fs from 'node:fs';

const PROJECT = 'familymafiaapp';
const SITE = 'https://familymafia.club';
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

type Fields = Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string }>;
export interface FsDoc { name: string; fields: Fields }
export interface Alert { key: string; text: string }

const str = (f: Fields, k: string) => f[k]?.stringValue ?? '';
const num = (f: Fields, k: string) => Number(f[k]?.integerValue ?? f[k]?.doubleValue ?? NaN);
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
// A claim doc is per user and gets overwritten on a new claim: its createdAt tells the claims apart.
const keyOf = (d: FsDoc) => `${d.name.split('/documents/')[1]}@${d.fields.createdAt?.timestampValue ?? ''}`;

export function claimAlert(d: FsDoc): Alert {
  const f = d.fields;
  return {
    key: keyOf(d),
    text: `🙋 <b>Нова заявка на гравця</b>\n${esc(str(f, 'googleName') || 'Без імені')} → «${esc(str(f, 'player'))}»\n`
      + `<a href="${SITE}/account/admin/">Розглянути</a>`,
  };
}

export function appealAlert(d: FsDoc): Alert {
  const f = d.fields;
  const req = num(f, 'requested');
  const text = str(f, 'text');
  return {
    key: keyOf(d),
    text: `⚖️ <b>Нова апеляція</b>\n${esc(str(f, 'player'))} · S${num(f, 'season')} · ${esc(str(f, 'date'))}, стіл ${num(f, 'table')}, гра ${num(f, 'gameNumber')}`
      + ` (ведучий ${esc(str(f, 'host'))})\nПросить: ${req > 0 ? '+' : ''}${req}\n`
      + `«${esc(text.length > 300 ? `${text.slice(0, 300)}…` : text)}»\n<a href="${SITE}/account/admin/">Розглянути</a>`,
  };
}

/** Alerts not sent yet, and the state to keep: keys of what is still pending (decided ones drop out). */
export function plan(alerts: Alert[], sent: Set<string>) {
  return { toSend: alerts.filter((a) => !sent.has(a.key)), keep: alerts.map((a) => a.key) };
}

async function accessToken(sa: { client_email: string; private_key: string; token_uri: string }) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: sa.token_uri, iat: now, exp: now + 600,
  })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const r = await fetch(sa.token_uri, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  if (!r.ok) throw new Error(`token: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token as string;
}

async function pending(token: string, collection: string): Promise<FsDoc[]> {
  const r = await fetch(`${DOCS}:runQuery`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: collection }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'pending' } } },
    } }),
  });
  if (!r.ok) throw new Error(`${collection}: ${r.status} ${await r.text()}`);
  return ((await r.json()) as { document?: FsDoc }[]).flatMap((x) => (x.document ? [x.document] : []));
}

async function send(tgToken: string, chat: string, text: string) {
  const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error(`telegram: ${r.status} ${await r.text()}`);
}

async function main() {
  const { FIREBASE_SA, TG_TOKEN, TG_CHAT } = process.env;
  if (!FIREBASE_SA || !TG_TOKEN || !TG_CHAT) throw new Error('FIREBASE_SA, TG_TOKEN and TG_CHAT must be set');
  const stateFile = process.env.NOTIFY_STATE ?? '.notify-state.json';
  const sent = new Set<string>(fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : []);
  const token = await accessToken(JSON.parse(FIREBASE_SA));
  const [claims, appeals] = await Promise.all([pending(token, 'claims'), pending(token, 'appeals')]);
  const { toSend, keep } = plan([...claims.map(claimAlert), ...appeals.map(appealAlert)], sent);
  const done = new Set(keep.filter((k) => sent.has(k)));
  try {
    for (const a of toSend) { await send(TG_TOKEN, TG_CHAT, a.text); done.add(a.key); }
  } finally {
    fs.writeFileSync(stateFile, JSON.stringify([...done])); // what failed to send is retried next run
  }
  console.log(`notify-telegram: ${claims.length} pending claims, ${appeals.length} pending appeals, sent ${toSend.length}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
