# HackQuest Submission — TaoScope Studio (2026 Bittensor Global Hackathon)

Copy-paste ready fields for the **2026 Bittensor Global Hackathon on HackQuest — Track 2: Developer Tools & Infrastructure**.

---

## Project Name
`TaoScope Studio`

## Track
`Track 2: Developer Tools & Infrastructure`

## Short Tagline / Project Description (<= 300 characters — 226 chars)
Zero-dependency Bittensor Subtensor RPC Inspector, dTAO Dynamic Alpha AMM & 18/41/41 Emission Simulator, Yuma Consensus Weight Auditor, CLI & native MCP server connected live to Finney Mainnet & Testnet.

## GitHub Repository URL
`https://github.com/joyy28879-netizen/taoscope-bittensor`

## Demo Video File
`demo.mp4` (`1280×720`, H.264 `avc1`, `43.08s`, `2.82 MB`)

## Problem Statement
Bittensor subnet owners, validator operators, and dTAO liquidity participants lack a lightweight, inspectable developer workbench to:
1. Verify live Finney Mainnet & Testnet Subtensor Substrate RPC health, runtime upgrades (`specVersion`), and tempo progress in real time.
2. Model exact Dynamic TAO (dTAO) constant-product AMM slippage (`alpha_in * tao_in = k`), moving-price EMA lag, and `18% / 41% / 41%` emission economics before executing `btcli` or Python SDK staking transactions.
3. Audit Yuma Consensus `u16` weight matrices for `kappa = 0.5` clipping losses, validator stake HHI centralization, and weight-copying attacks — both interactively and inside automated CI/AI-agent workflows.

## Solution & Technical Highlights
**TaoScope Studio** is a complete, zero-external-dependency Node.js 22+ Bittensor developer workbench combining a dark telemetry web UI, a scriptable CLI (`bin/taoscope.mjs`), and a native MCP JSON-RPC 2.0 server (`POST /api/mcp`):
- **Live Subtensor RPC Client (`lib/subtensor.mjs`)**: Queries `system_chain`, `system_version`, `system_health`, `chain_getHeader`, `chain_getFinalizedHead`, and `state_getRuntimeVersion` live against Finney Mainnet and Testnet with 15s TTL caching, inflight request coalescing, latency measurement, hex block decoding, and deterministic offline fallback.
- **Exact dTAO AMM & Emission Engine (`lib/dtao.mjs`)**: Models 10 flagship Bittensor subnets (`SN1`, `SN4`, `SN8`, `SN9`, `SN13`, `SN19`, `SN34`, `SN51`, `SN56`, `SN64`) plus custom reserves, renders a `10–5,000 TAO` SVG slippage & effective price curve, computes 1-tempo EMA lag and `18/41/41` emissions + APY sensitivity, and outputs copy-ready `btcli`, Python `bittensor` SDK, and `curl` snippets.
- **Yuma Consensus Weight Auditor (`lib/yuma.mjs`)**: Implements `u16` (`0..65535`) quantization, stake-weighted `kappa` consensus clipping, normalized miner incentives (`sum = 1.0`), bond EMA dividends, HHI concentration, and pairwise weight-copying detection with Commit-Reveal v3 recommendations across 3 presets (*Healthy Competitive*, *Weight-Copying Attack*, *Dominant Whale*) plus live matrix editing.
- **CLI & Native MCP Server (`bin/taoscope.mjs`, `lib/mcp.mjs`)**: Exposes `subtensor_rpc_status`, `simulate_dtao_stake`, and `audit_yuma_weights` over JSON-RPC 2.0 so AI agents and CI pipelines can automate Bittensor subnet diagnostics.
- **Verified Engineering Quality**: `16/16` automated `node:test` tests passing, Dockerfile included, zero external dependencies, zero hardcoded secrets.

## Tech Stack
`Node.js 22+`, `Vanilla ES2022`, `Substrate JSON-RPC 2.0`, `Bittensor Finney Mainnet & Testnet`, `Dynamic TAO (dTAO)`, `Yuma Consensus`, `Model Context Protocol (MCP)`, `Interactive SVG`, `Docker`, `node:test`

## Local Setup & Verification Commands
```bash
npm test                                      # 16/16 node:test PASS
node bin/taoscope.mjs rpc                     # Live Finney Mainnet & Testnet RPC
node bin/taoscope.mjs dtao --netuid 64 --tao 250
node bin/taoscope.mjs yuma --preset attack
npm start                                     # http://127.0.0.1:3195
```
