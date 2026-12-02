#!/usr/bin/env node
// TaoScope Studio CLI — Zero-dependency Bittensor Subtensor RPC, dTAO & Yuma Consensus CLI

import { getLiveSubtensorTelemetry, getNetworkStatus } from '../lib/subtensor.mjs';
import { simulateDtaoStake } from '../lib/dtao.mjs';
import { auditYumaConsensus } from '../lib/yuma.mjs';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const stripped = token.slice(2);
      const eqIdx = stripped.indexOf('=');
      if (eqIdx !== -1) {
        flags[stripped.slice(0, eqIdx)] = stripped.slice(eqIdx + 1);
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[stripped] = next;
          i++;
        } else {
          flags[stripped] = true;
        }
      }
    } else if (token === '-h') {
      flags.help = true;
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] || 'help', positional, flags };
}

function pad(str, width, alignRight = false) {
  const s = String(str);
  if (s.length >= width) return s.slice(0, width);
  const gap = ' '.repeat(width - s.length);
  return alignRight ? gap + s : s + gap;
}

function printTable(headers, rows, rightCols = new Set()) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length))
  );
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  console.log(headers.map((h, i) => pad(h, widths[i], rightCols.has(i))).join('  '));
  console.log(sep);
  for (const row of rows) {
    console.log(row.map((cell, i) => pad(cell, widths[i], rightCols.has(i))).join('  '));
  }
}

function printHelp() {
  console.log(`TaoScope Studio CLI (v1.0.0) — Zero-Dependency Bittensor Developer Workbench

Usage:
  node bin/taoscope.mjs rpc [--network mainnet|testnet|both] [--offline] [--json]
  node bin/taoscope.mjs dtao [--netuid 64] [--tao 250] [--direction stake|unstake] [--take 9] [--json]
  node bin/taoscope.mjs yuma [--preset healthy|attack|whale] [--kappa 0.5] [--json]

Examples:
  node bin/taoscope.mjs rpc
  node bin/taoscope.mjs dtao --netuid 64 --tao 250
  node bin/taoscope.mjs yuma --preset attack --json
`);
}

async function runRpc(flags) {
  const network = String(flags.network || 'both').toLowerCase();
  const offline = Boolean(flags.offline);

  if (network === 'mainnet' || network === 'testnet') {
    const data = await getNetworkStatus(network, { offline });
    if (flags.json) {
      console.log(JSON.stringify(data, null, 2));
      return;
    }
    console.log(`\nBittensor Subtensor RPC — ${data.name} (${data.source.toUpperCase()})`);
    printTable(
      ['Network', 'Chain', 'Block #', 'Spec', 'TxVer', 'Peers', 'Latency', 'Finalized Head'],
      [[
        data.name,
        data.chain,
        data.blockNumber.toLocaleString('en-US'),
        `v${data.runtime.specVersion}`,
        `v${data.runtime.transactionVersion}`,
        data.health.peers,
        `${data.latencyMs}ms`,
        `${data.finalizedHead.slice(0, 14)}...`
      ]],
      new Set([2, 5, 6])
    );
    return;
  }

  const telemetry = await getLiveSubtensorTelemetry({ offline });
  if (flags.json) {
    console.log(JSON.stringify(telemetry, null, 2));
    return;
  }

  console.log('\nBittensor Subtensor Live RPC Telemetry');
  const rows = Object.values(telemetry.networks).map((n) => [
    n.name,
    n.source.toUpperCase(),
    n.blockNumber.toLocaleString('en-US'),
    `v${n.runtime.specVersion}`,
    n.health.peers,
    `${n.latencyMs}ms`,
    `${n.finalizedHead.slice(0, 14)}...`
  ]);
  printTable(
    ['Network', 'Source', 'Block #', 'Runtime', 'Peers', 'Latency', 'Finalized Head'],
    rows,
    new Set([2, 4, 5])
  );
}

function runDtao(flags) {
  const netuid = Number(flags.netuid ?? 64);
  const taoAmount = Number(flags.tao ?? flags.amount ?? 250);
  const direction = flags.direction === 'unstake' ? 'unstake' : 'stake';
  const validatorTakePct = Number(flags.take ?? 9);

  const sim = simulateDtaoStake({ netuid, taoAmount, direction, validatorTakePct });
  if (flags.json) {
    console.log(JSON.stringify(sim, null, 2));
    return;
  }

  console.log(`\nTaoScope dTAO AMM Simulation — SN${sim.subnet.netuid} ${sim.subnet.name} (${sim.subnet.symbol})`);
  printTable(
    ['Metric', 'Value'],
    [
      ['Direction', sim.swap.direction.toUpperCase()],
      ['Input', `${sim.swap.inputAmount} ${sim.swap.inputSymbol}`],
      ['Output', `${sim.swap.outputAmount} ${sim.swap.outputSymbol}`],
      ['Spot Price Before', `${sim.swap.spotPriceBefore} TAO / Alpha`],
      ['Effective Price', `${sim.swap.effectivePrice} TAO / Alpha`],
      ['Spot Price After', `${sim.swap.spotPriceAfter} TAO / Alpha`],
      ['Slippage', `${sim.swap.slippageBps} bps (${sim.swap.slippagePct}%)`],
      ['Price Impact', `${sim.swap.priceImpactBps} bps (${sim.swap.priceImpactPct}%)`],
      ['Moving Price (1 Tempo EMA)', `${sim.movingPrice.before} -> ${sim.movingPrice.afterOneTempo} TAO`],
      ['Emission Split (Owner/Val/Miner)', `${sim.emissions.splitRatio.ownerPct}% / ${sim.emissions.splitRatio.validatorPct}% / ${sim.emissions.splitRatio.minerPct}%`],
      ['Est. Annual Alpha APY', `${sim.stakingProjection.annualAlphaApyPct}% (at ${validatorTakePct}% validator take)`]
    ]
  );
  console.log('\nCopy-ready btcli command:');
  console.log(sim.snippets.btcli);
}

function runYuma(flags) {
  const preset = String(flags.preset || 'attack').toLowerCase();
  const kappa = Number(flags.kappa ?? 0.5);
  const audit = auditYumaConsensus({ preset, kappa });

  if (flags.json) {
    console.log(JSON.stringify(audit, null, 2));
    return;
  }

  console.log(`\nTaoScope Yuma Consensus Audit — ${audit.presetName} (kappa=${audit.params.kappa})`);
  console.log(
    `Health Score: ${audit.summary.healthScore}/100 | Stake HHI: ${audit.summary.stakeHhi} (${audit.summary.hhiGrade}) | ` +
    `Clip Loss: ${audit.summary.aggregateClippingLossPct}% | Weight Copying: ${audit.summary.weightCopyingDetected ? 'DETECTED' : 'NONE'}\n`
  );

  printTable(
    ['Validator', 'Stake %', 'Trust T_i', 'Clip Loss %', 'Dividend %', 'Copying?'],
    audit.validators.map((v) => [
      v.name,
      `${v.stakeSharePct}%`,
      v.trust.toFixed(4),
      `${v.clippingLossPct}%`,
      `${v.dividendPct}%`,
      v.isCopyingFlagged ? 'FLAGGED' : 'OK'
    ]),
    new Set([1, 2, 3, 4])
  );

  console.log('\nMiner Incentives (sum = 1.0000):');
  printTable(
    ['Miner', 'Consensus C_j', 'Rank R_j', 'Incentive I_j', 'Share %'],
    audit.miners.map((m) => [
      m.name,
      m.consensusWeight.toFixed(4),
      m.rank.toFixed(4),
      m.incentive.toFixed(4),
      `${m.incentivePct}%`
    ]),
    new Set([1, 2, 3, 4])
  );

  console.log('\nDiagnostics:');
  for (const d of audit.diagnostics) {
    console.log(`  [${d.severity.toUpperCase()}] ${d.title}`);
    console.log(`    -> ${d.recommendation}`);
  }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || command === 'help') {
    printHelp();
    process.exit(0);
  }
  if (command === 'rpc') {
    await runRpc(flags);
    return;
  }
  if (command === 'dtao') {
    runDtao(flags);
    return;
  }
  if (command === 'yuma') {
    runYuma(flags);
    return;
  }
  console.error(`Unknown command: "${command}"\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error('TaoScope CLI error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
