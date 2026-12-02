import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  decodeHexBlockNumber,
  rpcCall,
  getNetworkStatus,
  clearRpcCache
} from '../lib/subtensor.mjs';
import {
  computeAmmSwap,
  simulateDtaoStake,
  getSubnetsDirectory,
  EMISSION_SPLIT,
  BLOCKS_PER_DAY
} from '../lib/dtao.mjs';
import {
  quantizeRowToU16,
  auditYumaConsensus,
  U16_MAX
} from '../lib/yuma.mjs';
import { handleMcpRequest } from '../lib/mcp.mjs';
import { startServer } from '../server.mjs';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('1. Subtensor decodes hex and decimal block numbers accurately', () => {
  assert.equal(decodeHexBlockNumber('0x9306d4'), 9635540);
  assert.equal(decodeHexBlockNumber('0x82d447'), 8574023);
  assert.equal(decodeHexBlockNumber('0x0'), 0);
  assert.equal(decodeHexBlockNumber('4200'), 4200);
  assert.throws(() => decodeHexBlockNumber('not-a-hex'), /Cannot decode/);
});

test('2. Subtensor RPC supports fallback on network error, TTL caching, and inflight coalescing', async () => {
  clearRpcCache();
  let fetchCount = 0;
  const mockFetch = async () => {
    fetchCount++;
    await new Promise((r) => setTimeout(r, 25));
    return {
      ok: true,
      json: async () => ({ jsonrpc: '2.0', id: 1, result: 'Bittensor' })
    };
  };

  // Concurrent requests must coalesce to a single upstream fetch
  const [a, b] = await Promise.all([
    rpcCall('mainnet', 'system_chain', [], { fetchImpl: mockFetch, cacheTtlMs: 15000 }),
    rpcCall('mainnet', 'system_chain', [], { fetchImpl: mockFetch, cacheTtlMs: 15000 })
  ]);
  assert.equal(fetchCount, 1);
  assert.equal(a.result, 'Bittensor');
  assert.equal(b.result, 'Bittensor');
  assert.equal(a.source, 'live');

  // Cached hit should not increment fetchCount
  const c = await rpcCall('mainnet', 'system_chain', [], { fetchImpl: mockFetch, cacheTtlMs: 15000 });
  assert.equal(fetchCount, 1);
  assert.equal(c.cached, true);

  // Failing upstream falls back cleanly to deterministic Finney snapshot
  clearRpcCache();
  const failingFetch = async () => {
    throw new Error('simulated_network_down');
  };
  const fb = await rpcCall('mainnet', 'chain_getHeader', [], { fetchImpl: failingFetch, cacheTtlMs: 0 });
  assert.equal(fb.source, 'fallback');
  assert.equal(decodeHexBlockNumber(fb.result.number), 9635540);
});

test('3. Subtensor getNetworkStatus returns decoded telemetry for mainnet and testnet', async () => {
  clearRpcCache();
  const [main, testNet] = await Promise.all([
    getNetworkStatus('mainnet', { offline: true }),
    getNetworkStatus('testnet', { offline: true })
  ]);
  assert.equal(main.network, 'mainnet');
  assert.equal(main.chain, 'Bittensor');
  assert.ok(main.blockNumber > 9_000_000);
  assert.equal(main.runtime.specVersion, 497);
  assert.equal(testNet.network, 'testnet');
  assert.ok(testNet.blockNumber > 8_000_000);
  assert.equal(main.epochEstimate.tempoBlocks, 360);
});

test('4. dTAO AMM preserves constant-product invariant k = tao_in * alpha_in on stake and unstake', () => {
  const stake = computeAmmSwap({ taoIn: 48200, alphaIn: 618000, amount: 500, direction: 'stake' });
  assert.ok(stake.invariantDeltaRel < 1e-12);
  assert.ok(stake.outputAmount > 0);
  assert.ok(stake.effectivePrice > stake.spotPriceBefore);
  assert.ok(stake.spotPriceAfter > stake.effectivePrice);

  const unstake = computeAmmSwap({ taoIn: 48200, alphaIn: 618000, amount: 6000, direction: 'unstake' });
  assert.ok(unstake.invariantDeltaRel < 1e-12);
  assert.ok(unstake.outputAmount > 0);
  assert.ok(unstake.effectivePrice < unstake.spotPriceBefore);
  assert.ok(unstake.spotPriceAfter < unstake.effectivePrice);
});

test('5. dTAO slippage curve is strictly monotonic from 10 to 5,000 TAO', () => {
  const sim = simulateDtaoStake({ netuid: 64, taoAmount: 250, direction: 'stake' });
  assert.equal(sim.curve[0].taoAmount, 10);
  assert.equal(sim.curve[sim.curve.length - 1].taoAmount, 5000);
  for (let i = 1; i < sim.curve.length; i++) {
    assert.ok(
      sim.curve[i].slippageBps > sim.curve[i - 1].slippageBps,
      `Expected slippage at ${sim.curve[i].taoAmount} TAO > ${sim.curve[i - 1].taoAmount} TAO`
    );
    assert.ok(sim.curve[i].effectivePrice > sim.curve[i - 1].effectivePrice);
  }
});

test('6. dTAO models exact 18% Owner / 41% Validator / 41% Miner emission split across 10 subnets', () => {
  const dir = getSubnetsDirectory();
  assert.equal(dir.length, 10);
  const sim = simulateDtaoStake({ netuid: 4, taoAmount: 300 });
  const { ownerPct, validatorPct, minerPct } = sim.emissions.splitRatio;
  assert.equal(ownerPct, 18);
  assert.equal(validatorPct, 41);
  assert.equal(minerPct, 41);
  assert.equal(ownerPct + validatorPct + minerPct, 100);
  assert.equal(EMISSION_SPLIT.owner + EMISSION_SPLIT.validator + EMISSION_SPLIT.miner, 1);

  const b = sim.emissions.dailyAlphaBreakdown;
  assert.ok(Math.abs(b.owner + b.validator + b.miner - BLOCKS_PER_DAY) < 1e-6);
});

test('7. dTAO generates copy-ready btcli, Python SDK, and cURL RPC snippets', () => {
  const sim = simulateDtaoStake({ netuid: 64, taoAmount: 250, direction: 'stake' });
  assert.match(sim.snippets.btcli, /btcli stake add/);
  assert.match(sim.snippets.btcli, /--netuid 64/);
  assert.match(sim.snippets.pythonSdk, /import bittensor as bt/);
  assert.match(sim.snippets.pythonSdk, /add_stake/);
  assert.match(sim.snippets.curlRpc, /entrypoint-finney\.opentensor\.ai:443/);
});

test('8. Yuma Consensus u16 quantization stays within 0..65535 and normalizes rows to 1.0', () => {
  const q = quantizeRowToU16([0.45, 0.30, 0.15, 0.10, 0]);
  for (const val of q.u16) {
    assert.ok(Number.isInteger(val));
    assert.ok(val >= 0 && val <= U16_MAX);
  }
  const sum = q.normalized.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1.0) < 1e-12);
  assert.ok(q.maxQuantizationError < 1e-4);
});

test('9. Yuma Consensus enforces kappa clipping and normalizes miner incentives & dividends to 1.0', () => {
  const audit = auditYumaConsensus({ preset: 'healthy', kappa: 0.5 });
  assert.ok(Math.abs(audit.summary.incentiveSum - 1.0) < 1e-6);
  assert.ok(Math.abs(audit.summary.dividendSum - 1.0) < 1e-6);

  for (let i = 0; i < audit.validators.length; i++) {
    for (let j = 0; j < audit.miners.length; j++) {
      assert.ok(
        audit.matrices.clipped[i][j] <= audit.miners[j].consensusWeight + 1e-9,
        'Clipped weight must never exceed consensus weight C_j'
      );
    }
  }
  assert.ok(audit.summary.healthScore >= 85);
});

test('10. Yuma Consensus detects weight-copying attack and sybil clipping loss', () => {
  const healthy = auditYumaConsensus({ preset: 'healthy' });
  const attack = auditYumaConsensus({ preset: 'attack' });

  assert.equal(healthy.summary.weightCopyingDetected, false);
  assert.equal(attack.summary.weightCopyingDetected, true);
  assert.ok(attack.copyingPairs.length >= 3);
  assert.ok(attack.diagnostics.some((d) => d.code === 'WEIGHT_COPYING_DETECTED'));
  assert.ok(attack.summary.healthScore < healthy.summary.healthScore);

  const sybil = attack.validators.find((v) => v.name === 'Sybil-Pumper');
  assert.ok(sybil && sybil.clippingLossPct > 50, 'Sybil pumper should suffer >50% clipping loss');
});

test('11. Yuma Consensus flags dominant whale quorum capture and high stake HHI', () => {
  const whale = auditYumaConsensus({ preset: 'whale', kappa: 0.5 });
  assert.ok(whale.summary.stakeHhi > 3000);
  assert.equal(whale.summary.hhiGrade, 'concentrated');
  assert.ok(whale.diagnostics.some((d) => d.code === 'WHALE_QUORUM_CAPTURE'));
  assert.ok(whale.summary.aggregateClippingLossPct > 20);
});

test('12. MCP JSON-RPC 2.0 supports initialize and lists all 3 Bittensor developer tools', async () => {
  const initRes = await handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(initRes.jsonrpc, '2.0');
  assert.equal(initRes.result.serverInfo.name, 'taoscope-studio-mcp');

  const listRes = await handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const names = listRes.result.tools.map((t) => t.name);
  assert.deepEqual(names, ['subtensor_rpc_status', 'simulate_dtao_stake', 'audit_yuma_weights']);
});

test('13. MCP JSON-RPC 2.0 tools/call executes all 3 tools and rejects unknown methods', async () => {
  const rpcTool = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: { name: 'subtensor_rpc_status', arguments: { network: 'mainnet', offline: true } }
  });
  assert.equal(rpcTool.result.isError, false);
  assert.equal(rpcTool.result.structuredContent.network, 'mainnet');

  const dtaoTool = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: { name: 'simulate_dtao_stake', arguments: { netuid: 64, taoAmount: 500 } }
  });
  assert.equal(dtaoTool.result.structuredContent.subnet.netuid, 64);

  const yumaTool = await handleMcpRequest({
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: { name: 'audit_yuma_weights', arguments: { preset: 'attack' } }
  });
  assert.equal(yumaTool.result.structuredContent.summary.weightCopyingDetected, true);

  const badMethod = await handleMcpRequest({ jsonrpc: '2.0', id: 13, method: 'unknown/method' });
  assert.equal(badMethod.error.code, -32601);
});

test('14. CLI bin/taoscope.mjs runs rpc, dtao, and yuma subcommands with exit code 0', async () => {
  const cliPath = path.join(ROOT_DIR, 'bin/taoscope.mjs');

  const rpcOut = await execFileAsync(process.execPath, [cliPath, 'rpc', '--offline', '--json']);
  const rpcJson = JSON.parse(rpcOut.stdout);
  assert.equal(rpcJson.networks.mainnet.chain, 'Bittensor');

  const dtaoOut = await execFileAsync(process.execPath, [cliPath, 'dtao', '--netuid', '64', '--tao', '250', '--json']);
  const dtaoJson = JSON.parse(dtaoOut.stdout);
  assert.equal(dtaoJson.subnet.netuid, 64);
  assert.ok(dtaoJson.swap.slippageBps > 0);

  const yumaOut = await execFileAsync(process.execPath, [cliPath, 'yuma', '--preset', 'attack', '--json']);
  const yumaJson = JSON.parse(yumaOut.stdout);
  assert.equal(yumaJson.summary.weightCopyingDetected, true);
});

test('15. HTTP server serves health, RPC, subnets, dTAO, Yuma, export.json, and MCP endpoints', async () => {
  const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
  try {
    const health = await fetch(`${url}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.service, 'taoscope-studio');

    const rpcLive = await fetch(`${url}/api/rpc/live?offline=1`).then((r) => r.json());
    assert.ok(rpcLive.networks.mainnet.blockNumber > 9_000_000);

    const rpcExplorer = await fetch(`${url}/api/rpc/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ network: 'mainnet', method: 'state_getRuntimeVersion', offline: true })
    }).then((r) => r.json());
    assert.equal(rpcExplorer.result.specVersion, 497);
    assert.match(rpcExplorer.curlSnippet, /state_getRuntimeVersion/);

    const subnets = await fetch(`${url}/api/subnets`).then((r) => r.json());
    assert.equal(subnets.subnets.length, 10);

    const dtao = await fetch(`${url}/api/dtao/simulate?netuid=8&tao=400`).then((r) => r.json());
    assert.equal(dtao.subnet.netuid, 8);

    const yuma = await fetch(`${url}/api/yuma/audit?preset=whale`).then((r) => r.json());
    assert.equal(yuma.audit.presetId, 'whale');
    assert.equal(yuma.presets.length, 3);

    const exported = await fetch(`${url}/api/export.json?offline=1`).then((r) => r.json());
    assert.equal(exported.subnets.length, 10);
    assert.equal(exported.mcpTools.length, 3);

    const mcp = await fetch(`${url}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/list' })
    }).then((r) => r.json());
    assert.equal(mcp.result.tools.length, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('16. HTTP server serves dark UI HTML and blocks path traversal', async () => {
  const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
  try {
    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /TaoScope Studio/);
    assert.match(html, /dTAO Pool &amp; Emission Simulator/);

    const badRes = await fetch(`${url}/..%2Fpackage.json`);
    assert.ok(badRes.status === 403 || badRes.status === 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
