// Bittensor Yuma Consensus Weight-Setting, u16 Quantization & Kappa Clipping Auditor
// Computes u16 (0..65535) weights, stake-weighted consensus threshold C_j (kappa=0.5),
// clipped weights, miner incentives I_j (sum = 1.0), validator trust T_i, bond EMA,
// validator dividends D_i, HHI concentration, and weight-copying detection.

export const U16_MAX = 65535;
export const DEFAULT_KAPPA = 0.5;
export const DEFAULT_BOND_ALPHA = 0.1;

export const YUMA_PRESETS = {
  healthy: {
    id: 'healthy',
    name: 'Healthy Competitive Subnet',
    summary: 'Well-distributed validator stakes with independent miner evaluations, minimal clipping, and zero weight copying.',
    kappa: 0.5,
    bondAlpha: 0.1,
    validators: [
      { id: 'v0', name: 'OpenTensor', stake: 22000 },
      { id: 'v1', name: 'Taostats', stake: 19500 },
      { id: 'v2', name: 'RoundTable21', stake: 17000 },
      { id: 'v3', name: 'KrakenVal', stake: 15500 },
      { id: 'v4', name: 'Macrocosmos', stake: 14000 },
      { id: 'v5', name: 'CrucibleLabs', stake: 12000 }
    ],
    miners: [
      { id: 'm0', name: 'M0-ChuteGPU' },
      { id: 'm1', name: 'M1-TargonOpt' },
      { id: 'm2', name: 'M2-TensorLab' },
      { id: 'm3', name: 'M3-InferenceX' },
      { id: 'm4', name: 'M4-EdgeNode' },
      { id: 'm5', name: 'M5-QuantPool' }
    ],
    weights: [
      [0.34, 0.22, 0.16, 0.14, 0.09, 0.05],
      [0.24, 0.30, 0.20, 0.10, 0.11, 0.05],
      [0.28, 0.19, 0.25, 0.15, 0.07, 0.06],
      [0.22, 0.25, 0.15, 0.22, 0.11, 0.05],
      [0.31, 0.18, 0.22, 0.11, 0.12, 0.06],
      [0.25, 0.24, 0.18, 0.17, 0.08, 0.08]
    ]
  },
  attack: {
    id: 'attack',
    name: 'Weight-Copying Attack',
    summary: 'Three copycat validators clone the lead validator verbatim to free-ride on bond EMA while a sybil validator overweights a colluding miner.',
    kappa: 0.5,
    bondAlpha: 0.1,
    validators: [
      { id: 'v0', name: 'LeadHonest', stake: 24000 },
      { id: 'v1', name: 'Copier-Alpha', stake: 15000 },
      { id: 'v2', name: 'Copier-Beta', stake: 14000 },
      { id: 'v3', name: 'Copier-Gamma', stake: 12000 },
      { id: 'v4', name: 'Honest-Two', stake: 20000 },
      { id: 'v5', name: 'Sybil-Pumper', stake: 15000 }
    ],
    miners: [
      { id: 'm0', name: 'M0-TopMiner' },
      { id: 'm1', name: 'M1-CoreNode' },
      { id: 'm2', name: 'M2-FastServe' },
      { id: 'm3', name: 'M3-MidTier' },
      { id: 'm4', name: 'M4-LongTail' },
      { id: 'm5', name: 'M5-SybilMiner' }
    ],
    weights: [
      [0.38, 0.28, 0.18, 0.10, 0.05, 0.01],
      [0.38, 0.28, 0.18, 0.10, 0.05, 0.01],
      [0.38, 0.28, 0.18, 0.10, 0.05, 0.01],
      [0.38, 0.28, 0.18, 0.10, 0.05, 0.01],
      [0.30, 0.30, 0.20, 0.12, 0.06, 0.02],
      [0.04, 0.04, 0.03, 0.02, 0.02, 0.85]
    ]
  },
  whale: {
    id: 'whale',
    name: 'Dominant Whale Validator',
    summary: 'A single 58% stake whale exceeds the kappa=0.5 quorum alone, dictating consensus thresholds and heavily clipping independent validators.',
    kappa: 0.5,
    bondAlpha: 0.1,
    validators: [
      { id: 'v0', name: 'MegaWhale-58%', stake: 58000 },
      { id: 'v1', name: 'Indep-Val-1', stake: 11000 },
      { id: 'v2', name: 'Indep-Val-2', stake: 9500 },
      { id: 'v3', name: 'Indep-Val-3', stake: 8500 },
      { id: 'v4', name: 'Indep-Val-4', stake: 7000 },
      { id: 'v5', name: 'Indep-Val-5', stake: 6000 }
    ],
    miners: [
      { id: 'm0', name: 'M0-WhaleOwned' },
      { id: 'm1', name: 'M1-WhaleAlly' },
      { id: 'm2', name: 'M2-CommunityA' },
      { id: 'm3', name: 'M3-CommunityB' },
      { id: 'm4', name: 'M4-CommunityC' },
      { id: 'm5', name: 'M5-NewEntrant' }
    ],
    weights: [
      [0.55, 0.35, 0.04, 0.03, 0.02, 0.01],
      [0.12, 0.14, 0.28, 0.24, 0.14, 0.08],
      [0.10, 0.12, 0.30, 0.22, 0.16, 0.10],
      [0.14, 0.15, 0.26, 0.23, 0.13, 0.09],
      [0.11, 0.13, 0.27, 0.25, 0.15, 0.09],
      [0.09, 0.11, 0.31, 0.24, 0.15, 0.10]
    ]
  }
};

function roundTo(val, decimals = 6) {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function quantizeRowToU16(rawRow) {
  const cleaned = rawRow.map((v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0));
  const rowSum = cleaned.reduce((acc, v) => acc + v, 0);
  if (rowSum <= 0) {
    return {
      u16: cleaned.map(() => 0),
      normalized: cleaned.map(() => 0),
      maxQuantizationError: 0
    };
  }
  const exactNorm = cleaned.map((v) => v / rowSum);
  const u16 = exactNorm.map((v) => Math.min(U16_MAX, Math.max(0, Math.round(v * U16_MAX))));
  const u16Sum = u16.reduce((acc, v) => acc + v, 0);
  const normalized = u16Sum > 0 ? u16.map((v) => v / u16Sum) : cleaned.map(() => 0);
  let maxQuantizationError = 0;
  for (let i = 0; i < exactNorm.length; i++) {
    const err = Math.abs(exactNorm[i] - normalized[i]);
    if (err > maxQuantizationError) maxQuantizationError = err;
  }
  return { u16, normalized, maxQuantizationError };
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Stake-weighted upper-kappa consensus weight C_j for a single miner column
function computeConsensusWeight(columnWeights, stakeShares, kappa) {
  const entries = columnWeights.map((w, i) => ({ w, s: stakeShares[i] }));
  entries.sort((a, b) => b.w - a.w);
  let cumulativeStake = 0;
  for (const item of entries) {
    cumulativeStake += item.s;
    if (cumulativeStake >= kappa - 1e-12) {
      return item.w;
    }
  }
  return entries.length > 0 ? entries[entries.length - 1].w : 0;
}

export function getYumaPresetsSummary() {
  return Object.values(YUMA_PRESETS).map((p) => ({
    id: p.id,
    name: p.name,
    summary: p.summary,
    validatorCount: p.validators.length,
    minerCount: p.miners.length,
    kappa: p.kappa
  }));
}

export function auditYumaConsensus(input = {}) {
  const preset = input.preset && YUMA_PRESETS[input.preset] ? YUMA_PRESETS[input.preset] : null;
  const source = preset || YUMA_PRESETS.healthy;

  const validators = Array.isArray(input.validators) && input.validators.length > 0
    ? input.validators.map((v, idx) => ({
        id: v.id || `v${idx}`,
        name: v.name || `Validator-${idx}`,
        stake: Math.max(0, Number(v.stake ?? 0))
      }))
    : structuredClone(source.validators);

  const miners = Array.isArray(input.miners) && input.miners.length > 0
    ? input.miners.map((m, idx) => ({
        id: m.id || `m${idx}`,
        name: m.name || `Miner-${idx}`
      }))
    : structuredClone(source.miners);

  const rawWeights = Array.isArray(input.weights) && input.weights.length === validators.length
    ? input.weights.map((row) =>
        Array.from({ length: miners.length }, (_, j) => Math.max(0, Number(row?.[j] ?? 0)))
      )
    : structuredClone(source.weights);

  const kappa = Math.min(0.95, Math.max(0.05, Number(input.kappa ?? source.kappa ?? DEFAULT_KAPPA)));
  const bondAlpha = Math.min(1, Math.max(0.01, Number(input.bondAlpha ?? source.bondAlpha ?? DEFAULT_BOND_ALPHA)));

  const V = validators.length;
  const M = miners.length;
  const totalStake = validators.reduce((acc, v) => acc + v.stake, 0);
  if (totalStake <= 0) {
    throw new Error('Total validator stake must be greater than 0.');
  }

  const stakeShares = validators.map((v) => v.stake / totalStake);

  // 1. u16 Quantization & Row Normalization
  const quantized = rawWeights.map((row) => quantizeRowToU16(row));
  const u16Matrix = quantized.map((q) => q.u16);
  const W = quantized.map((q) => q.normalized);
  const maxQuantizationError = Math.max(...quantized.map((q) => q.maxQuantizationError));

  // 2. Consensus Weight C_j at quorum kappa
  const consensusWeights = Array.from({ length: M }, (_, j) => {
    const col = W.map((row) => row[j]);
    return computeConsensusWeight(col, stakeShares, kappa);
  });

  // 3. Clipped Weight Matrix W_bar[i][j] = min(W[i][j], C_j)
  const clippedMatrix = W.map((row) => row.map((w, j) => Math.min(w, consensusWeights[j])));
  const clippedDeltaMatrix = W.map((row, i) => row.map((w, j) => Math.max(0, w - clippedMatrix[i][j])));

  // 4. Miner Rank R_j and Normalized Incentive I_j (sum = 1.0)
  const ranks = Array.from({ length: M }, (_, j) => {
    let sum = 0;
    for (let i = 0; i < V; i++) {
      sum += stakeShares[i] * clippedMatrix[i][j];
    }
    return sum;
  });
  const totalRank = ranks.reduce((acc, r) => acc + r, 0);
  const incentives = totalRank > 0 ? ranks.map((r) => r / totalRank) : ranks.map(() => 1 / M);

  // 5. Validator Trust T_i & Clipping Loss
  const validatorTrust = W.map((row, i) => {
    const origSum = row.reduce((acc, v) => acc + v, 0);
    const clipSum = clippedMatrix[i].reduce((acc, v) => acc + v, 0);
    return origSum > 0 ? clipSum / origSum : 0;
  });
  const validatorClippingLoss = validatorTrust.map((t) => Math.max(0, 1 - t));
  const aggregateClippingLoss = stakeShares.reduce((acc, s, i) => acc + s * validatorClippingLoss[i], 0);

  // 6. Bond EMA simulation (starting from uniform stake-weighted prior if previousBonds omitted)
  const instantBonds = Array.from({ length: V }, () => Array(M).fill(0));
  for (let j = 0; j < M; j++) {
    let denom = 0;
    for (let i = 0; i < V; i++) {
      denom += stakeShares[i] * clippedMatrix[i][j];
    }
    for (let i = 0; i < V; i++) {
      instantBonds[i][j] = denom > 0 ? (stakeShares[i] * clippedMatrix[i][j]) / denom : stakeShares[i];
    }
  }

  const prevBonds = Array.isArray(input.previousBonds) && input.previousBonds.length === V
    ? input.previousBonds
    : Array.from({ length: V }, (_, i) => Array(M).fill(stakeShares[i]));

  const emaBonds = Array.from({ length: V }, (_, i) =>
    Array.from({ length: M }, (_, j) => bondAlpha * instantBonds[i][j] + (1 - bondAlpha) * (prevBonds[i]?.[j] ?? stakeShares[i]))
  );

  // Normalize EMA bonds per miner column
  for (let j = 0; j < M; j++) {
    let colSum = 0;
    for (let i = 0; i < V; i++) colSum += emaBonds[i][j];
    if (colSum > 0) {
      for (let i = 0; i < V; i++) emaBonds[i][j] /= colSum;
    }
  }

  // 7. Validator Dividends D_i (normalized so sum = 1.0)
  const rawDividends = Array.from({ length: V }, (_, i) => {
    let sum = 0;
    for (let j = 0; j < M; j++) {
      sum += emaBonds[i][j] * incentives[j];
    }
    return sum;
  });
  const totalDividends = rawDividends.reduce((acc, d) => acc + d, 0);
  const dividends = totalDividends > 0 ? rawDividends.map((d) => d / totalDividends) : stakeShares;

  // 8. Stake Concentration (HHI on 0..10000 scale)
  const stakeHhi = Math.round(stakeShares.reduce((acc, s) => acc + (s * 100) ** 2, 0));
  const maxStakeShare = Math.max(...stakeShares);
  const hhiGrade = stakeHhi > 3000 ? 'concentrated' : stakeHhi > 1800 ? 'moderate' : 'healthy';

  // 9. Weight-Copying Detection (near-identical vectors: cosine >= 0.9985 AND L1 <= 0.025)
  const copyingPairs = [];
  const copiedValidators = new Set();
  for (let i = 0; i < V; i++) {
    for (let k = i + 1; k < V; k++) {
      const sim = cosineSimilarity(W[i], W[k]);
      let l1 = 0;
      for (let j = 0; j < M; j++) l1 += Math.abs(W[i][j] - W[k][j]);
      if (sim >= 0.9985 && l1 <= 0.025) {
        copyingPairs.push({
          validatorA: validators[i].name,
          validatorB: validators[k].name,
          cosineSimilarity: roundTo(sim, 5),
          l1Distance: roundTo(l1, 5),
          combinedStakePct: roundTo((stakeShares[i] + stakeShares[k]) * 100, 2)
        });
        copiedValidators.add(validators[i].id);
        copiedValidators.add(validators[k].id);
      }
    }
  }

  // 10. Diagnostics & Health Score
  const diagnostics = [];
  let healthScore = 100;

  if (copyingPairs.length > 0) {
    healthScore -= Math.min(35, 18 + copyingPairs.length * 4);
    diagnostics.push({
      severity: 'critical',
      code: 'WEIGHT_COPYING_DETECTED',
      title: `Weight-copying cluster detected (${copyingPairs.length} near-identical pairs)`,
      detail: `${copiedValidators.size} validators submit near-identical weight vectors (cosine >= 0.9985, L1 <= 0.025), free-riding on bond EMA without running miner evaluations.`,
      recommendation: 'Enable Subtensor Commit-Reveal Weights v3 (Drand timelock) and tune liquid_alpha so pioneering validators earn steeper bond slopes.'
    });
  }

  if (maxStakeShare >= kappa) {
    healthScore -= 30;
    diagnostics.push({
      severity: 'critical',
      code: 'WHALE_QUORUM_CAPTURE',
      title: `Single validator controls ${(maxStakeShare * 100).toFixed(1)}% stake (>= kappa ${(kappa * 100).toFixed(0)}%)`,
      detail: 'One validator alone meets the Yuma consensus quorum and can dictate every miner threshold C_j, clipping independent validators.',
      recommendation: 'Increase delegation diversification incentives, cap single-hotkey dominance in subnet governance, and monitor HHI (< 1800 target).'
    });
  } else if (stakeHhi > 2500) {
    healthScore -= 15;
    diagnostics.push({
      severity: 'warning',
      code: 'ELEVATED_STAKE_HHI',
      title: `Elevated validator stake concentration (HHI ${stakeHhi})`,
      detail: 'Stake is moderately concentrated among top validators, raising collusion and quorum capture sensitivity.',
      recommendation: 'Encourage stake migration to mid-tier independent validators with competitive take rates.'
    });
  }

  const heavilyClipped = validators
    .map((v, i) => ({ name: v.name, lossPct: validatorClippingLoss[i] * 100 }))
    .filter((v) => v.lossPct >= 15);

  if (heavilyClipped.length > 0 || aggregateClippingLoss >= 0.12) {
    healthScore -= Math.min(25, Math.round(aggregateClippingLoss * 80) + heavilyClipped.length * 3);
    diagnostics.push({
      severity: aggregateClippingLoss >= 0.20 ? 'critical' : 'warning',
      code: 'HIGH_CLIPPING_LOSS',
      title: `${heavilyClipped.length} validator(s) losing >= 15% weight to Yuma clipping`,
      detail: `Aggregate stake-weighted clipping loss is ${(aggregateClippingLoss * 100).toFixed(2)}%. Affected: ${heavilyClipped.map((v) => `${v.name} (${v.lossPct.toFixed(1)}%)`).join(', ') || 'multiple'}.`,
      recommendation: 'Audit validator scoring determinism, benchmark prompt synchronization, and investigate outlier/sybil miner pumping.'
    });
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      severity: 'ok',
      code: 'CONSENSUS_HEALTHY',
      title: 'Yuma Consensus distribution is healthy',
      detail: `Low stake concentration (HHI ${stakeHhi}), low clipping loss (${(aggregateClippingLoss * 100).toFixed(2)}%), and independent validator weight vectors.`,
      recommendation: 'Maintain Commit-Reveal Weights hygiene and periodically test subnet tolerance against 15–20% sybil stake shifts.'
    });
  }

  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  return {
    presetId: preset ? preset.id : 'custom',
    presetName: preset ? preset.name : 'Custom Weight Matrix',
    params: {
      kappa,
      bondAlpha,
      u16Max: U16_MAX,
      validatorCount: V,
      minerCount: M
    },
    summary: {
      healthScore,
      stakeHhi,
      hhiGrade,
      maxStakeSharePct: roundTo(maxStakeShare * 100, 2),
      aggregateClippingLossPct: roundTo(aggregateClippingLoss * 100, 2),
      weightCopyingDetected: copyingPairs.length > 0,
      copyingPairCount: copyingPairs.length,
      incentiveSum: roundTo(incentives.reduce((a, b) => a + b, 0), 8),
      dividendSum: roundTo(dividends.reduce((a, b) => a + b, 0), 8),
      maxQuantizationError: roundTo(maxQuantizationError, 7)
    },
    validators: validators.map((v, i) => ({
      ...v,
      stakeSharePct: roundTo(stakeShares[i] * 100, 2),
      trust: roundTo(validatorTrust[i], 4),
      clippingLossPct: roundTo(validatorClippingLoss[i] * 100, 2),
      dividend: roundTo(dividends[i], 6),
      dividendPct: roundTo(dividends[i] * 100, 2),
      dividendVsStakeDeltaPct: roundTo((dividends[i] - stakeShares[i]) * 100, 2),
      isCopyingFlagged: copiedValidators.has(v.id)
    })),
    miners: miners.map((m, j) => ({
      ...m,
      consensusWeight: roundTo(consensusWeights[j], 6),
      rank: roundTo(ranks[j], 6),
      incentive: roundTo(incentives[j], 6),
      incentivePct: roundTo(incentives[j] * 100, 2)
    })),
    matrices: {
      raw: rawWeights.map((row) => row.map((v) => roundTo(v, 4))),
      u16: u16Matrix,
      normalized: W.map((row) => row.map((v) => roundTo(v, 6))),
      clipped: clippedMatrix.map((row) => row.map((v) => roundTo(v, 6))),
      clippedDelta: clippedDeltaMatrix.map((row) => row.map((v) => roundTo(v, 6))),
      emaBonds: emaBonds.map((row) => row.map((v) => roundTo(v, 6)))
    },
    copyingPairs,
    diagnostics
  };
}
