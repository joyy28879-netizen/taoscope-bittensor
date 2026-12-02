# TaoScope Studio

**Zero-dependency Bittensor Subtensor RPC Inspector, dTAO Dynamic Alpha Pool & Emission Simulator, Yuma Consensus Weight Auditor, and CLI/MCP Developer Workbench connected live to Finney Mainnet & Testnet.**

Built for the **2026 Bittensor Global Hackathon on HackQuest — Track 2: Developer Tools & Infrastructure**.

---

## Screenshots

### 1. Subtensor Live RPC Telemetry & 10-Subnet dTAO Directory
Live dual-network Substrate JSON-RPC inspection against **Finney Mainnet** (`https://entrypoint-finney.opentensor.ai:443`) and **Finney Testnet** (`https://test.finney.opentensor.ai:443`), featuring decoded hex block height, tempo countdown bar, finalized hash, runtime `specVersion`, peer health, interactive RPC explorer, and 10 flagship Bittensor subnets.

![TaoScope Studio — Subtensor Live RPC & Subnets](docs/screenshot-rpc.png)

### 2. dTAO Constant-Product AMM & 18/41/41 Emission Simulator
Exact constant-product pool execution (`alpha_in * tao_in = k`), `10` to `5,000 TAO` SVG slippage & effective price curve, 1-tempo moving-price EMA lag, Bittensor's `18% Owner / 41% Validator / 41% Miner` emission split, APY sensitivity table, and 1-click copyable `btcli`, Python `bittensor` SDK, and `curl` JSON-RPC snippets.

![TaoScope Studio — dTAO Pool & Emission Simulator](docs/screenshot-dtao.png)

### 3. Yuma Consensus Weight Auditor & Native MCP JSON-RPC 2.0 Server
Substrate `u16` (`0..65535`) weight quantization, stake-weighted `kappa = 0.5` consensus clipping heatmap, miner incentive normalization (`sum(I_j) = 1.0`), validator trust & bond EMA dividends, stake HHI concentration grading, weight-copying attack detection, editable weight matrix, and live `POST /api/mcp` agent tool testing.

![TaoScope Studio — Yuma Consensus Auditor & MCP](docs/screenshot-yuma.png)

---

## Why TaoScope Studio?

Bittensor subnet owners, validator operators, and dTAO liquidity builders currently juggle ad-hoc `btcli` commands, fragmented scripts, and opaque Yuma Consensus math when debugging subnet health or modeling stake execution. **TaoScope Studio** unifies the entire developer diagnostics loop into a single **zero-external-dependency Node.js 22+** workbench:

- **Zero Supply-Chain Bloat**: `0` external npm packages — pure Node.js 22+ ES2022 (`node:http`, native `fetch`, `node:test`) and bespoke interactive SVG visualizations.
- **Live + Resilient**: Connects directly to live Finney Mainnet & Testnet RPC endpoints with a 15-second TTL cache, inflight request coalescing, latency telemetry, and deterministic Finney snapshots so CI pipelines and offline demos never break.
- **Web UI + CLI + MCP**: Use the dark telemetry studio in a browser, script CI checks via `bin/taoscope.mjs`, or plug AI coding agents directly into `POST /api/mcp`.

---

## Quick Start

### Local (Node.js 22+)
```bash
cp .env.example .env   # optional — zero secrets required
npm start
# Open http://127.0.0.1:3195
```

### Run Automated Tests (`node:test`)
```bash
npm test
# 16/16 tests pass in ~265ms (zero network dependency required)
```

### Docker
```bash
docker build -t taoscope-studio .
docker run --rm -p 3195:3195 taoscope-studio
```

---

## CLI Usage (`bin/taoscope.mjs`)

```bash
# Live Finney Mainnet & Testnet Subtensor RPC telemetry
node bin/taoscope.mjs rpc
node bin/taoscope.mjs rpc --network mainnet --json

# dTAO constant-product stake/unstake simulation + copyable btcli command
node bin/taoscope.mjs dtao --netuid 64 --tao 250
node bin/taoscope.mjs dtao --netuid 8 --tao 1000 --direction stake --json

# Yuma Consensus audit (presets: healthy | attack | whale)
node bin/taoscope.mjs yuma --preset attack
node bin/taoscope.mjs yuma --preset whale --kappa 0.5 --json
```

---

## Architecture & Protocol Math

### 1. Live Subtensor Substrate JSON-RPC (`lib/subtensor.mjs`)
Targets:
- **Finney Mainnet**: `https://entrypoint-finney.opentensor.ai:443`
- **Finney Testnet**: `https://test.finney.opentensor.ai:443`

Invokes `system_chain`, `system_version`, `system_health`, `chain_getHeader` (decoding Substrate hex block height `0x...`), `chain_getFinalizedHead`, and `state_getRuntimeVersion` (`specVersion`, `transactionVersion`). Concurrent calls share one upstream request via inflight coalescing and are cached for `15s` (bypassable via `?refresh=1`).

### 2. Dynamic TAO (dTAO) Constant-Product AMM & Emissions (`lib/dtao.mjs`)
Models Bittensor's subnet Alpha pools across 10 flagship subnets (`SN1 Apex`, `SN4 Targon`, `SN8 Proprietary Trading`, `SN9 Pretrain`, `SN13 Data Universe`, `SN19 Nineteen`, `SN34 BitMind`, `SN51 Celium`, `SN56 Gradients`, `SN64 Chutes`) plus custom pool reserves:

- **Invariant**: `k = tao_in * alpha_in`
- **Stake (`Δτ` TAO → `Δα` Alpha)**:
  - `tao_in' = tao_in + Δτ`, `alpha_in' = k / tao_in'`
  - `Δα = alpha_in - alpha_in' = (alpha_in * Δτ) / (tao_in + Δτ)`
  - `effectivePrice = Δτ / Δα`, `slippageBps = ((effectivePrice - spotPrice) / spotPrice) * 10,000`
- **Moving-Price EMA Lag**: Models per-block smoothing (`moving_alpha = 0.0003`) compounded over a 360-block tempo (`~10.24%` convergence per tempo) to visualize why subnet emission share lags sudden spot price moves.
- **Protocol Emission Split**: Exact **18% Subnet Owner / 41% Validator / 41% Miner** breakdown across `7,200` blocks/day with validator take (`0%–25%`) and Alpha/TAO price APY sensitivity.

### 3. Yuma Consensus Weight Auditor (`lib/yuma.mjs`)
- **Quantization**: Row-normalizes validator weights and quantizes each entry to Substrate `u16` (`0..65535`), reporting maximum quantization error.
- **Consensus Clipping**: Computes stake-weighted upper-`kappa` (`κ = 0.5`) consensus weight `C_j` per miner and clips every validator weight `W̄_ij = min(W_ij, C_j)`.
- **Incentives, Trust & Bond EMA**:
  - Miner incentive `I_j = (Σ_i S_i W̄_ij) / (Σ_m Σ_i S_i W̄_im)` guaranteed to satisfy `Σ_j I_j = 1.0`.
  - Validator trust `T_i = Σ_j W̄_ij / Σ_j W_ij` and clipping loss `1 - T_i`.
  - Bond EMA `B_ij = α · ΔB_ij + (1 - α) · B_prev` and normalized validator dividends `D_i` (`Σ_i D_i = 1.0`).
- **Attack Diagnostics**: Computes validator stake HHI (`0–10,000`), detects whale quorum capture (`maxStakeShare >= κ`), and flags weight-copying clusters (`cosine >= 0.9985` and `L1 <= 0.025`) with Commit-Reveal Weights v3 and `liquid_alpha` recommendations.

---

## Native MCP JSON-RPC 2.0 Integration (`POST /api/mcp`)

TaoScope Studio exposes a standard MCP JSON-RPC 2.0 endpoint (`protocolVersion: 2024-11-05`) with 3 tools: `subtensor_rpc_status`, `simulate_dtao_stake`, and `audit_yuma_weights`.

```bash
# List MCP tools
curl -sS -X POST http://127.0.0.1:3195/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# Call audit_yuma_weights via MCP
curl -sS -X POST http://127.0.0.1:3195/api/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "audit_yuma_weights",
      "arguments": { "preset": "attack", "kappa": 0.5 }
    }
  }'
```

---

## API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Service status, Node version, uptime |
| `/api/rpc/live` | `GET` | Live Finney Mainnet & Testnet telemetry (`?refresh=1`, `?offline=1`) |
| `/api/rpc/call` | `POST` | Interactive Substrate JSON-RPC call + copyable `curl` |
| `/api/subnets` | `GET` | 10 flagship dTAO subnets directory with spot price, TVL & EMA lag |
| `/api/dtao/simulate` | `GET / POST` | Constant-product AMM swap, slippage curve, 18/41/41 emissions & SDK snippets |
| `/api/yuma/audit` | `GET / POST` | Yuma `u16` quantization, kappa clipping, HHI & weight-copying diagnostics |
| `/api/export.json` | `GET` | Downloadable full diagnostic bundle |
| `/api/mcp` | `POST` | Native MCP JSON-RPC 2.0 server (`initialize`, `tools/list`, `tools/call`) |

---

## Go-to-Market & Ecosystem Adoption

1. **Subnet Owner CI Gate**: Drop `taoscope yuma --json` into GitHub Actions to catch weight-copying clusters, clipping regressions, and HHI spikes before shipping validator scoring upgrades.
2. **Staker & Liquidity Desk Execution Preview**: Preview exact dTAO AMM slippage and 1-tempo EMA lag across `10–5,000 TAO` before running `btcli stake add` or `bittensor.Subtensor.add_stake`.
3. **AI Agent & IDE Workflows**: Connect Claude Desktop, Cursor, or Antigravity agents directly to `/api/mcp` for conversational Finney RPC monitoring and subnet health triage.

---

## License

MIT
