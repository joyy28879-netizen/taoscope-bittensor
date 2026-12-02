// TaoScope Studio HTTP Server — Zero external dependencies (Node.js 22+ native http)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  getLiveSubtensorTelemetry,
  getNetworkStatus,
  rpcCall,
  buildSubtensorCurlSnippet,
  ALLOWED_RPC_METHODS
} from './lib/subtensor.mjs';
import {
  getSubnetsDirectory,
  simulateDtaoStake,
  EMISSION_SPLIT
} from './lib/dtao.mjs';
import {
  auditYumaConsensus,
  getYumaPresetsSummary
} from './lib/yuma.mjs';
import { handleMcpRequest, MCP_TOOLS } from './lib/mcp.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const MAX_BODY_BYTES = 256 * 1024; // 256 KB

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request payload exceeds 256 KB limit');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON request body');
  }
}

async function serveStatic(res, pathname) {
  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== path.join(PUBLIC_DIR, 'index.html')) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const content = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = url.pathname;

    // Basic CORS for local developer tooling & MCP clients
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // 1. Health check
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'taoscope-studio',
          version: '1.0.0',
          nodeVersion: process.version,
          uptimeSec: Math.round(process.uptime()),
          timestamp: new Date().toISOString()
        });
        return;
      }

      // 2. Live Subtensor RPC Telemetry
      if (method === 'GET' && pathname === '/api/rpc/live') {
        const net = (url.searchParams.get('network') || 'both').toLowerCase();
        const bypassCache = url.searchParams.get('refresh') === '1';
        const offline = url.searchParams.get('offline') === '1';

        if (net === 'mainnet' || net === 'testnet') {
          const status = await getNetworkStatus(net, { bypassCache, offline });
          sendJson(res, 200, status);
          return;
        }
        const telemetry = await getLiveSubtensorTelemetry({ bypassCache, offline });
        sendJson(res, 200, telemetry);
        return;
      }

      // 3. Interactive Substrate JSON-RPC Explorer
      if (method === 'POST' && pathname === '/api/rpc/call') {
        const body = await readJsonBody(req);
        const network = String(body.network || 'mainnet').toLowerCase();
        const rpcMethod = String(body.method || 'chain_getHeader');
        const params = Array.isArray(body.params) ? body.params : [];
        const bypassCache = Boolean(body.bypassCache);
        const offline = Boolean(body.offline);

        if (!ALLOWED_RPC_METHODS.includes(rpcMethod)) {
          sendJson(res, 400, {
            error: `Unsupported RPC method "${rpcMethod}"`,
            allowedMethods: ALLOWED_RPC_METHODS
          });
          return;
        }

        const response = await rpcCall(network, rpcMethod, params, { bypassCache, offline });
        sendJson(res, 200, {
          ...response,
          curlSnippet: buildSubtensorCurlSnippet(network, rpcMethod, params)
        });
        return;
      }

      // 4. dTAO Subnets Directory
      if (method === 'GET' && pathname === '/api/subnets') {
        sendJson(res, 200, {
          subnets: getSubnetsDirectory(),
          emissionSplit: EMISSION_SPLIT,
          generatedAt: new Date().toISOString()
        });
        return;
      }

      // 5. dTAO Pool & Emission Simulator (GET or POST)
      if ((method === 'GET' || method === 'POST') && pathname === '/api/dtao/simulate') {
        let params;
        if (method === 'POST') {
          params = await readJsonBody(req);
        } else {
          params = {
            netuid: url.searchParams.has('netuid') ? Number(url.searchParams.get('netuid')) : 64,
            taoAmount: url.searchParams.has('taoAmount')
              ? Number(url.searchParams.get('taoAmount'))
              : url.searchParams.has('tao')
                ? Number(url.searchParams.get('tao'))
                : 250,
            direction: url.searchParams.get('direction') || 'stake',
            validatorTakePct: url.searchParams.has('validatorTakePct')
              ? Number(url.searchParams.get('validatorTakePct'))
              : 9
          };
          if (url.searchParams.has('taoIn')) params.taoIn = Number(url.searchParams.get('taoIn'));
          if (url.searchParams.has('alphaIn')) params.alphaIn = Number(url.searchParams.get('alphaIn'));
        }
        const simulation = simulateDtaoStake(params);
        sendJson(res, 200, simulation);
        return;
      }

      // 6. Yuma Consensus Weight Auditor (GET or POST)
      if ((method === 'GET' || method === 'POST') && pathname === '/api/yuma/audit') {
        let input;
        if (method === 'POST') {
          input = await readJsonBody(req);
        } else {
          input = {
            preset: url.searchParams.get('preset') || 'attack',
            kappa: url.searchParams.has('kappa') ? Number(url.searchParams.get('kappa')) : 0.5,
            bondAlpha: url.searchParams.has('bondAlpha') ? Number(url.searchParams.get('bondAlpha')) : 0.1
          };
        }
        const audit = auditYumaConsensus(input);
        sendJson(res, 200, {
          presets: getYumaPresetsSummary(),
          audit
        });
        return;
      }

      // 7. Full Diagnostic Export
      if (method === 'GET' && pathname === '/api/export.json') {
        const offline = url.searchParams.get('offline') === '1';
        const rpc = await getLiveSubtensorTelemetry({ offline });
        const subnets = getSubnetsDirectory();
        const dtaoSimulation = simulateDtaoStake({ netuid: 64, taoAmount: 250, direction: 'stake' });
        const yumaAudit = auditYumaConsensus({ preset: 'attack', kappa: 0.5 });

        sendJson(
          res,
          200,
          {
            exportedBy: 'TaoScope Studio v1.0.0',
            exportedAt: new Date().toISOString(),
            rpc,
            subnets,
            dtaoSimulation,
            yumaAudit,
            mcpTools: MCP_TOOLS.map((t) => t.name)
          },
          { 'Content-Disposition': 'attachment; filename="taoscope-diagnostics.json"' }
        );
        return;
      }

      // 8. Native MCP JSON-RPC 2.0 Server
      if (method === 'POST' && pathname === '/api/mcp') {
        const body = await readJsonBody(req);
        const mcpRes = await handleMcpRequest(body);
        sendJson(res, 200, mcpRes);
        return;
      }

      // Static UI assets
      if (method === 'GET') {
        await serveStatic(res, pathname);
        return;
      }

      sendJson(res, 405, { error: 'Method Not Allowed' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const statusCode = /invalid|unsupported|must be|exceeds/i.test(message) ? 400 : 500;
      sendJson(res, statusCode, { error: message });
    }
  });
}

export function startServer(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? 3195);
  const host = String(options.host ?? process.env.HOST ?? '127.0.0.1');
  const server = createAppServer();

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, host, port: boundPort, url: `http://${host}:${boundPort}` });
    });
  });
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer()
    .then(({ url }) => {
      console.log(`TaoScope Studio running at ${url}`);
      console.log(`MCP endpoint: ${url}/api/mcp`);
    })
    .catch((err) => {
      console.error('Failed to start TaoScope Studio:', err);
      process.exit(1);
    });
}
