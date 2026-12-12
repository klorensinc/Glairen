const MAX_BODY = 5 * 1024 * 1024;
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || 'https://klorensinc.github.io')
    .split(',').map(x => x.trim()).filter(Boolean);
}
function cors(origin, allowed) {
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
function bearer(request) {
  const value = request.headers.get('Authorization') || '';
  const m = value.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const origins = allowedOrigins(env);
    const originOK = !origin || origins.includes(origin);
    const ch = cors(origin, origins);

    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ ok: true, service: 'Glairen AI Gateway', version: '9.1.0' }, 200, ch);
    }
    if (request.method === 'OPTIONS') {
      return originOK ? new Response(null, { status: 204, headers: ch }) :
        json({ error: 'Origin not allowed' }, 403, ch);
    }
    if (!originOK) return json({ error: 'Origin not allowed' }, 403, ch);

    const isApinex = url.pathname.startsWith('/apinex/v1/');
    const route = isApinex ? url.pathname.slice('/apinex/v1'.length) : url.pathname.slice('/v1'.length);
    const routeOK = route === '/models' && request.method === 'GET' ||
                    route === '/chat/completions' && request.method === 'POST';
    if ((!isApinex && !url.pathname.startsWith('/v1/')) ||
        (isApinex && !url.pathname.startsWith('/apinex/v1/')) || !routeOK) {
      return json({ error: 'Unsupported endpoint or method' }, 404, ch);
    }

    // This is a user-configured client token, distinct from provider credentials.
    if (!env.GLAIREN_GATEWAY_TOKEN) {
      return json({ error: 'Gateway is not configured: GLAIREN_GATEWAY_TOKEN is missing' }, 503, ch);
    }
    if (bearer(request) !== env.GLAIREN_GATEWAY_TOKEN) {
      return json({ error: 'Unauthorized: check the Gateway API key in Glairen settings' }, 401, ch);
    }

    if (request.method === 'POST') {
      const declared = Number(request.headers.get('Content-Length') || 0);
      if (declared > MAX_BODY) return json({ error: 'Request body is too large' }, 413, ch);
    }

    let endpoint, upstreamSecret;
    if (isApinex) {
      if (!env.APINEX_API_KEY) return json({ error: 'APINEX_API_KEY is missing in Worker Secrets' }, 503, ch);
      const base = String(env.APINEX_BASE_URL || 'https://api.apinex.bond/v1').replace(/\/+$/, '');
      endpoint = base + route + url.search;
      upstreamSecret = env.APINEX_API_KEY;
    } else {
      if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) {
        return json({ error: 'CF_ACCOUNT_ID or CF_API_TOKEN is missing in Worker Secrets' }, 503, ch);
      }
      endpoint = 'https://api.cloudflare.com/client/v4/accounts/' +
        encodeURIComponent(env.CF_ACCOUNT_ID) + '/ai/v1' + route + url.search;
      upstreamSecret = env.CF_API_TOKEN;
    }

    let body;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      body = await request.arrayBuffer();
      if (body.byteLength > MAX_BODY) return json({ error: 'Request body is too large' }, 413, ch);
    }

    const headers = new Headers();
    headers.set('Authorization', 'Bearer ' + upstreamSecret);
    headers.set('Accept', request.headers.get('Accept') || 'application/json');
    if (body) headers.set('Content-Type', request.headers.get('Content-Type') || 'application/json');

    try {
      const upstream = await fetch(endpoint, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(60000)
      });
      const responseHeaders = { ...ch, 'Cache-Control': 'no-store' };
      const contentType = upstream.headers.get('Content-Type');
      if (contentType) responseHeaders['Content-Type'] = contentType;
      // Do not return upstream cookies or request identifiers that may expose internals.
      return new Response(upstream.body, {
        status: upstream.status,
        headers: responseHeaders
      });
    } catch (_) {
      return json({ error: 'Upstream provider is temporarily unavailable. Check Worker logs and provider configuration.' }, 502, ch);
    }
  }
};
