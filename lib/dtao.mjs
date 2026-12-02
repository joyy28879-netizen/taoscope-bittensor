// Exact Bittensor Dynamic TAO (dTAO) Constant-Product Subnet AMM & Emission Engine
// Models alpha_in * tao_in = k, slippage curve, moving-price EMA lag,
// Bittensor's 18% Owner / 41% Validator / 41% Miner emission split, and copyable SDK snippets.

export const EMISSION_SPLIT = {
  owner: 0.18,
  validator: 0.41,
  miner: 0.41
};

export const BLOCKS_PER_DAY = 7200; // 12s Bittensor block time
export const DAILY_NETWORK_TAO_ISSUANCE = 7200; // 1 TAO/block pre-halving baseline (scaled by moving price)
export const CURVE_TAO_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2000, 3500, 5000];

export const FLAGSHIP_SUBNETS = [
  {
    netuid: 64,
    name: 'Chutes',
    symbol: 'α64',
    category: 'Serverless AI Compute',
    taoIn: 48200,
    alphaIn: 618000,
    alphaOut: 1420000,
    movingPrice: 0.0752,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Serverless GPU inference and container orchestration across Bittensor miners.'
  },
  {
    netuid: 4,
    name: 'Targon',
    symbol: 'α4',
    category: 'Verifiable Inference',
    taoIn: 36400,
    alphaIn: 520000,
    alphaOut: 1185000,
    movingPrice: 0.0681,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Fast verifiable LLM inference and confidential compute routing.'
  },
  {
    netuid: 8,
    name: 'Proprietary Trading',
    symbol: 'α8',
    category: 'Quantitative Finance',
    taoIn: 41800,
    alphaIn: 643000,
    alphaOut: 1360000,
    movingPrice: 0.0638,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Taoshi multi-asset trading signals with Sharpe/drawdown scoring.'
  },
  {
    netuid: 1,
    name: 'Apex',
    symbol: 'α1',
    category: 'Text Reasoning',
    taoIn: 31500,
    alphaIn: 630000,
    alphaOut: 1290000,
    movingPrice: 0.0491,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Macrocosmos multi-step text prompting, synthesis, and reasoning.'
  },
  {
    netuid: 9,
    name: 'Pretrain',
    symbol: 'α9',
    category: 'Model Pretraining',
    taoIn: 27900,
    alphaIn: 594000,
    alphaOut: 1140000,
    movingPrice: 0.0462,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Decentralized foundation model pretraining benchmarked on held-out loss.'
  },
  {
    netuid: 19,
    name: 'Nineteen',
    symbol: 'α19',
    category: 'Multimodal Inference',
    taoIn: 24600,
    alphaIn: 572000,
    alphaOut: 1095000,
    movingPrice: 0.0424,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Low-latency text and image inference marketplace.'
  },
  {
    netuid: 56,
    name: 'Gradients',
    symbol: 'α56',
    category: 'Auto Fine-Tuning',
    taoIn: 29400,
    alphaIn: 544000,
    alphaOut: 980000,
    movingPrice: 0.0528,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Automated LoRA & full-parameter LLM/image fine-tuning jobs.'
  },
  {
    netuid: 13,
    name: 'Data Universe',
    symbol: 'α13',
    category: 'Decentralized Data',
    taoIn: 21200,
    alphaIn: 605000,
    alphaOut: 1220000,
    movingPrice: 0.0345,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Continuous decentralized scraping and verified dataset indexing.'
  },
  {
    netuid: 51,
    name: 'Celium',
    symbol: 'α51',
    category: 'GPU Compute',
    taoIn: 19800,
    alphaIn: 510000,
    alphaOut: 890000,
    movingPrice: 0.0381,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Decentralized bare-metal GPU pod rental and hardware verification.'
  },
  {
    netuid: 34,
    name: 'BitMind',
    symbol: 'α34',
    category: 'AI Media Verification',
    taoIn: 15600,
    alphaIn: 488000,
    alphaOut: 840000,
    movingPrice: 0.0314,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'Deepfake, synthetic image, and generative video authenticity detection.'
  }
];

function roundTo(val, decimals = 6) {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function getSubnetsDirectory() {
  const sumMovingPrice = FLAGSHIP_SUBNETS.reduce((acc, s) => acc + s.movingPrice, 0);
  return FLAGSHIP_SUBNETS.map((s) => {
    const spotPrice = s.taoIn / s.alphaIn;
    const k = s.taoIn * s.alphaIn;
    const emissionShare = s.movingPrice / sumMovingPrice;
    const dailyTaoEmission = DAILY_NETWORK_TAO_ISSUANCE * emissionShare;
    const dailyAlphaEmission = BLOCKS_PER_DAY; // 1.0 Alpha/block injected per active subnet
    const emaLagPct = ((spotPrice - s.movingPrice) / s.movingPrice) * 100;
    return {
      ...s,
      spotPrice: roundTo(spotPrice, 6),
      kInvariant: Math.round(k),
      tvlTao: roundTo(s.taoIn * 2, 2),
      emissionSharePct: roundTo(emissionShare * 100, 2),
      dailyTaoEmission: roundTo(dailyTaoEmission, 2),
      dailyAlphaEmission,
      emaLagPct: roundTo(emaLagPct, 2)
    };
  });
}

export function getSubnetByNetuid(netuid) {
  const id = Number(netuid);
  return FLAGSHIP_SUBNETS.find((s) => s.netuid === id) || null;
}

export function computeAmmSwap({ taoIn, alphaIn, amount, direction = 'stake' }) {
  if (!(taoIn > 0) || !(alphaIn > 0)) {
    throw new Error('Pool reserves taoIn and alphaIn must be positive numbers.');
  }
  if (!(amount > 0)) {
    throw new Error('Trade amount must be a positive number.');
  }
  const dir = direction === 'unstake' ? 'unstake' : 'stake';
  const kBefore = taoIn * alphaIn;
  const spotPriceBefore = taoIn / alphaIn; // TAO per Alpha

  if (dir === 'stake') {
    const taoInAfter = taoIn + amount;
    const alphaInAfter = kBefore / taoInAfter;
    const alphaOut = alphaIn - alphaInAfter;
    const effectivePrice = amount / alphaOut; // TAO per Alpha paid
    const spotPriceAfter = taoInAfter / alphaInAfter;
    const slippageBps = ((effectivePrice - spotPriceBefore) / spotPriceBefore) * 10000;
    const priceImpactBps = ((spotPriceAfter - spotPriceBefore) / spotPriceBefore) * 10000;
    const kAfter = taoInAfter * alphaInAfter;

    return {
      direction: 'stake',
      inputSymbol: 'TAO',
      outputSymbol: 'ALPHA',
      inputAmount: roundTo(amount, 6),
      outputAmount: roundTo(alphaOut, 6),
      spotPriceBefore: roundTo(spotPriceBefore, 6),
      effectivePrice: roundTo(effectivePrice, 6),
      spotPriceAfter: roundTo(spotPriceAfter, 6),
      slippageBps: roundTo(slippageBps, 2),
      slippagePct: roundTo(slippageBps / 100, 4),
      priceImpactBps: roundTo(priceImpactBps, 2),
      priceImpactPct: roundTo(priceImpactBps / 100, 4),
      poolBefore: { taoIn: roundTo(taoIn, 4), alphaIn: roundTo(alphaIn, 4), k: kBefore },
      poolAfter: { taoIn: roundTo(taoInAfter, 4), alphaIn: roundTo(alphaInAfter, 4), k: kAfter },
      invariantDeltaRel: Math.abs(kAfter - kBefore) / kBefore
    };
  }

  // Unstake: sell `amount` of Alpha back into pool for TAO
  const alphaInAfter = alphaIn + amount;
  const taoInAfter = kBefore / alphaInAfter;
  const taoOut = taoIn - taoInAfter;
  const effectivePrice = taoOut / amount; // TAO per Alpha received
  const spotPriceAfter = taoInAfter / alphaInAfter;
  const slippageBps = ((spotPriceBefore - effectivePrice) / spotPriceBefore) * 10000;
  const priceImpactBps = ((spotPriceBefore - spotPriceAfter) / spotPriceBefore) * 10000;
  const kAfter = taoInAfter * alphaInAfter;

  return {
    direction: 'unstake',
    inputSymbol: 'ALPHA',
    outputSymbol: 'TAO',
    inputAmount: roundTo(amount, 6),
    outputAmount: roundTo(taoOut, 6),
    spotPriceBefore: roundTo(spotPriceBefore, 6),
    effectivePrice: roundTo(effectivePrice, 6),
    spotPriceAfter: roundTo(spotPriceAfter, 6),
    slippageBps: roundTo(slippageBps, 2),
    slippagePct: roundTo(slippageBps / 100, 4),
    priceImpactBps: roundTo(priceImpactBps, 2),
    priceImpactPct: roundTo(priceImpactBps / 100, 4),
    poolBefore: { taoIn: roundTo(taoIn, 4), alphaIn: roundTo(alphaIn, 4), k: kBefore },
    poolAfter: { taoIn: roundTo(taoInAfter, 4), alphaIn: roundTo(alphaInAfter, 4), k: kAfter },
    invariantDeltaRel: Math.abs(kAfter - kBefore) / kBefore
  };
}

export function simulateDtaoStake(params = {}) {
  const requestedNetuid = params.netuid !== undefined ? Number(params.netuid) : 64;
  const baseSubnet = getSubnetByNetuid(requestedNetuid) || {
    netuid: Number.isFinite(requestedNetuid) && requestedNetuid > 0 ? requestedNetuid : 99,
    name: params.customName || `Custom SN${requestedNetuid || 99}`,
    symbol: `α${requestedNetuid || 99}`,
    category: 'Custom Subnet Simulator',
    taoIn: 25000,
    alphaIn: 500000,
    alphaOut: 1000000,
    movingPrice: 0.048,
    tempo: 360,
    validators: 64,
    miners: 192,
    ownerTakePct: 18,
    description: 'User-configured custom Bittensor dTAO subnet reserve simulation.'
  };

  const taoIn = params.taoIn !== undefined && Number(params.taoIn) > 0 ? Number(params.taoIn) : baseSubnet.taoIn;
  const alphaIn = params.alphaIn !== undefined && Number(params.alphaIn) > 0 ? Number(params.alphaIn) : baseSubnet.alphaIn;
  const alphaOut = params.alphaOut !== undefined && Number(params.alphaOut) > 0 ? Number(params.alphaOut) : baseSubnet.alphaOut;
  const direction = params.direction === 'unstake' ? 'unstake' : 'stake';
  const amount = params.amount !== undefined
    ? Number(params.amount)
    : params.taoAmount !== undefined
      ? Number(params.taoAmount)
      : 250;
  const validatorTakePct = Math.min(50, Math.max(0, Number(params.validatorTakePct ?? 9)));

  const tradeAmount = direction === 'unstake' && params.taoAmount !== undefined && params.amount === undefined
    ? Number(params.taoAmount) / (taoIn / alphaIn)
    : amount;

  const swap = computeAmmSwap({ taoIn, alphaIn, amount: tradeAmount, direction });

  // Slippage & effective price curve across 10..5,000 TAO (always measured in TAO notional)
  const curve = CURVE_TAO_STEPS.map((taoStep) => {
    const stepSwap = computeAmmSwap({ taoIn, alphaIn, amount: taoStep, direction: 'stake' });
    return {
      taoAmount: taoStep,
      alphaReceived: stepSwap.outputAmount,
      effectivePrice: stepSwap.effectivePrice,
      postSpotPrice: stepSwap.spotPriceAfter,
      slippageBps: stepSwap.slippageBps,
      priceImpactBps: stepSwap.priceImpactBps
    };
  });

  // Moving-price EMA lag simulation (Bittensor moving_alpha = 0.0003 per block over 1 tempo = 360 blocks)
  const movingAlphaPerBlock = 0.0003;
  const tempoBlocks = baseSubnet.tempo || 360;
  const effectiveTempoFactor = 1 - (1 - movingAlphaPerBlock) ** tempoBlocks; // ~10.24% convergence per tempo
  const movingPriceBefore = params.taoIn || params.alphaIn
    ? roundTo((taoIn / alphaIn) * 0.97, 6)
    : baseSubnet.movingPrice;
  const movingPriceAfter1Tempo = movingPriceBefore + effectiveTempoFactor * (swap.spotPriceAfter - movingPriceBefore);
  const emaLagBps = ((swap.spotPriceAfter - movingPriceAfter1Tempo) / movingPriceAfter1Tempo) * 10000;

  // Network emission share & Bittensor 18% Owner / 41% Validator / 41% Miner breakdown
  const otherMovingPrices = FLAGSHIP_SUBNETS
    .filter((s) => s.netuid !== baseSubnet.netuid)
    .reduce((acc, s) => acc + s.movingPrice, 0);
  const emissionShare = movingPriceBefore / (otherMovingPrices + movingPriceBefore);
  const dailyTaoInjection = DAILY_NETWORK_TAO_ISSUANCE * emissionShare;
  const dailyAlphaTotal = BLOCKS_PER_DAY; // 7,200 Alpha/day subnet issuance baseline

  const emissions = {
    splitRatio: {
      ownerPct: roundTo(EMISSION_SPLIT.owner * 100, 2),
      validatorPct: roundTo(EMISSION_SPLIT.validator * 100, 2),
      minerPct: roundTo(EMISSION_SPLIT.miner * 100, 2)
    },
    emissionSharePct: roundTo(emissionShare * 100, 2),
    dailyTaoInjection: roundTo(dailyTaoInjection, 2),
    dailyAlphaTotal,
    dailyAlphaBreakdown: {
      owner: roundTo(dailyAlphaTotal * EMISSION_SPLIT.owner, 2),
      validator: roundTo(dailyAlphaTotal * EMISSION_SPLIT.validator, 2),
      miner: roundTo(dailyAlphaTotal * EMISSION_SPLIT.miner, 2)
    },
    dailyTaoValueBreakdown: {
      owner: roundTo(dailyAlphaTotal * EMISSION_SPLIT.owner * swap.spotPriceAfter, 2),
      validator: roundTo(dailyAlphaTotal * EMISSION_SPLIT.validator * swap.spotPriceAfter, 2),
      miner: roundTo(dailyAlphaTotal * EMISSION_SPLIT.miner * swap.spotPriceAfter, 2)
    }
  };

  // APY sensitivity for a staker holding `stakedAlpha` in the subnet's alphaOut validator stake pool
  const stakedAlpha = direction === 'stake' ? swap.outputAmount : tradeAmount;
  const totalStakedAlpha = alphaOut + (direction === 'stake' ? stakedAlpha : 0);
  const stakerPoolShare = totalStakedAlpha > 0 ? stakedAlpha / totalStakedAlpha : 0;
  const dailyValidatorAlpha = dailyAlphaTotal * EMISSION_SPLIT.validator;
  const netStakerFactor = 1 - validatorTakePct / 100;
  const dailyStakerAlpha = dailyValidatorAlpha * stakerPoolShare * netStakerFactor;
  const baseAnnualAlphaYieldPct = stakedAlpha > 0 ? (dailyStakerAlpha * 365 / stakedAlpha) * 100 : 0;

  const apySensitivity = [
    { scenario: 'Alpha -25% vs TAO', priceMultiplier: 0.75, takePct: validatorTakePct },
    { scenario: 'Flat Alpha/TAO (Base)', priceMultiplier: 1.0, takePct: validatorTakePct },
    { scenario: 'Alpha +25% vs TAO', priceMultiplier: 1.25, takePct: validatorTakePct },
    { scenario: '0% Take Validator', priceMultiplier: 1.0, takePct: 0 },
    { scenario: '18% Take Validator', priceMultiplier: 1.0, takePct: 18 }
  ].map((row) => {
    const takeFactor = 1 - row.takePct / 100;
    const annualAlphaPct = stakedAlpha > 0
      ? ((dailyValidatorAlpha * stakerPoolShare * takeFactor * 365) / stakedAlpha) * 100
      : 0;
    const taoDenominatedRoiPct = ((1 + annualAlphaPct / 100) * row.priceMultiplier - 1) * 100;
    return {
      scenario: row.scenario,
      takePct: row.takePct,
      alphaApyPct: roundTo(annualAlphaPct, 2),
      taoRoiPct: roundTo(taoDenominatedRoiPct, 2),
      projectedDailyAlpha: roundTo(dailyValidatorAlpha * stakerPoolShare * takeFactor, 4)
    };
  });

  const snippets = generateDtaoSnippets({
    netuid: baseSubnet.netuid,
    direction,
    amount: roundTo(tradeAmount, 4),
    taoAmount: direction === 'stake' ? roundTo(tradeAmount, 4) : roundTo(swap.outputAmount, 4),
    symbol: baseSubnet.symbol
  });

  return {
    subnet: {
      ...baseSubnet,
      taoIn,
      alphaIn,
      alphaOut
    },
    swap,
    movingPrice: {
      before: roundTo(movingPriceBefore, 6),
      afterOneTempo: roundTo(movingPriceAfter1Tempo, 6),
      tempoBlocks,
      emaConvergencePct: roundTo(effectiveTempoFactor * 100, 2),
      emaLagBps: roundTo(emaLagBps, 2)
    },
    emissions,
    stakingProjection: {
      validatorTakePct,
      stakedAlpha: roundTo(stakedAlpha, 4),
      dailyStakerAlpha: roundTo(dailyStakerAlpha, 4),
      annualAlphaApyPct: roundTo(baseAnnualAlphaYieldPct, 2),
      apySensitivity
    },
    curve,
    snippets
  };
}

export function generateDtaoSnippets({ netuid, direction = 'stake', amount = 250, taoAmount = 250, symbol = 'α64' }) {
  const btcli = direction === 'stake'
    ? `btcli stake add \\\n  --netuid ${netuid} \\\n  --amount ${taoAmount} \\\n  --wallet.name default \\\n  --wallet.hotkey default \\\n  --subtensor.network finney`
    : `btcli stake remove \\\n  --netuid ${netuid} \\\n  --amount ${amount} \\\n  --wallet.name default \\\n  --wallet.hotkey default \\\n  --subtensor.network finney`;

  const pythonSdk = direction === 'stake'
    ? `import bittensor as bt\n\nsubtensor = bt.Subtensor(network="finney")\nwallet = bt.Wallet(name="default", hotkey="default")\n\nsubnet = subtensor.subnet(netuid=${netuid})\nprint(f"SN${netuid} (${symbol}) spot price: {subnet.price} TAO")\n\nok = subtensor.add_stake(\n    wallet=wallet,\n    hotkey_ss58=wallet.hotkey.ss58_address,\n    netuid=${netuid},\n    amount=bt.Balance.from_tao(${taoAmount}),\n    safe_staking=True,\n    rate_tolerance=0.02,\n)\nprint("Stake submitted:", ok)`
    : `import bittensor as bt\n\nsubtensor = bt.Subtensor(network="finney")\nwallet = bt.Wallet(name="default", hotkey="default")\n\nok = subtensor.unstake(\n    wallet=wallet,\n    hotkey_ss58=wallet.hotkey.ss58_address,\n    netuid=${netuid},\n    amount=bt.Balance.from_tao(${amount}),\n    safe_staking=True,\n    rate_tolerance=0.02,\n)\nprint("Unstake submitted:", ok)`;

  const curlRpc = `curl -sS -X POST https://entrypoint-finney.opentensor.ai:443 \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"chain_getHeader","params":[]}'`;

  return { btcli, pythonSdk, curlRpc };
}
