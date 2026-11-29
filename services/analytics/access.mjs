// Cloudflare Access: no se confía en cabeceras de correo ni en cookies sin verificar.
const MAX_JWT = 12_288;
const MAX_CERT_BYTES = 65_536;
const decoder = new TextDecoder("utf-8", { fatal: true });
function base64url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error("invalid token");
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}
function objectSegment(segment) {
  const parsed = JSON.parse(decoder.decode(base64url(segment)));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid token");
  return parsed;
}
function rejectDuplicateKeys(text) {
  const stack=[];
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      const start=i;
      while(++i<text.length){if(text[i]==='\\')i++;else if(text[i]==='"')break;}
      let next=i+1;
      while(/[\t\r\n ]/.test(text[next]??''))next++;
      if(text[next]===':'){
        const keys=stack.at(-1),key=JSON.parse(text.slice(start,i+1));
        if(!(keys instanceof Set)||keys.has(key))throw new Error("duplicate JSON field");
        keys.add(key);
      }
    }else if(ch==='{'||ch==='['){
      stack.push(ch==='{'?new Set():null);
      if(stack.length>8)throw new Error("JSON nesting");
    }else if(ch==='}'||ch===']')stack.pop();
  }
}
export async function boundedJson(response, maxBytes, strict = false) {
  if (!response.body) throw new Error("missing body");
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("body too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text=decoder.decode(bytes),value=JSON.parse(text);
  if(strict)rejectDuplicateKeys(text);
  return value;
}
export function accessConfig(env) {
  const issuer = env.ACCESS_ISSUER;
  const audience = env.ACCESS_AUDIENCE;
  if (typeof issuer !== "string" || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,62})\.cloudflareaccess\.com$/.test(issuer)
    || typeof audience !== "string" || !/^[a-f0-9]{64}$/.test(audience)
    || typeof env.ACCESS_EMAIL_ALLOWLIST !== "string") return null;
  const emails = env.ACCESS_EMAIL_ALLOWLIST.split(",").map(x => x.trim().toLowerCase());
  if (emails.length !== 1 || emails.some(x => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x) || x.length > 254)) return null;
  return { issuer, audience, emails: new Set(emails) };
}
export async function verifyAccess(request, config, { fetcher = fetch, now = Date.now() } = {}) {
  if (!config) return false;
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!jwt || jwt.length > MAX_JWT) return false;
  try {
    const segments = jwt.split(".");
    if (segments.length !== 3) return false;
    const [headerPart, payloadPart, signaturePart] = segments;
    const header = objectSegment(headerPart), claims = objectSegment(payloadPart);
    const epoch = Math.floor(now / 1000);
    if (header.alg !== "RS256" || typeof header.kid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid)
      || Object.hasOwn(header, "crit")
      || claims.iss !== config.issuer
      || !(claims.aud === config.audience || (Array.isArray(claims.aud) && claims.aud.every(x => typeof x === "string") && claims.aud.includes(config.audience)))
      || !Number.isSafeInteger(claims.exp) || claims.exp <= epoch
      || (Object.hasOwn(claims, "nbf") && (!Number.isSafeInteger(claims.nbf) || claims.nbf > epoch))
      || (Object.hasOwn(claims, "iat") && (!Number.isSafeInteger(claims.iat) || claims.iat > epoch + 60))
      || typeof claims.email !== "string" || claims.email.length > 254
      || !config.emails.has(claims.email.toLowerCase())) return false;
    const response = await fetcher(config.issuer + "/cdn-cgi/access/certs", {
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(5_000)
    });
    if (!response.ok) return false;
    const certs = await boundedJson(response, MAX_CERT_BYTES);
    if (!Array.isArray(certs?.keys) || certs.keys.length > 20) return false;
    const matches = certs.keys.filter(key => key?.kid === header.kid);
    if (matches.length !== 1) return false;
    const jwk = matches[0];
    if (jwk.kty !== "RSA" || (jwk.alg && jwk.alg !== "RS256") || (jwk.use && jwk.use !== "sig")
      || typeof jwk.n !== "string" || typeof jwk.e !== "string") return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64url(signaturePart),
      new TextEncoder().encode(headerPart + "." + payloadPart));
  } catch {
    return false;
  }
}
