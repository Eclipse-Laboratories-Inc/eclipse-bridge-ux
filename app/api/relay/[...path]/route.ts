import { NextRequest, NextResponse } from 'next/server';

// Proxies the Relay API so RELAY_API_KEY stays server-side. relay-kit sends
// every call through `baseApiUrl`, which RelayKitProvider points here.
const RELAY_API = 'https://api.relay.link';

// Exactly the calls the swap widget (relay-kit-ui/hooks, relay-sdk) and our
// Activity tab make. Anything else is refused, so the key cannot be used for
// integrator-only endpoints (fast-fill, app-fees, claims, orders, exports).
// When upgrading the Relay packages, check the proxy logs for
// "Relay proxy rejected" and add any new endpoint here.
const ALLOWED_ROUTES: Record<string, ReadonlySet<string>> = {
    GET: new Set([
        'chains',
        'currencies/trending',
        'currencies/token/price/v2',
        'requests/v3',
        'intents/status/v3',
    ]),
    POST: new Set([
        'quote/v3',
        'currencies/v2',
        'requests/metadata',
        'transactions/index',
        'transactions/single',
        // Signature steps post to the endpoint the quote names.
        'execute/permits',
        'execute/permits/v2',
    ]),
};

const FORWARDED_HEADERS = ['content-type', 'accept'];
const MAX_QUERY_LENGTH = 4 * 1024;
const MAX_BODY_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;

// Every visitor shares our key's rate limits (/requests/* is the tightest), so
// cache the GETs that are safe to serve slightly stale. Next only caches 200s.
const CACHE_TTL_SECONDS: Record<string, number> = {
    chains: 3600,
    'requests/v3': 60,
    // The same for every visitor; each open Gas Station asks every 20 s.
    'currencies/token/price/v2': 30,
};

type Rejection = { status: number; message: string; reason: string };

const reject = (status: number, message: string, reason: string): Rejection => ({
    status,
    message,
    reason,
});

// Match the path segments exactly as received. Anything that a URL parser or
// Relay might read differently (`..`, `.`, empty segments, encoded or back
// slashes) is refused rather than normalized.
function routeFor(method: string, segments: string[]): string | Rejection {
    for (const segment of segments) {
        if (
            segment === '' ||
            segment === '.' ||
            segment === '..' ||
            /[\\%]/.test(segment) ||
            !/^[A-Za-z0-9._-]+$/.test(segment)
        ) {
            return reject(403, 'Forbidden', 'bad path segment');
        }
    }
    const route = segments.join('/');
    if (!ALLOWED_ROUTES[method]?.has(route)) {
        return reject(403, 'Forbidden', 'route not allowed');
    }
    return route;
}

function sameHost(value: string | null, host: string | null) {
    if (!value || !host) return false;
    try {
        return new URL(value).host === host;
    } catch {
        return false;
    }
}

// Only stops other sites from using our key through a visitor's browser; any
// non-browser client can send these headers. Browsers omit Origin on
// same-origin GETs, and send Sec-Fetch-Site only to secure origins (HTTPS or
// localhost), so a dev server opened over plain HTTP on a LAN address falls
// through to the Referer.
function isSameOrigin(request: NextRequest) {
    const host = request.headers.get('host');
    const origin = request.headers.get('origin');
    if (origin) return sameHost(origin, host);

    const fetchSite = request.headers.get('sec-fetch-site');
    if (fetchSite) return fetchSite === 'same-origin';

    return sameHost(request.headers.get('referer'), host);
}

async function readBody(request: NextRequest): Promise<string | Rejection> {
    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().startsWith('application/json')) {
        return reject(415, 'Unsupported content type', 'non-JSON body');
    }
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > MAX_BODY_BYTES) {
        return reject(413, 'Request too large', 'body too large');
    }
    const body = await request.text();
    if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
        return reject(413, 'Request too large', 'body too large');
    }
    return body;
}

function logRejection(request: NextRequest, path: string, { status, reason }: Rejection) {
    console.warn('Relay proxy rejected', {
        status,
        reason,
        method: request.method,
        path,
        origin: request.headers.get('origin'),
        fetchSite: request.headers.get('sec-fetch-site'),
    });
}

async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const segments = (await params).path;
    const path = segments.join('/');
    const fail = (rejection: Rejection) => {
        logRejection(request, path, rejection);
        return NextResponse.json({ message: rejection.message }, { status: rejection.status });
    };

    const route = routeFor(request.method, segments);
    if (typeof route !== 'string') return fail(route);
    if (!isSameOrigin(request)) return fail(reject(403, 'Forbidden', 'cross-origin'));

    const search = request.nextUrl.search;
    if (search.length > MAX_QUERY_LENGTH) {
        return fail(reject(414, 'Query too long', 'query too long'));
    }

    let body: string | undefined;
    if (request.method === 'POST') {
        const result = await readBody(request);
        if (typeof result !== 'string') return fail(result);
        body = result;
    }

    const apiKey = process.env.RELAY_API_KEY || '';
    if (!apiKey) {
        return NextResponse.json({ message: 'Relay API key is not configured' }, { status: 500 });
    }

    const headers = new Headers({ 'x-api-key': apiKey });
    for (const name of FORWARDED_HEADERS) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
    }

    const ttl = request.method === 'GET' ? CACHE_TTL_SECONDS[route] : undefined;

    try {
        const response = await fetch(`${RELAY_API}/${route}${search}`, {
            method: request.method,
            headers,
            body,
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
            ...(ttl ? { next: { revalidate: ttl } } : { cache: 'no-store' }),
        });

        return new NextResponse(await response.text(), {
            status: response.status,
            headers: {
                'content-type': response.headers.get('content-type') ?? 'application/json',
                'cache-control': 'no-store',
            },
        });
    } catch (error) {
        const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
        console.error('Relay proxy request failed:', { method: request.method, route, error });
        return NextResponse.json(
            { message: timedOut ? 'Relay API timed out' : 'Relay API unavailable' },
            { status: timedOut ? 504 : 502 }
        );
    }
}

export { proxy as GET, proxy as POST };
