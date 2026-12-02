// TaoScope Studio Frontend — Zero-dependency ES2022 Interactive Bittensor Telemetry UI

const state = {
  activeTab: 'rpc',
  rpcTelemetry: null,
  subnets: [],
  dtao: {
    netuid: 64,
    direction: 'stake',
    taoAmount: 250,
    validatorTakePct: 9,
    customTaoIn: 25000,
    customAlphaIn: 500000,
    activeSnippet: 'btcli',
    lastResult: null
  },
  yuma: {
    preset: 'attack',
    kappa: 0.5,
    bondAlpha: 0.1,
    customMode: false,
    validators: [],
    miners: [],
    weights: [],
    lastAudit: null
  },
  lastRpcCurl: ''
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function shortHash(h) {
  if (!h || h.length < 18) return h || '--';
  return `${h.slice(0, 12)}...${h.slice(-8)}`;
}

function fmtNum(n, digits = 2) {
  if (!Number.isFinite(Number(n))) return '--';
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function setActiveTab(tab) {
  if (!['rpc', 'dtao', 'yuma'].includes(tab)) tab = 'rpc';
  state.activeTab = tab;
  $$('.tab-btn').forEach((btn) => {
    const isMatch = btn.dataset.tab === tab;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', String(isMatch));
  });
  $$('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tab}`);
  });
  const url = new URL(window.location.href);
  url.searchParams.set('tab', tab);
  window.history.replaceState({}, '', url.toString());
}

// ---------- TAB 1: SUBTENSOR LIVE RPC & SUBNETS ----------

function renderNetworkCard(prefix, data) {
  if (!data) return;
  const sourceEl = $(`#${prefix}-source`);
  const isLive = data.source === 'live';
  sourceEl.textContent = isLive ? `LIVE · ${data.latencyMs}ms` : `FALLBACK · ${data.latencyMs}ms`;
  sourceEl.classList.toggle('fallback', !isLive);

  $(`#${prefix}-block`).textContent = `#${Number(data.blockNumber).toLocaleString('en-US')}`;
  $(`#${prefix}-block-hex`).textContent = data.blockNumberHex || '0x0';
  $(`#${prefix}-spec`).textContent = `v${data.runtime?.specVersion ?? '--'}`;
  $(`#${prefix}-txver`).textContent = `${data.runtime?.specName || 'node-subtensor'} · tx v${data.runtime?.transactionVersion ?? '--'}`;
  $(`#${prefix}-peers`).textContent = String(data.health?.peers ?? '--');
  $(`#${prefix}-sync`).textContent = data.health?.isSyncing ? 'Syncing' : 'Synced · Healthy';
  $(`#${prefix}-latency`).textContent = `${data.latencyMs} ms`;

  const tempoPos = data.epochEstimate?.blockInTempo ?? 0;
  const tempoTotal = data.epochEstimate?.tempoBlocks ?? 360;
  $(`#${prefix}-tempo`).textContent = `Tempo ${tempoPos}/${tempoTotal}`;
  $(`#${prefix}-tempo-bar`).style.width = `${Math.round((tempoPos / tempoTotal) * 100)}%`;

  $(`#${prefix}-finalized`).textContent = shortHash(data.finalizedHead);
  $(`#${prefix}-stateroot`).textContent = shortHash(data.stateRoot);
}

async function loadRpcTelemetry(refresh = false) {
  const res = await fetch(`/api/rpc/live${refresh ? '?refresh=1' : ''}`);
  const data = await res.json();
  state.rpcTelemetry = data;

  const main = data.networks?.mainnet;
  const test = data.networks?.testnet;
  renderNetworkCard('mainnet', main);
  renderNetworkCard('testnet', test);

  const pill = $('#global-live-pill');
  const txt = $('#global-live-text');
  if (main?.source === 'live') {
    pill.classList.remove('fallback');
    txt.textContent = `Finney Live · #${Number(main.blockNumber).toLocaleString('en-US')} (${main.latencyMs}ms)`;
  } else {
    pill.classList.add('fallback');
    txt.textContent = `Finney Snapshot · #${Number(main?.blockNumber || 0).toLocaleString('en-US')}`;
  }
}

async function loadSubnetsDirectory() {
  const res = await fetch('/api/subnets');
  const data = await res.json();
  state.subnets = data.subnets || [];

  const tbody = $('#subnets-tbody');
  tbody.innerHTML = state.subnets
    .map((s) => {
      const lagClass = s.emaLagPct >= 0 ? 'accent-green' : 'accent-amber';
      const lagSign = s.emaLagPct >= 0 ? '+' : '';
      return `<tr>
        <td>
          <span class="subnet-pill">
            <span class="subnet-id">SN${s.netuid}</span>
            <span>${escapeHtml(s.name)}</span>
          </span>
        </td>
        <td class="small-muted">${escapeHtml(s.category)}</td>
        <td class="num">${s.spotPrice.toFixed(4)} τ</td>
        <td class="num">${Number(s.taoIn).toLocaleString('en-US')} τ</td>
        <td class="num accent-cyan">${s.emissionSharePct.toFixed(2)}%</td>
        <td class="num ${lagClass}">${lagSign}${s.emaLagPct.toFixed(2)}%</td>
        <td class="num"><button class="btn btn-ghost btn-sm sim-jump-btn" data-netuid="${s.netuid}">Simulate →</button></td>
      </tr>`;
    })
    .join('');

  $$('.sim-jump-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const netuid = Number(btn.dataset.netuid);
      state.dtao.netuid = netuid;
      $('#dtao-netuid').value = String(netuid);
      $('#custom-reserves-row').hidden = netuid !== 99;
      setActiveTab('dtao');
      runDtaoSimulation();
    });
  });
}

async function runRpcExplorer() {
  const network = $('#rpc-network-select').value;
  const method = $('#rpc-method-select').value;
  $('#rpc-explorer-meta').textContent = `Calling ${method}...`;

  const res = await fetch('/api/rpc/call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ network, method, params: [], bypassCache: true })
  });
  const data = await res.json();
  state.lastRpcCurl = data.curlSnippet || '';

  $('#rpc-explorer-meta').textContent = `${data.source?.toUpperCase() || 'OK'} · ${data.latencyMs ?? 0}ms · ${network}`;
  $('#rpc-explorer-output').textContent = JSON.stringify(
    {
      network: data.network,
      endpoint: data.endpoint,
      method: data.method,
      source: data.source,
      latencyMs: data.latencyMs,
      result: data.result
    },
    null,
    2
  );
  $('#rpc-curl-preview').textContent = state.lastRpcCurl.replace(/\s+\\\n\s+/g, ' ');
}

// ---------- TAB 2: dTAO POOL & EMISSION SIMULATOR ----------

function renderDtaoCurveSvg(sim) {
  const curve = sim.curve || [];
  const W = 580;
  const H = 228;
  const pad = { top: 20, right: 62, bottom: 34, left: 54 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxTao = Math.max(...curve.map((c) => c.taoAmount), 5000);
  const maxSlip = Math.max(...curve.map((c) => c.slippageBps), 100) * 1.1;
  const minPrice = Math.min(...curve.map((c) => c.effectivePrice), sim.swap.spotPriceBefore) * 0.98;
  const maxPrice = Math.max(...curve.map((c) => c.effectivePrice), sim.swap.spotPriceAfter) * 1.02;
  const priceSpan = Math.max(maxPrice - minPrice, 1e-6);

  const xScale = (tao) => pad.left + (tao / maxTao) * plotW;
  const ySlip = (bps) => pad.top + plotH - (bps / maxSlip) * plotH;
  const yPrice = (p) => pad.top + plotH - ((p - minPrice) / priceSpan) * plotH;

  const slipPoints = curve.map((c) => `${xScale(c.taoAmount).toFixed(1)},${ySlip(c.slippageBps).toFixed(1)}`).join(' ');
  const slipArea = `${xScale(curve[0].taoAmount).toFixed(1)},${(pad.top + plotH).toFixed(1)} ${slipPoints} ${xScale(curve[curve.length - 1].taoAmount).toFixed(1)},${(pad.top + plotH).toFixed(1)}`;
  const pricePoints = curve.map((c) => `${xScale(c.taoAmount).toFixed(1)},${yPrice(c.effectivePrice).toFixed(1)}`).join(' ');

  const currentTao = Math.min(maxTao, Math.max(10, state.dtao.taoAmount));
  const curX = xScale(currentTao);
  const curSlipY = ySlip(Math.min(maxSlip, sim.swap.slippageBps));

  const yTicks = [0, 0.25, 0.5, 0.75, 1.0];
  const gridLines = yTicks
    .map((t) => {
      const y = pad.top + plotH - t * plotH;
      const bpsLabel = Math.round(t * maxSlip);
      const pLabel = (minPrice + t * priceSpan).toFixed(4);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#1b283d" stroke-dasharray="3 3" />
        <text x="${pad.left - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#7d94b3" font-size="9.5" font-family="monospace">${bpsLabel}</text>
        <text x="${W - pad.right + 7}" y="${(y + 3).toFixed(1)}" text-anchor="start" fill="#f59e0b" font-size="9.5" font-family="monospace">${pLabel}</text>
      `;
    })
    .join('');

  const xTicks = [10, 1000, 2000, 3500, 5000]
    .map((tao) => {
      const x = xScale(tao);
      return `
        <line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${pad.top + plotH}" stroke="#142033" />
        <text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#8ca0bc" font-size="9.5" font-family="monospace">${tao.toLocaleString('en-US')} τ</text>
      `;
    })
    .join('');

  const dots = curve
    .map((c) => `<circle cx="${xScale(c.taoAmount).toFixed(1)}" cy="${ySlip(c.slippageBps).toFixed(1)}" r="2.6" fill="#2ee6d6" />`)
    .join('');

  $('#dtao-svg-wrap').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="dTAO Slippage and Effective Price Curve">
      <defs>
        <linearGradient id="slipGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2ee6d6" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#2ee6d6" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${xTicks}
      <polygon points="${slipArea}" fill="url(#slipGrad)" />
      <polyline points="${slipPoints}" fill="none" stroke="#2ee6d6" stroke-width="2.2" />
      <polyline points="${pricePoints}" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="5 3" />
      ${dots}
      <line x1="${curX.toFixed(1)}" y1="${pad.top}" x2="${curX.toFixed(1)}" y2="${pad.top + plotH}" stroke="#34d399" stroke-width="1.3" stroke-dasharray="3 2" />
      <circle cx="${curX.toFixed(1)}" cy="${curSlipY.toFixed(1)}" r="5.2" fill="#070b11" stroke="#34d399" stroke-width="2.4" />
      <rect x="${Math.min(curX + 8, W - pad.right - 132).toFixed(1)}" y="${Math.max(pad.top + 4, curSlipY - 24).toFixed(1)}" width="126" height="22" rx="4" fill="#0d1726" stroke="#34d399" stroke-width="1" />
      <text x="${(Math.min(curX + 8, W - pad.right - 132) + 6).toFixed(1)}" y="${(Math.max(pad.top + 4, curSlipY - 24) + 14).toFixed(1)}" fill="#e6eef8" font-size="9.5" font-family="monospace">${currentTao}τ → ${sim.swap.slippageBps.toFixed(1)} bps</text>
      <text x="${pad.left}" y="12" fill="#2ee6d6" font-size="9.5" font-family="monospace">Slippage (bps)</text>
      <text x="${W - pad.right}" y="12" text-anchor="end" fill="#f59e0b" font-size="9.5" font-family="monospace">Eff. Price (TAO/α)</text>
    </svg>
  `;
}

function renderDtaoResult(sim) {
  state.dtao.lastResult = sim;
  $('#dtao-subnet-heading').textContent = `SN${sim.subnet.netuid} ${sim.subnet.name} (${sim.subnet.symbol})`;
  $('#dtao-category-badge').textContent = sim.subnet.category;

  const isStake = sim.swap.direction === 'stake';
  $('#dtao-out-label').textContent = isStake ? `Alpha Received (${sim.subnet.symbol})` : 'TAO Returned';
  $('#dtao-out-val').textContent = isStake
    ? `${fmtNum(sim.swap.outputAmount, 2)} α`
    : `${fmtNum(sim.swap.outputAmount, 3)} τ`;
  $('#dtao-in-sub').textContent = `In: ${fmtNum(sim.swap.inputAmount, 2)} ${sim.swap.inputSymbol}`;

  $('#dtao-eff-price').textContent = `${sim.swap.effectivePrice.toFixed(5)} τ`;
  $('#dtao-spot-sub').textContent = `${sim.swap.spotPriceBefore.toFixed(4)} → ${sim.swap.spotPriceAfter.toFixed(4)} τ`;
  $('#dtao-slippage').textContent = `${sim.swap.slippageBps.toFixed(2)} bps`;
  $('#dtao-impact-sub').textContent = `Impact ${sim.swap.priceImpactBps.toFixed(1)} bps (${sim.swap.priceImpactPct.toFixed(2)}%)`;

  $('#dtao-ema-lag').textContent = `${sim.movingPrice.emaLagBps.toFixed(1)} bps`;
  $('#dtao-ema-sub').textContent = `${sim.movingPrice.before.toFixed(4)} → ${sim.movingPrice.afterOneTempo.toFixed(4)} τ`;

  renderDtaoCurveSvg(sim);

  // Emissions split 18/41/41
  const b = sim.emissions.dailyAlphaBreakdown;
  const v = sim.emissions.dailyTaoValueBreakdown;
  $('#dtao-daily-total').textContent = `${sim.emissions.dailyAlphaTotal.toLocaleString('en-US')} α/day · ${sim.emissions.emissionSharePct}% net share`;
  $('#dtao-split-stats').innerHTML = `
    <div class="split-stat-box">
      <span class="small-muted">Subnet Owner (18%)</span>
      <strong class="accent-amber">${fmtNum(b.owner, 0)} α/d · ${fmtNum(v.owner, 1)} τ</strong>
    </div>
    <div class="split-stat-box">
      <span class="small-muted">Validators (41%)</span>
      <strong class="accent-cyan">${fmtNum(b.validator, 0)} α/d · ${fmtNum(v.validator, 1)} τ</strong>
    </div>
    <div class="split-stat-box">
      <span class="small-muted">Miners (41%)</span>
      <strong class="accent-green">${fmtNum(b.miner, 0)} α/d · ${fmtNum(v.miner, 1)} τ</strong>
    </div>
  `;

  $('#dtao-apy-tbody').innerHTML = sim.stakingProjection.apySensitivity
    .map((row) => {
      const roiClass = row.taoRoiPct >= 0 ? 'accent-green' : 'accent-red';
      const sign = row.taoRoiPct >= 0 ? '+' : '';
      return `<tr>
        <td>${escapeHtml(row.scenario)}</td>
        <td class="num">${row.takePct}%</td>
        <td class="num accent-cyan">${row.alphaApyPct.toFixed(2)}%</td>
        <td class="num ${roiClass}">${sign}${row.taoRoiPct.toFixed(2)}%</td>
        <td class="num">${row.projectedDailyAlpha.toFixed(3)} α</td>
      </tr>`;
    })
    .join('');

  renderActiveSnippet();
}

function renderActiveSnippet() {
  const snippets = state.dtao.lastResult?.snippets;
  if (!snippets) return;
  $('#dtao-snippet-box').textContent = snippets[state.dtao.activeSnippet] || snippets.btcli;
}

async function runDtaoSimulation() {
  const payload = {
    netuid: state.dtao.netuid,
    direction: state.dtao.direction,
    taoAmount: state.dtao.taoAmount,
    validatorTakePct: state.dtao.validatorTakePct
  };
  if (state.dtao.netuid === 99) {
    payload.taoIn = state.dtao.customTaoIn;
    payload.alphaIn = state.dtao.customAlphaIn;
  }
  const res = await fetch('/api/dtao/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const sim = await res.json();
  renderDtaoResult(sim);
}

// ---------- TAB 3: YUMA CONSENSUS AUDITOR & MCP ----------

function renderYumaHeatmapSvg(audit) {
  const V = audit.validators.length;
  const M = audit.miners.length;
  const cellW = 78;
  const cellH = 26;
  const leftLabelW = 116;
  const rightMetaW = 114;
  const topPad = 42;
  const bottomPad = 24;
  const W = leftLabelW + M * cellW + rightMetaW;
  const H = topPad + V * cellH + bottomPad;

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Yuma Consensus Weight and Clipping Heatmap">`;

  // Header miner labels + consensus C_j
  audit.miners.forEach((m, j) => {
    const cx = leftLabelW + j * cellW + cellW / 2;
    svg += `<text x="${cx}" y="14" text-anchor="middle" fill="#e6eef8" font-size="9.5" font-weight="600" font-family="monospace">${escapeHtml(m.name.slice(0, 10))}</text>`;
    svg += `<text x="${cx}" y="28" text-anchor="middle" fill="#2ee6d6" font-size="8.6" font-family="monospace">C=${m.consensusWeight.toFixed(2)} · ${(m.incentive * 100).toFixed(0)}%</text>`;
  });

  svg += `<text x="${leftLabelW + M * cellW + 8}" y="14" fill="#8ca0bc" font-size="9.2" font-family="monospace">Trust T_i</text>`;
  svg += `<text x="${leftLabelW + M * cellW + 64}" y="14" fill="#34d399" font-size="9.2" font-family="monospace">Div D_i</text>`;

  // Rows
  audit.validators.forEach((v, i) => {
    const y = topPad + i * cellH;
    const nameColor = v.isCopyingFlagged ? '#fb7185' : '#cbd5e1';
    svg += `<text x="${leftLabelW - 8}" y="${y + 12}" text-anchor="end" fill="${nameColor}" font-size="9.6" font-weight="600" font-family="monospace">${escapeHtml(v.name.slice(0, 13))}</text>`;
    svg += `<text x="${leftLabelW - 8}" y="${y + 22}" text-anchor="end" fill="#627591" font-size="8.4" font-family="monospace">${v.stakeSharePct.toFixed(1)}% stake</text>`;

    for (let j = 0; j < M; j++) {
      const x = leftLabelW + j * cellW;
      const clipped = audit.matrices.clipped[i][j];
      const delta = audit.matrices.clippedDelta[i][j];
      const intensity = Math.min(1, clipped / 0.45);
      const isClipped = delta > 0.015;
      const fill = isClipped
        ? `rgba(251, 113, 133, ${(0.22 + Math.min(0.62, delta * 1.4)).toFixed(2)})`
        : `rgba(46, 230, 214, ${(0.08 + intensity * 0.56).toFixed(2)})`;
      const stroke = isClipped ? '#fb7185' : '#1b2c42';

      svg += `<rect x="${x + 2}" y="${y + 2}" width="${cellW - 4}" height="${cellH - 4}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${isClipped ? 1.2 : 0.8}" />`;
      svg += `<text x="${x + cellW / 2}" y="${y + 13}" text-anchor="middle" fill="#f1f5f9" font-size="9.4" font-family="monospace">${clipped.toFixed(2)}</text>`;
      if (isClipped) {
        svg += `<text x="${x + cellW / 2}" y="${y + 22}" text-anchor="middle" fill="#fecdd3" font-size="7.8" font-family="monospace">-${delta.toFixed(2)} clip</text>`;
      } else {
        svg += `<text x="${x + cellW / 2}" y="${y + 22}" text-anchor="middle" fill="#8fb3c9" font-size="7.6" font-family="monospace">u16:${audit.matrices.u16[i][j]}</text>`;
      }
    }

    const rx = leftLabelW + M * cellW;
    const trustColor = v.trust < 0.85 ? '#fb7185' : '#2ee6d6';
    svg += `<text x="${rx + 8}" y="${y + 16}" fill="${trustColor}" font-size="9.8" font-family="monospace">${v.trust.toFixed(3)}</text>`;
    svg += `<text x="${rx + 64}" y="${y + 16}" fill="#34d399" font-size="9.8" font-family="monospace">${v.dividendPct.toFixed(1)}%</text>`;
  });

  // Footer note
  svg += `<text x="${leftLabelW}" y="${H - 8}" fill="#6e85a3" font-size="8.8" font-family="monospace">u16 quantized (0..65535) · clipped W̄_ij = min(W_ij, C_j) · Σ I_j = ${audit.summary.incentiveSum.toFixed(4)} · Σ D_i = ${audit.summary.dividendSum.toFixed(4)}</text>`;
  svg += '</svg>';
  $('#yuma-svg-wrap').innerHTML = svg;
}

function renderYumaMatrixEditor(audit) {
  const table = $('#yuma-matrix-table');
  const headCells = audit.miners.map((m) => `<th class="num">${escapeHtml(m.name.slice(0, 9))}</th>`).join('');
  const bodyRows = audit.validators
    .map((v, i) => {
      const flag = v.isCopyingFlagged ? '<span class="flag-chip">COPY</span>' : '';
      const cells = audit.matrices.raw[i]
        .map(
          (val, j) => `<td class="num"><input class="cell-input weight-input" type="number" step="0.01" min="0" max="1" data-row="${i}" data-col="${j}" value="${Number(val).toFixed(2)}" /></td>`
        )
        .join('');
      return `<tr>
        <td><strong>${escapeHtml(v.name)}</strong>${flag}</td>
        <td class="num"><input class="cell-input stake-input" type="number" step="500" min="100" data-stake-row="${i}" value="${Math.round(v.stake)}" /></td>
        ${cells}
      </tr>`;
    })
    .join('');

  table.innerHTML = `
    <thead>
      <tr>
        <th>Validator</th>
        <th class="num">Stake (τ)</th>
        ${headCells}
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  `;

  let debounceTimer;
  const triggerCustomAudit = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      state.yuma.customMode = true;
      runYumaAudit();
    }, 180);
  };

  $$('.weight-input').forEach((inp) => {
    inp.addEventListener('input', () => {
      const r = Number(inp.dataset.row);
      const c = Number(inp.dataset.col);
      state.yuma.weights[r][c] = Math.max(0, Number(inp.value) || 0);
      triggerCustomAudit();
    });
  });

  $$('.stake-input').forEach((inp) => {
    inp.addEventListener('input', () => {
      const r = Number(inp.dataset.stakeRow);
      state.yuma.validators[r].stake = Math.max(100, Number(inp.value) || 100);
      triggerCustomAudit();
    });
  });
}

function renderYumaAudit(audit, rebuildEditor = true) {
  state.yuma.lastAudit = audit;
  state.yuma.validators = audit.validators.map((v) => ({ id: v.id, name: v.name, stake: v.stake }));
  state.yuma.miners = audit.miners.map((m) => ({ id: m.id, name: m.name }));
  state.yuma.weights = audit.matrices.raw.map((row) => [...row]);

  const s = audit.summary;
  const healthEl = $('#yuma-health');
  healthEl.textContent = `${s.healthScore}/100`;
  healthEl.className = `mono ${s.healthScore >= 80 ? 'accent-green' : s.healthScore >= 55 ? 'accent-amber' : 'accent-red'}`;

  const hhiEl = $('#yuma-hhi');
  hhiEl.textContent = `${s.stakeHhi} (${s.hhiGrade})`;
  hhiEl.className = `mono ${s.hhiGrade === 'healthy' ? 'accent-green' : s.hhiGrade === 'moderate' ? 'accent-amber' : 'accent-red'}`;

  const clipEl = $('#yuma-cliploss');
  clipEl.textContent = `${s.aggregateClippingLossPct.toFixed(2)}%`;
  clipEl.className = `mono ${s.aggregateClippingLossPct < 10 ? 'accent-green' : 'accent-amber'}`;

  const copyEl = $('#yuma-copying');
  copyEl.textContent = s.weightCopyingDetected ? `${s.copyingPairCount} PAIRS` : 'NONE';
  copyEl.className = `mono ${s.weightCopyingDetected ? 'accent-red' : 'accent-green'}`;

  $('#yuma-incentive-sum').textContent = `Σ I_j = ${s.incentiveSum.toFixed(4)} · max err ${s.maxQuantizationError.toExponential(1)}`;

  renderYumaHeatmapSvg(audit);

  $('#yuma-diagnostics-list').innerHTML = audit.diagnostics
    .map(
      (d) => `<div class="diag-item ${escapeHtml(d.severity)}">
        <div class="diag-title">[${escapeHtml(d.severity.toUpperCase())}] ${escapeHtml(d.title)}</div>
        <div class="diag-detail">${escapeHtml(d.detail)}</div>
        <div class="diag-rec">→ ${escapeHtml(d.recommendation)}</div>
      </div>`
    )
    .join('');

  if (rebuildEditor) {
    renderYumaMatrixEditor(audit);
  }
}

async function runYumaAudit(rebuildEditor = false) {
  const body = state.yuma.customMode
    ? {
        validators: state.yuma.validators,
        miners: state.yuma.miners,
        weights: state.yuma.weights,
        kappa: state.yuma.kappa,
        bondAlpha: state.yuma.bondAlpha
      }
    : {
        preset: state.yuma.preset,
        kappa: state.yuma.kappa,
        bondAlpha: state.yuma.bondAlpha
      };

  const res = await fetch('/api/yuma/audit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  renderYumaAudit(data.audit, rebuildEditor);
}

// ---------- MCP TESTER ----------

async function runMcpTest() {
  const action = $('#mcp-action-select').value;
  let payload;
  if (action === 'initialize') {
    payload = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'taoscope-ui', version: '1.0.0' } } };
  } else if (action === 'tools/list') {
    payload = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };
  } else if (action === 'call:audit_yuma_weights') {
    payload = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'audit_yuma_weights', arguments: { preset: state.yuma.preset, kappa: state.yuma.kappa } } };
  } else if (action === 'call:simulate_dtao_stake') {
    payload = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'simulate_dtao_stake', arguments: { netuid: 64, taoAmount: 250, direction: 'stake' } } };
  } else {
    payload = { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'subtensor_rpc_status', arguments: { network: 'mainnet' } } };
  }

  $('#mcp-output').textContent = 'Sending JSON-RPC 2.0 request to POST /api/mcp...';
  const res = await fetch('/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  const compact = json.result?.structuredContent
    ? {
        jsonrpc: json.jsonrpc,
        id: json.id,
        tool: payload.params.name,
        summary: json.result.structuredContent.summary || json.result.structuredContent.swap || {
          network: json.result.structuredContent.name,
          blockNumber: json.result.structuredContent.blockNumber,
          specVersion: json.result.structuredContent.runtime?.specVersion,
          source: json.result.structuredContent.source
        }
      }
    : json;
  $('#mcp-output').textContent = JSON.stringify(compact, null, 2);
}

// ---------- WIRING & INIT ----------

function wireEvents() {
  $$('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  $('#btn-refresh-all').addEventListener('click', () => loadRpcTelemetry(true));
  $('#btn-run-rpc').addEventListener('click', runRpcExplorer);
  $('#btn-copy-rpc-curl').addEventListener('click', async () => {
    if (state.lastRpcCurl && navigator.clipboard) {
      await navigator.clipboard.writeText(state.lastRpcCurl);
      $('#btn-copy-rpc-curl').textContent = 'Copied!';
      setTimeout(() => ($('#btn-copy-rpc-curl').textContent = 'Copy cURL'), 1200);
    }
  });

  // dTAO controls
  $('#dtao-netuid').addEventListener('change', (e) => {
    state.dtao.netuid = Number(e.target.value);
    $('#custom-reserves-row').hidden = state.dtao.netuid !== 99;
    runDtaoSimulation();
  });

  $$('#dtao-direction-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#dtao-direction-group .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.dtao.direction = btn.dataset.dir;
      runDtaoSimulation();
    });
  });

  const syncAmount = (val) => {
    state.dtao.taoAmount = Number(val);
    $('#dtao-amount-range').value = String(val);
    $('#dtao-amount-label').textContent = `${Number(val).toLocaleString('en-US')} TAO`;
    $$('.quick-pills .pill-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.tao) === Number(val)));
    runDtaoSimulation();
  };

  $('#dtao-amount-range').addEventListener('input', (e) => syncAmount(e.target.value));
  $$('.quick-pills .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => syncAmount(btn.dataset.tao));
  });

  $('#dtao-take-range').addEventListener('input', (e) => {
    state.dtao.validatorTakePct = Number(e.target.value);
    $('#dtao-take-label').textContent = `${state.dtao.validatorTakePct}%`;
    runDtaoSimulation();
  });

  $('#dtao-custom-tao').addEventListener('input', (e) => {
    state.dtao.customTaoIn = Math.max(100, Number(e.target.value) || 25000);
    runDtaoSimulation();
  });
  $('#dtao-custom-alpha').addEventListener('input', (e) => {
    state.dtao.customAlphaIn = Math.max(1000, Number(e.target.value) || 500000);
    runDtaoSimulation();
  });

  $$('.snippet-tabs .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.snippet-tabs .pill-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.dtao.activeSnippet = btn.dataset.snippet;
      renderActiveSnippet();
    });
  });

  $('#btn-copy-snippet').addEventListener('click', async () => {
    const text = $('#dtao-snippet-box').textContent;
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      $('#btn-copy-snippet').textContent = 'Copied!';
      setTimeout(() => ($('#btn-copy-snippet').textContent = 'Copy'), 1200);
    }
  });

  // Yuma controls
  $$('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.yuma.preset = btn.dataset.preset;
      state.yuma.customMode = false;
      runYumaAudit(true);
    });
  });

  $('#yuma-kappa-range').addEventListener('input', (e) => {
    state.yuma.kappa = Number(e.target.value);
    $('#yuma-kappa-label').textContent = state.yuma.kappa.toFixed(2);
    runYumaAudit(false);
  });

  $('#yuma-alpha-range').addEventListener('input', (e) => {
    state.yuma.bondAlpha = Number(e.target.value);
    $('#yuma-alpha-label').textContent = state.yuma.bondAlpha.toFixed(2);
    runYumaAudit(false);
  });

  $('#btn-reset-matrix').addEventListener('click', () => {
    state.yuma.customMode = false;
    runYumaAudit(true);
  });

  $('#btn-run-mcp').addEventListener('click', runMcpTest);
}

async function init() {
  wireEvents();
  const params = new URLSearchParams(window.location.search);
  const initialTab = params.get('tab') || 'rpc';
  const initialPreset = params.get('preset');
  if (initialPreset && ['healthy', 'attack', 'whale'].includes(initialPreset)) {
    state.yuma.preset = initialPreset;
    $$('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === initialPreset));
  }
  setActiveTab(initialTab);

  await Promise.all([
    loadRpcTelemetry(false),
    loadSubnetsDirectory(),
    runRpcExplorer(),
    runDtaoSimulation(),
    runYumaAudit(true),
    runMcpTest()
  ]);
}

init().catch((err) => {
  console.error('TaoScope Studio initialization error:', err);
});
