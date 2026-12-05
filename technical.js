/* NorthTrace 2.0 interactive fix replay stepper + SQL Server migration scanner */
(() => {
  const root = document.getElementById('replay-stepper');
  if (!root) return;

  const STEPS = [
    {
      gap: '+$4,235,846.97',
      isZero: false,
      open: '826',
      closedPct: 0,
      badge: 'Step 0 · Baseline',
      note: 'Before applying any fixes: ERP revenue is $86,762,206.65 (4,968 invoices) vs. reported BI revenue of $90,998,053.62 (4,822 rows). Click any step—or press Next fix—to watch deterministic code replay each fix on a copy of the BI extract.',
    },
    {
      gap: '+$902,105.35',
      isZero: false,
      open: '226',
      closedPct: 78.7,
      badge: 'Step 1 · −$3,333,741.62',
      note: 'fx_unconverted: Convert non-USD entity amounts at the period rate (CAD 0.7150) before aggregation; carry currency in the BI model grain.',
    },
    {
      gap: '+$324,663.21',
      isZero: false,
      open: '76',
      closedPct: 92.3,
      badge: 'Step 2 · −$577,442.14',
      note: 'filter_drift: Remove the document-type filter so credit memos net against revenue as they do in the ERP.',
    },
    {
      gap: '−$167,746.84',
      isZero: false,
      open: '56',
      closedPct: 96.0,
      badge: 'Step 3 · −$492,410.05',
      note: 'join_fanout: Make the offending join one-row-per-invoice (deduplicate the dimension or aggregate before joining). Clearing the fan-out exposes the $167.7k timing understatement underneath.',
    },
    {
      gap: '$0.00',
      isZero: true,
      open: '24',
      closedPct: 100,
      badge: 'Step 4 · +$167,746.84',
      note: 'period_cutoff: Assign the reporting period from the ERP local posting date (America/Chicago), not the UTC timestamp. Net dollar gap hits $0.00, while 24 offsetting key-mapping records remain open.',
    },
    {
      gap: '$0.00',
      isZero: true,
      open: '0',
      closedPct: 100,
      badge: 'Step 5 · 12 pairs resolved',
      note: 'mapping_fold: Correct the invoice key mapping so each ERP invoice keeps its own reporting key. Deterministic replay complete: $0.00 variance across 0 open discrepancy records.',
    },
  ];

  const buttons = Array.from(root.querySelectorAll('[data-replay-step]'));
  const gapEl = root.querySelector('[data-replay-gap]');
  const openEl = root.querySelector('[data-replay-open]');
  const pctEl = root.querySelector('[data-replay-pct]');
  const barEl = root.querySelector('[data-replay-bar]');
  const badgeEl = root.querySelector('[data-replay-badge]');
  const noteEl = root.querySelector('[data-replay-note]');
  const nextBtn = root.querySelector('[data-replay-next]');
  const resetBtn = root.querySelector('[data-replay-reset]');

  let current = 0;

  function renderStep(idx) {
    current = Math.max(0, Math.min(STEPS.length - 1, idx));
    const s = STEPS[current];
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', String(i === current));
      btn.setAttribute('data-done', String(i > 0 && i <= current));
    });
    gapEl.textContent = s.gap;
    gapEl.classList.toggle('is-zero', s.isZero);
    openEl.textContent = s.open;
    openEl.classList.toggle('is-zero', s.open === '0');
    pctEl.textContent = `${s.closedPct.toFixed(1)}%`;
    barEl.style.width = `${s.closedPct}%`;
    badgeEl.textContent = s.badge;
    noteEl.textContent = s.note;
    if (nextBtn) {
      nextBtn.textContent = current === STEPS.length - 1 ? 'Replay from start ↻' : `Next fix (${current + 1}/5) →`;
    }
  }

  buttons.forEach((btn, i) => btn.addEventListener('click', () => renderStep(i)));
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      renderStep(current === STEPS.length - 1 ? 0 : current + 1);
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', () => renderStep(0));
  }
  renderStep(0);
})();

/* Browser implementation for the two fixed, scanner-parsed Contoso SQL Server fixtures. */
function scanNorthTraceSample(sample, config) {
  const checks = config.rules.map(rule => ({ ...rule, regex: new RegExp(rule.pattern, 'gi') }));
  const types = new RegExp('\\b(' + Object.keys(config.types).join('|') + ')\\b', 'gi');
  const objects = sample.objects.map(({ type, name, body, depends_on }) => {
    const lines = body.split('\n').length;
    let score = config.base[type];
    const risk_flags = {}, type_risks = {};
    if (type === 'TABLE') {
      for (const match of body.match(types) || []) {
        const key = match.toLowerCase();
        type_risks[key] = (type_risks[key] || 0) + 1;
      }
      score += 3 * Object.keys(type_risks).length;
      if (/\bAS\s*\(/i.test(body)) { type_risks.computed_columns = 1; score++; }
    } else {
      for (const rule of checks) {
        const hits = (body.match(rule.regex) || []).length;
        if (hits) { risk_flags[rule.name] = hits; score += rule.weight; }
      }
      score += Math.min(10, Math.floor(lines / 50));
    }
    const tier = score >= 15 ? 'High' : score >= 7 ? 'Medium' : 'Low';
    return { name, type, lines, score, tier, risk_flags, type_risks, depends_on, est_hours: config.hours[type][tier] };
  });
  const code = objects.filter(o => o.type !== 'TABLE');
  const index = 100 * Math.min(1, code.reduce((sum, o) => sum + o.score, 0) / Math.max(1, code.length) / 25);
  const complexity = index % 1 === 0.5 ? 2 * Math.round(index / 2) : Math.round(index);
  return { objects, complexity, hours: objects.reduce((sum, o) => sum + o.est_hours, 0) };
}

(() => {
  const lab = document.getElementById('assessment');
  const dataEl = document.getElementById('assessment-data');
  if (!lab || !dataEl) return;
  const config = JSON.parse(dataEl.textContent);
  const select = lab.querySelector('select'), result = lab.querySelector('.assessment-output'), status = lab.querySelector('[role="status"]');
  const sample = () => config.samples.find(s => s.key === select.value);
  const note = {
    legacy: 'A fictional distributor uses four tables, a sales view, procedures, functions and an audit trigger.',
    staged: 'The customer sync now reads staged data. Legacy order ingestion and file export move outside this SQL sample. Compare the scan results; this is a scope change, not an estimate of total project savings.'
  };
  function selectCase() {
    lab.querySelector('.assessment-note').textContent = note[select.value];
    result.replaceChildren();
    status.textContent = '';
  }
  function element(tag, text) {
    const el = document.createElement(tag); el.textContent = text; return el;
  }
  function run() {
    const data = sample(), findings = scanNorthTraceSample(data, config);
    const high = findings.objects.filter(o => o.tier === 'High');
    result.replaceChildren();
    const metrics = element('dl', ''); metrics.className = 'assessment-metrics';
    for (const [label, value] of [['Objects scanned', findings.objects.length], ['Complexity index', findings.complexity + '/100'], ['High complexity', high.length], ['Estimated hours', findings.hours]]) {
      const cell = element('div', ''); cell.append(element('dt', label), element('dd', value)); metrics.append(cell);
    }
    result.append(metrics, element('p', 'Hours are scanner heuristics for the selected SQL objects. Dependencies and work outside this schema require separate review.'), element('h3', 'Inspect the evidence'));
    const ranked = [...findings.objects].sort((a, b) => b.score - a.score);
    for (const obj of ranked) {
      const detail = element('details', ''), summary = element('summary', '');
      summary.append(element('strong', obj.name), element('span', obj.tier + ' · ' + obj.type.toLowerCase() + ' · ' + obj.est_hours + ' h'));
      detail.append(summary);
      const notes = [
        ...Object.entries(obj.risk_flags).map(([key, n]) => [key.replaceAll('_', ' '), config.rules.find(r => r.name === key).note + ' (' + n + ' matches)']),
        ...Object.entries(obj.type_risks).map(([key, n]) => [key, (config.types[key] || 'Review computed column logic.') + ' (' + n + ' matches)'])
      ];
      for (const [title, text] of notes) {
        const p = element('p', ''); p.append(element('strong', title + ' — '), document.createTextNode(text)); detail.append(p);
      }
      if (!notes.length) detail.append(element('p', 'No configured risk pattern matched this object.'));
      if (obj.depends_on.length) detail.append(element('p', 'References in this schema: ' + obj.depends_on.join(', ')));
      const sql = element('pre', data.objects.find(o => o.name === obj.name).body.trim());
      detail.append(sql); result.append(detail);
    }
    status.textContent = 'Assessment complete. ' + data.title + ' · ' + findings.objects.length + ' objects scanned.';
  }
  select.addEventListener('change', selectCase);
  lab.querySelector('.assessment-run').addEventListener('click', run);
  selectCase();
})();
