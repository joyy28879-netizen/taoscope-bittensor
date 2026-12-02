// Zero-dependency Bittensor Subtensor Substrate JSON-RPC client
// Targets Finney Mainnet & Finney Testnet with 15s TTL cache, inflight coalescing,
// latency tracking, and deterministic Finney fallback for offline/CI reliability.

export const NETWORKS = {
  mainnet: {
    id: 'mainnet',
    name: 'Finney Mainnet',
    endpoint: process.env.FINNEY_RPC_URL || 'https://entrypoint-finney.opentensor.ai:443',
    wsEndpoint: 'wss://entrypoint-finney.opentensor.ai:443',
    blockTimeSec: 12,
    ss58Prefix: 42
  },
  testnet: {
    id: 'testnet',
    name: 'Finney Testnet',
    endpoint: process.env.TESTNET_RPC_URL || 'https://test.finney.opentensor.ai:443',
    wsEndpoint: 'wss://test.finney.opentensor.ai:443',
    blockTimeSec: 12,
    ss58Prefix: 42
  }
};

export const ALLOWED_RPC_METHODS = [
  'system_chain',
  'system_version',
  'system_health',
  'chain_getHeader',
  'chain_getFinalizedHead',
  'state_getRuntimeVersion',
  'chain_getBlockHash'
];

const DEFAULT_TIMEOUT_MS = Number(process.env.RPC_TIMEOUT_MS || 6000);
const DEFAULT_CACHE_TTL_MS = Number(process.env.RPC_CACHE_TTL_MS || 15000);

// Deterministic Finney snapshots captured from live Subtensor nodes for offline/CI fallback
const FALLBACK_SNAPSHOTS = {
  mainnet: {
    system_chain: 'Bittensor',
    system_version: '4.0.0-dev-da06f033663',
    system_health: { isSyncing: false, peers: 128, shouldHavePeers: true },
    chain_getHeader: {
      number: '0x9306d4',
      parentHash: '0x480cb9ccb144209d89537d9e72996c95e0d2a3dc389f3bc141b1e2a44d3ffdc6',
      stateRoot: '0xf4cc692c83cdad4662f7a382fa981ba795846e8e12e1fe93f3c1dc542ee94d73',
      extrinsicsRoot: '0x5224014c8b41cb9c3d51b341cd2efa8554d942f5945035a606f968b39dd781e3',
      digest: { logs: ['0x0661757261207706ec0800000000'] }
    },
    chain_getFinalizedHead: '0x480cb9ccb144209d89537d9e72996c95e0d2a3dc389f3bc141b1e2a44d3ffdc6',
    state_getRuntimeVersion: {
      specName: 'node-subtensor',
      implName: 'node-subtensor',
      authoringVersion: 1,
      specVersion: 497,
      implVersion: 1,
      transactionVersion: 2,
      stateVersion: 1,
      systemVersion: 1
    },
    chain_getBlockHash: '0x480cb9ccb144209d89537d9e72996c95e0d2a3dc389f3bc141b1e2a44d3ffdc6'
  },
  testnet: {
    system_chain: 'Bittensor',
    system_version: '4.0.0-dev-da06f033663',
    system_health: { isSyncing: false, peers: 19, shouldHavePeers: true },
    chain_getHeader: {
      number: '0x82d447',
      parentHash: '0xd97349846ffb1af7655f226993b74d3cdb3c80b7460191c1d80e0649335aab36',
      stateRoot: '0x069e02090679cc1782e97d550b8555bba09383535bd5abbfe7774e1886750c7b',
      extrinsicsRoot: '0xfb80d21b7fec08a2368ddeb64cdec2f2bba0eee6a75846dc8f12979c5e480d23',
      digest: { logs: ['0x0661757261207906ec0800000000'] }
    },
    chain_getFinalizedHead: '0xd97349846ffb1af7655f226993b74d3cdb3c80b7460191c1d80e0649335aab36',
    state_getRuntimeVersion: {
      specName: 'node-subtensor',
      implName: 'node-subtensor',
      authoringVersion: 1,
      specVersion: 497,
      implVersion: 1,
      transactionVersion: 2,
      stateVersion: 1,
      systemVersion: 1
    },
    chain_getBlockHash: '0xd97349846ffb1af7655f226993b74d3cdb3c80b7460191c1d80e0649335aab36'
  }
};

const rpcCache = new Map(); // key -> { value, expiresAt }
const inflightRequests = new Map(); // key -> Promise
let rpcIdCounter = 1;

export function clearRpcCache() {
  rpcCache.clear();
  inflightRequests.clear();
}

export function decodeHexBlockNumber(hexOrNumber) {
  if (typeof hexOrNumber === 'number' && Number.isFinite(hexOrNumber)) {
    return Math.trunc(hexOrNumber);
  }
  if (typeof hexOrNumber !== 'string') {
    throw new Error(`Invalid block number value: ${String(hexOrNumber)}`);
  }
  const trimmed = hexOrNumber.trim();
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    return Number.parseInt(trimmed.slice(2), 16);
  }
  if (/^[0-9]+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  throw new Error(`Cannot decode block number: "${hexOrNumber}"`);
}

function getNetworkConfig(network) {
  const key = String(network || 'mainnet').toLowerCase();
  const cfg = NETWORKS[key];
  if (!cfg) {
    throw new Error(`Unknown network "${network}". Expected "mainnet" or "testnet".`);
  }
  return cfg;
}

export async function rpcCall(network, method, params = [], opts = {}) {
  const cfg = getNetworkConfig(network);
  if (!ALLOWED_RPC_METHODS.includes(method)) {
    throw new Error(`Unsupported RPC method "${method}". Allowed: ${ALLOWED_RPC_METHODS.join(', ')}`);
  }

  const offline = Boolean(opts.offline) || process.env.TAOSCOPE_OFFLINE === '1';
  const ttlMs = Number.isFinite(opts.cacheTtlMs) ? opts.cacheTtlMs : DEFAULT_CACHE_TTL_MS;
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const bypassCache = Boolean(opts.bypassCache);
  const fetchImpl = opts.fetchImpl || globalThis.fetch;

  const cacheKey = `${cfg.id}:${method}:${JSON.stringify(params)}:${offline ? 'off' : 'live'}`;
  const now = Date.now();

  if (!bypassCache && ttlMs > 0) {
    const cached = rpcCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return { ...cached.value, cached: true };
    }
  }

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const run = async () => {
    const started = performance.now();
    if (offline) {
      const result = structuredClone(FALLBACK_SNAPSHOTS[cfg.id][method]);
      const payload = {
        network: cfg.id,
        endpoint: cfg.endpoint,
        method,
        params,
        result,
        source: 'fallback',
        reason: 'offline_mode',
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        cached: false,
        fetchedAt: new Date().toISOString()
      };
      if (ttlMs > 0) rpcCache.set(cacheKey, { value: payload, expiresAt: Date.now() + ttlMs });
      return payload;
    }

    try {
      const id = rpcIdCounter++;
      const res = await fetchImpl(cfg.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id,
          method,
          params
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${cfg.endpoint}`);
      }
      const json = await res.json();
      if (json.error) {
        throw new Error(`RPC error ${json.error.code}: ${json.error.message}`);
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const payload = {
        network: cfg.id,
        endpoint: cfg.endpoint,
        method,
        params,
        result: json.result,
        source: 'live',
        latencyMs,
        cached: false,
        fetchedAt: new Date().toISOString()
      };
      if (ttlMs > 0) rpcCache.set(cacheKey, { value: payload, expiresAt: Date.now() + ttlMs });
      return payload;
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const result = structuredClone(FALLBACK_SNAPSHOTS[cfg.id][method]);
      const payload = {
        network: cfg.id,
        endpoint: cfg.endpoint,
        method,
        params,
        result,
        source: 'fallback',
        reason: err instanceof Error ? err.message : String(err),
        latencyMs,
        cached: false,
        fetchedAt: new Date().toISOString()
      };
      if (ttlMs > 0) rpcCache.set(cacheKey, { value: payload, expiresAt: Date.now() + ttlMs });
      return payload;
    }
  };

  const promise = run().finally(() => {
    inflightRequests.delete(cacheKey);
  });
  inflightRequests.set(cacheKey, promise);
  return promise;
}

export async function getNetworkStatus(network = 'mainnet', opts = {}) {
  const cfg = getNetworkConfig(network);
  const offline = Boolean(opts.offline) || process.env.TAOSCOPE_OFFLINE === '1';
  const ttlMs = Number.isFinite(opts.cacheTtlMs) ? opts.cacheTtlMs : DEFAULT_CACHE_TTL_MS;
  const bypassCache = Boolean(opts.bypassCache);
  const cacheKey = `status:${cfg.id}:${offline ? 'off' : 'live'}`;

  if (!bypassCache && ttlMs > 0) {
    const cached = rpcCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.value, cached: true };
    }
  }

  if (inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const run = async () => {
    const started = performance.now();
    const [chainRes, versionRes, healthRes, headerRes, finalizedRes, runtimeRes] = await Promise.all([
      rpcCall(cfg.id, 'system_chain', [], opts),
      rpcCall(cfg.id, 'system_version', [], opts),
      rpcCall(cfg.id, 'system_health', [], opts),
      rpcCall(cfg.id, 'chain_getHeader', [], opts),
      rpcCall(cfg.id, 'chain_getFinalizedHead', [], opts),
      rpcCall(cfg.id, 'state_getRuntimeVersion', [], opts)
    ]);

    const calls = [chainRes, versionRes, healthRes, headerRes, finalizedRes, runtimeRes];
    const liveCount = calls.filter((c) => c.source === 'live').length;
    const source = liveCount === calls.length ? 'live' : liveCount > 0 ? 'partial' : 'fallback';
    const avgLatencyMs = Math.round(calls.reduce((acc, c) => acc + c.latencyMs, 0) / calls.length);
    const totalLatencyMs = Math.max(1, Math.round(performance.now() - started));

    const header = headerRes.result || {};
    const blockNumberHex = header.number || '0x0';
    const blockNumber = decodeHexBlockNumber(blockNumberHex);
    const runtime = runtimeRes.result || {};
    const health = healthRes.result || { peers: 0, isSyncing: false, shouldHavePeers: true };

    const status = {
      network: cfg.id,
      name: cfg.name,
      endpoint: cfg.endpoint,
      wsEndpoint: cfg.wsEndpoint,
      source,
      cached: false,
      latencyMs: avgLatencyMs,
      totalLatencyMs,
      chain: chainRes.result,
      nodeVersion: versionRes.result,
      blockNumber,
      blockNumberHex,
      parentHash: header.parentHash || '',
      stateRoot: header.stateRoot || '',
      extrinsicsRoot: header.extrinsicsRoot || '',
      finalizedHead: finalizedRes.result || '',
      health: {
        peers: Number(health.peers ?? 0),
        isSyncing: Boolean(health.isSyncing),
        shouldHavePeers: Boolean(health.shouldHavePeers)
      },
      runtime: {
        specName: runtime.specName || 'node-subtensor',
        implName: runtime.implName || 'node-subtensor',
        specVersion: Number(runtime.specVersion ?? 0),
        transactionVersion: Number(runtime.transactionVersion ?? 0),
        authoringVersion: Number(runtime.authoringVersion ?? 0),
        stateVersion: Number(runtime.stateVersion ?? 0)
      },
      epochEstimate: {
        tempoBlocks: 360,
        blockInTempo: blockNumber % 360,
        blocksUntilTempo: 360 - (blockNumber % 360),
        etaSeconds: (360 - (blockNumber % 360)) * cfg.blockTimeSec
      },
      fallbackReason: source === 'fallback' ? headerRes.reason || 'rpc_unavailable' : null,
      fetchedAt: new Date().toISOString()
    };

    if (ttlMs > 0) {
      rpcCache.set(cacheKey, { value: status, expiresAt: Date.now() + ttlMs });
    }
    return status;
  };

  const promise = run().finally(() => {
    inflightRequests.delete(cacheKey);
  });
  inflightRequests.set(cacheKey, promise);
  return promise;
}

export async function getLiveSubtensorTelemetry(opts = {}) {
  const [mainnet, testnet] = await Promise.all([
    getNetworkStatus('mainnet', opts),
    getNetworkStatus('testnet', opts)
  ]);

  return {
    networks: { mainnet, testnet },
    cacheTtlMs: Number.isFinite(opts.cacheTtlMs) ? opts.cacheTtlMs : DEFAULT_CACHE_TTL_MS,
    allowedMethods: ALLOWED_RPC_METHODS,
    generatedAt: new Date().toISOString()
  };
}

export function buildSubtensorCurlSnippet(network = 'mainnet', method = 'chain_getHeader', params = []) {
  const cfg = getNetworkConfig(network);
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  return `curl -sS -X POST ${cfg.endpoint} \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'`;
}
