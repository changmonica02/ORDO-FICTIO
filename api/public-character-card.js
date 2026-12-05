import {createPublicKey, verify} from 'node:crypto';

const issuer = 'https://ekwljqtenrmrijlmscnv.supabase.co/auth/v1';
const writer = 'https://nfhhrrszncltxiuwyxty.supabase.co/rest/v1/rpc/write_public_character_card';
const slugPattern = /^[a-z0-9-]{12,80}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let cachedKeys;

function decode(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

async function signingKey(kid) {
  const now = Date.now();
  if (!cachedKeys || cachedKeys.expires < now) {
    const response = await fetch(issuer + '/.well-known/jwks.json', {signal: AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error('Central signing keys unavailable');
    const {keys} = await response.json();
    cachedKeys = {keys, expires: now + 60_000};
  }
  const jwk = cachedKeys.keys.find(key => key.kid === kid &&
    key.kty === 'EC' && key.crv === 'P-256' && key.alg === 'ES256');
  return jwk ? createPublicKey({key: jwk, format: 'jwk'}) : null;
}

export async function verifiedOwner(token, publicKey) {
  const parts = token.split('.');
  if (token.length > 8192 || parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) return null;
  let header, claims;
  try {
    header = decode(parts[0]);
    claims = decode(parts[1]);
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (header?.alg !== 'ES256' || typeof header.kid !== 'string' ||
      claims?.iss !== issuer || claims.aud !== 'authenticated' ||
      claims.role !== 'authenticated' || !Number.isInteger(claims.exp) ||
      claims.exp <= now || (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now)) ||
      typeof claims.sub !== 'string' || !uuidPattern.test(claims.sub)) return null;
  const key = await signingKey(header.kid);
  if (!key || !verify('sha256', Buffer.from(parts.slice(0, 2).join('.')),
    {key, dsaEncoding: 'ieee-p1363'}, Buffer.from(parts[2], 'base64url'))) return null;
  const response = await fetch(issuer + '/user', {
    headers: {apikey: publicKey, Authorization: 'Bearer ' + token},
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Central Auth unavailable');
  return (await response.json()).id === claims.sub ? claims.sub : null;
}

function publicSnapshot(card) {
  if (typeof card?.title !== 'string' || typeof card.body !== 'string' ||
      !Array.isArray(card.fields) || card.fields.length > 200 ||
      !card.fields.every(field => typeof field?.label === 'string' && typeof field.value === 'string')) return null;
  return {title: card.title, body: card.body, fields: card.fields.map(({label, value}) => ({label, value}))};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({error: 'method'});
  }
  const centralKey = process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.FICTIO_SUPABASE_SERVICE_ROLE_KEY;
  if (!centralKey || !serviceKey) return res.status(503).json({error: 'unavailable'});
  const token = /^Bearer ([^\s]+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return res.status(401).json({error: 'session'});
  const {slug, operation, card} = req.body ?? {};
  if (typeof slug !== 'string' || !slugPattern.test(slug) ||
      !['publish', 'update', 'revoke'].includes(operation)) return res.status(400).json({error: 'input'});
  const snapshot = operation === 'revoke' ? {} : publicSnapshot(card);
  if (!snapshot || Buffer.byteLength(JSON.stringify(snapshot)) > 256_000) {
    return res.status(400).json({error: 'snapshot'});
  }
  try {
    const owner = await verifiedOwner(token, centralKey);
    if (!owner) return res.status(401).json({error: 'session'});
    const response = await fetch(writer, {
      method: 'POST',
      headers: {apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json'},
      body: JSON.stringify({card_slug: slug, central_owner: owner, card_snapshot: snapshot, operation}),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return res.status(503).json({error: 'unavailable'});
    if (await response.json() !== true) return res.status(409).json({error: 'card_state'});
    return res.status(200).json({ok: true});
  } catch {
    return res.status(503).json({error: 'unavailable'});
  }
}
