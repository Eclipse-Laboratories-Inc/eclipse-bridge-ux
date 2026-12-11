import { NextResponse } from 'next/server';
import { createPublicClient, http } from 'viem';
import { mainnet } from 'viem/chains';
import { MAINNET_RPC_URL } from '@/lib/mainnetPublicClient';

// Ethereum mainnet block number, gas price and ETH/USD price for the footer and
// fee estimates. The same data serves both networks of the app, so the route
// takes no parameters.
//
// Block number and gas price come from our own RPC; only the ETH price comes
// from Etherscan, whose key is shared with other routes and has been slow and
// rate-limited. Each value is cached and refreshed on its own, and a failed
// refresh keeps the last good value.

// Per call. Vercel kills the function at 15 s; with one retry each source
// stays under that.
const TIMEOUT_MS = 5000;

const BLOCK_TTL_MS = 12_000; // about one block
const PRICE_TTL_MS = 60_000;

// The in-memory cache below is per serverless instance; the CDN cache is what
// keeps load down. Stale responses are served while one request refreshes.
// max-age=0 keeps browsers polling the CDN.
const CDN_CACHE_CONTROL = 'public, max-age=0, s-maxage=15, stale-while-revalidate=120';

const ETHERSCAN_API_URL = 'https://api.etherscan.io/v2/api';

const client = createPublicClient({
    chain: mainnet,
    transport: http(MAINNET_RPC_URL, { timeout: TIMEOUT_MS, retryCount: 1 }),
    cacheTime: 0,
});

interface Entry {
    value: number | null;
    fetchedAt: number;
    inFlight: Promise<void> | null;
}

const newEntry = (): Entry => ({ value: null, fetchedAt: 0, inFlight: null });

const blockNumber = newEntry();
const gasPrice = newEntry();
const ethPrice = newEntry();

// Refreshes an entry if it is older than ttl. Concurrent requests share one
// fetch. A failure keeps the previous value.
async function refresh(entry: Entry, ttl: number, label: string, load: () => Promise<number>) {
    if (entry.value !== null && Date.now() - entry.fetchedAt < ttl) return;

    if (!entry.inFlight) {
        entry.inFlight = load()
            .then((value) => {
                if (!Number.isFinite(value) || value <= 0) throw new Error(`invalid value ${value}`);
                entry.value = value;
                entry.fetchedAt = Date.now();
            })
            .catch((error) => {
                const message = (error as Error)?.message ?? String(error);
                if (entry.value !== null) {
                    console.warn(`${label} refresh failed, serving last known value:`, message);
                } else {
                    console.error(`${label} fetch failed:`, message);
                }
            })
            .finally(() => {
                entry.inFlight = null;
            });
    }
    await entry.inFlight;
}

async function loadBlockNumber(): Promise<number> {
    return Number(await client.getBlockNumber());
}

async function loadGasPrice(): Promise<number> {
    const gwei = Number(await client.getGasPrice()) / 1e9;
    const decimals = gwei < 1 ? 10 ** 4 : 10 ** 2; // below 1 gwei, keep 4 decimals
    return Math.round(gwei * decimals) / decimals;
}

// Retries once on a network-level failure. Etherscan occasionally closes a
// pooled keep-alive connection just as undici reuses it ("fetch failed" /
// UND_ERR_SOCKET "other side closed"); a fresh attempt succeeds. A timeout
// (DOMException) is not retried.
async function fetchJson(url: string): Promise<any> {
    return (await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })).json();
}

async function fetchJsonWithRetry(url: string): Promise<any> {
    try {
        return await fetchJson(url);
    } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        return await fetchJson(url);
    }
}

// Etherscan reports failures (rate limit, bad key, outage) in the body with a
// 200, and sometimes with a null result. Fail with its message.
async function loadEthPrice(): Promise<number> {
    const apiKey = process.env.ETHERSCAN_API_KEY;
    if (!apiKey) throw new Error('ETHERSCAN_API_KEY is not configured');

    const data = await fetchJsonWithRetry(`${ETHERSCAN_API_URL}?chainid=1&module=stats&action=ethprice&apikey=${apiKey}`);
    if (data?.result == null || data.status === '0') {
        const detail = data?.result ?? data?.message ?? data;
        throw new Error(`Etherscan ethprice: ${JSON.stringify(detail).slice(0, 200)}`);
    }
    return Math.round(parseFloat(data.result.ethusd) * 100) / 100;
}

export async function GET() {
    await Promise.all([
        refresh(blockNumber, BLOCK_TTL_MS, 'Block number', loadBlockNumber),
        refresh(gasPrice, BLOCK_TTL_MS, 'Gas price', loadGasPrice),
        refresh(ethPrice, PRICE_TTL_MS, 'ETH price', loadEthPrice),
    ]);

    const body = {
        blockNumber: blockNumber.value,
        gasPrice: gasPrice.value,
        ethPrice: ethPrice.value,
    };

    // Only complete responses are CDN-cacheable: the client discards partial
    // ones, and a cold instance's gap must not be served to everyone.
    if (body.blockNumber && body.gasPrice && body.ethPrice) {
        return NextResponse.json(body, { headers: { 'Cache-Control': CDN_CACHE_CONTROL } });
    }
    return NextResponse.json(body, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
