// Native Model Context Protocol (MCP) JSON-RPC 2.0 Server for TaoScope Studio
// Exposes Bittensor Subtensor RPC telemetry, dTAO AMM simulator, and Yuma Consensus auditor
// to AI developer agents over POST /api/mcp.

import { getLiveSubtensorTelemetry, getNetworkStatus } from './subtensor.mjs';
import { simulateDtaoStake } from './dtao.mjs';
import { auditYumaConsensus } from './yuma.mjs';

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_SERVER_INFO = {
  name: 'taoscope-studio-mcp',
  version: '1.0.0',
  description: 'Bittensor Subtensor RPC, dTAO AMM, and Yuma Consensus developer diagnostics MCP server.'
};

export const MCP_TOOLS = [
  {
    name: 'subtensor_rpc_status',
    description: 'Fetch live Bittensor Subtensor Substrate JSON-RPC telemetry (block number, finalized hash, runtime specVersion, peers, latency) from Finney Mainnet and/or Testnet.',
    inputSchema: {
      type: 'object',
      properties: {
        network: {
          type: 'string',
          enum: ['mainnet', 'testnet', 'both'],
          description: 'Target Subtensor network (defaults to "both").'
        },
        offline: {
          type: 'boolean',
          description: 'Use deterministic offline Finney snapshot instead of live RPC.'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'simulate_dtao_stake',
    description: 'Simulate a Bittensor Dynamic TAO (dTAO) constant-product AMM stake or unstake trade (alpha_in * tao_in = k), slippage curve, moving-price EMA lag, 18/41/41 emission split, and btcli/Python SDK snippets.',
    inputSchema: {
      type: 'object',
      properties: {
        netuid: {
          type: 'integer',
          description: 'Bittensor subnet netuid (e.g. 64 for Chutes, 4 for Targon, 8 for Proprietary Trading, 1 for Apex).'
        },
        taoAmount: {
          type: 'number',
          description: 'Trade notional in TAO (defaults to 250).'
        },
        direction: {
          type: 'string',
          enum: ['stake', 'unstake'],
          description: 'Trade direction ("stake" buys Alpha with TAO; "unstake" sells Alpha for TAO).'
        },
        validatorTakePct: {
          type: 'number',
          description: 'Validator take percentage between 0 and 50 (defaults to 9).'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'audit_yuma_weights',
    description: 'Audit Bittensor Yuma Consensus validator weight matrices: u16 (0..65535) quantization, kappa consensus clipping, miner incentives, validator trust & dividends, stake HHI, and weight-copying attack detection.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['healthy', 'attack', 'whale'],
          description: 'Built-in subnet scenario preset.'
        },
        kappa: {
          type: 'number',
          description: 'Consensus quorum threshold kappa (default 0.5).'
        },
        bondAlpha: {
          type: 'number',
          description: 'Bond EMA smoothing factor alpha (default 0.1).'
        },
        validators: {
          type: 'array',
          description: 'Optional custom validator list [{ id, name, stake }].'
        },
        miners: {
          type: 'array',
          description: 'Optional custom miner list [{ id, name }].'
        },
        weights: {
          type: 'array',
          description: 'Optional custom V x M weight matrix.'
        }
      },
      additionalProperties: false
    }
  }
];

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function jsonRpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id: id ?? null, error: err };
}

export async function handleMcpRequest(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return jsonRpcError(null, -32600, 'Invalid Request: expected JSON-RPC 2.0 object');
  }
  const { jsonrpc, id, method, params = {} } = payload;
  if (jsonrpc !== '2.0' || typeof method !== 'string') {
    return jsonRpcError(id, -32600, 'Invalid Request: jsonrpc must be "2.0" and method must be a string');
  }

  try {
    if (method === 'initialize') {
      return jsonRpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false }
        },
        serverInfo: MCP_SERVER_INFO
      });
    }

    if (method === 'notifications/initialized') {
      return jsonRpcResult(id, { acknowledged: true });
    }

    if (method === 'ping') {
      return jsonRpcResult(id, { pong: true, timestamp: new Date().toISOString() });
    }

    if (method === 'tools/list') {
      return jsonRpcResult(id, { tools: MCP_TOOLS });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};

      if (!toolName || typeof toolName !== 'string') {
        return jsonRpcError(id, -32602, 'Invalid params: "name" is required for tools/call');
      }

      let data;
      if (toolName === 'subtensor_rpc_status') {
        const net = args.network || 'both';
        const opts = { offline: Boolean(args.offline) };
        data = net === 'both'
          ? await getLiveSubtensorTelemetry(opts)
          : await getNetworkStatus(net, opts);
      } else if (toolName === 'simulate_dtao_stake') {
        data = simulateDtaoStake(args);
      } else if (toolName === 'audit_yuma_weights') {
        data = auditYumaConsensus(args);
      } else {
        return jsonRpcError(id, -32602, `Unknown MCP tool "${toolName}"`);
      }

      return jsonRpcResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(data, null, 2)
          }
        ],
        structuredContent: data,
        isError: false
      });
    }

    return jsonRpcError(id, -32601, `Method not found: "${method}"`);
  } catch (err) {
    return jsonRpcError(id, -32000, err instanceof Error ? err.message : String(err));
  }
}
