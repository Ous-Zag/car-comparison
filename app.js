/**
 * app.js — Car Comparison Tool · Tunisia 2026
 * Multi-select picker edition: pick any 2–6 cars from the full 201-model catalogue,
 * view side-by-side cards or a full comparison table.
 *
 * Data source: data.json embedded via window.CAR_DATA in index.html
 */

'use strict';

const CARS = window.CAR_DATA;  // set by index.html before this script loads

/* ═══════════════════════════════════════════════════════════════════
   STATE
══════════════════════════════════════════════════════════════════ */
const state = {
  selected: [],        // array of car IDs (max 6)
  viewMode: 'cards',   // 'cards' | 'compare'
  duration: 5,         // credit years
  rate: 8.0,           // interest rate %
  searchQ: '',         // search query
  filterFuel: 'all',   // 'all'|'Essence'|'Diesel'|'Hybride'|'Électrique'|'warning'
};

const MAX_SELECT = 6;

/* ═══════════════════════════════════════════════════════════════════
   COMPARISON TABLE ROW DEFINITIONS
   Dynamic: isBest/isWorst work on whatever cars are selected.
══════════════════════════════════════════════════════════════════ */
const CMP_ROWS = [
  { group: 'Pricing',
    label: 'Price (TND TTC)',
    fn: c => c.price ? c.price.toLocaleString() + ' TND' : 'N/A',
    best: cars => {const ps=cars.map(c=>c.price).filter(p=>p>0); return Math.min(...ps);},
    worst: cars => {const ps=cars.map(c=>c.price).filter(p=>p>0); return Math.max(...ps);},
    cell: (c,cars) => {
      const ps=cars.map(x=>x.price).filter(p=>p>0);
      if(!c.price) return {v:'N/A',cls:''};
      const cls = c.price===Math.min(...ps)?'cbst':c.price===Math.max(...ps)?'cwst':'';
      return {v:c.price.toLocaleString()+' TND',cls};
    }
  },
  { label: 'Body type',
    fn: c => getSpec(c,'Body type') || getSpec(c,'body') || 'N/A',
    cell: (c) => ({v: getSpec(c,'Body type') || getSpec(c,'body') || 'N/A', cls:''})
  },
  { label: 'Warranty',
    fn: c => getSpec(c,'Warranty') || 'N/A',
    cell: (c,cars) => {
      const w = getSpec(c,'Warranty')||'N/A';
      const all = cars.map(x=>getSpec(x,'Warranty')||'');
      const isBest = w.includes('5 ans')||w.includes('7 ans')||w.includes('6 ans');
      const isWorst = w.includes('2 ans')&&!isBest;
      return {v:w, cls: isBest?'cbst':isWorst?'cwst':''};
    }
  },
  { label: 'Engine risk',
    fn: c => c.warning ? '⚠ Yes — oil defect' : 'None known',
    cell: (c) => ({v: c.warning?'⚠ Oil defect':'None known', cls: c.warning?'cwst':'cbst'})
  },
  { label: 'Importer',
    fn: c => getSpec(c,'Importer') || 'N/A',
    cell: (c) => ({v: getSpec(c,'Importer')||'N/A', cls: c.warning?'cwst':''})
  },

  { group: 'Engine & power',
    label: 'Power',
    fn: c => getSpec(c,'Power') || 'N/A',
    cell: (c,cars) => {
      const v = getSpec(c,'Power')||'N/A';
      const allHp = cars.map(x=>hpNum(getSpec(x,'Power')));
      const hp = hpNum(v);
      const cls = hp && hp===Math.max(...allHp)?'cbst': hp&&hp===Math.min(...allHp)?'cwst':'';
      return {v, cls};
    }
  },
  { label: 'Gearbox',
    fn: c => getSpec(c,'Gearbox') || 'N/A',
    cell: (c) => ({v: getSpec(c,'Gearbox')||'N/A', cls:''})
  },
  { label: 'Energy / Fuel',
    fn: c => getSpec(c,'Energy / Fuel') || getSpec(c,'Fuel type') || 'N/A',
    cell: (c) => {
      const v = getSpec(c,'Energy / Fuel')||getSpec(c,'Fuel type')||'N/A';
      const cls = v.toLowerCase().includes('lectrique')||v.toLowerCase().includes('hybride') ? 'cbst' : '';
      return {v,cls};
    }
  },

  { group: 'Economy',
    label: 'Mixed L/100km',
    fn: c => getSpec(c,'Mixed') || getSpec(c,'Mixed consumption') || 'N/A',
    cell: (c,cars) => {
      const v = getSpec(c,'Mixed')||getSpec(c,'Mixed consumption')||'N/A';
      const nums = cars.map(x => lNum(getSpec(x,'Mixed')||getSpec(x,'Mixed consumption')||''));
      const n = lNum(v);
      if(!n) return {v,cls:''};
      const best = Math.min(...nums.filter(x=>x>0));
      const worst = Math.max(...nums.filter(x=>x>0));
      return {v, cls: n===best?'cbst':n===worst?'cwst':''};
    }
  },

  { group: 'Space',
    label: 'Boot volume',
    fn: c => getSpec(c,'Boot volume') || 'N/A',
    cell: (c,cars) => {
      const v = getSpec(c,'Boot volume')||'N/A';
      const nums = cars.map(x=>bootNum(getSpec(x,'Boot volume')||''));
      const n = bootNum(v);
      if(!n) return {v,cls:''};
      return {v, cls: n===Math.max(...nums.filter(x=>x>0))?'cbst': n===Math.min(...nums.filter(x=>x>0))?'cwst':''};
    }
  },

  { group: 'Safety',
    label: 'Airbags',
    fn: c => getSpec(c,'Airbags') || 'N/A',
    cell: (c,cars) => {
      const v = getSpec(c,'Airbags')||'N/A';
      const nums = cars.map(x=>airbagNum(getSpec(x,'Airbags')||''));
      const n = airbagNum(v);
      const cls = n&&n===Math.max(...nums)?'cbst':v.includes('2 frontal')||v.includes('2 airbag')?'cwst':'';
      return {v,cls};
    }
  },
  { label: 'AEB braking',
    fn: c => getSpec(c,'AEB emergency braking') || 'N/A',
    cell: (c) => {
      const v = getSpec(c,'AEB emergency braking')||'N/A';
      return {v, cls: v==='Standard'||v.toLowerCase().includes('standard')?'cbst':''};
    }
  },
  { label: 'Hill descent (HDC)',
    fn: c => getSpec(c,'Hill descent control') || 'N/A',
    cell: (c) => {
      const v = getSpec(c,'Hill descent control')||'N/A';
      return {v, cls: v==='Standard'||v.toLowerCase().includes('standard')?'cbst':''};
    }
  },

  { group: 'Tech & aids',
    label: 'Adaptive ACC',
    fn: c => getSpec(c,'Adaptive ACC') || 'N/A',
    cell: (c) => {
      const v = getSpec(c,'Adaptive ACC')||'N/A';
      return {v, cls: v.toLowerCase().includes('standard')?'cbst':''};
    }
  },
  { label: 'Headlights',
    fn: c => getSpec(c,'Headlights') || 'N/A',
    cell: (c) => {
      const v = getSpec(c,'Headlights')||'N/A';
      return {v, cls: v.toLowerCase().includes('full led')?'cbst':''};
    }
  },

  { group: 'Ratings (out of 5)',
    label: 'Safety',
    fn: c => c.ratings ? c.ratings.safety + '/5' : 'N/A',
    cell: (c,cars) => {
      if(!c.ratings) return {v:'N/A',cls:''};
      const vals = cars.filter(x=>x.ratings).map(x=>x.ratings.safety);
      const cls = c.ratings.safety===Math.max(...vals)?'cbst':c.ratings.safety===Math.min(...vals)?'cwst':'';
      return {v: dots(c.ratings.safety, c.warning?'da':'db') + ' ' + c.ratings.safety + '/5', cls, raw:true};
    }
  },
  { label: 'Power',
    fn: c => c.ratings ? c.ratings.power + '/5' : 'N/A',
    cell: (c,cars) => {
      if(!c.ratings) return {v:'N/A',cls:''};
      const vals = cars.filter(x=>x.ratings).map(x=>x.ratings.power);
      const cls = c.ratings.power===Math.max(...vals)?'cbst':'';
      return {v: dots(c.ratings.power, c.warning?'da':'db') + ' ' + c.ratings.power + '/5', cls, raw:true};
    }
  },
  { label: 'Economy',
    fn: c => c.ratings ? c.ratings.economy + '/5' : 'N/A',
    cell: (c,cars) => {
      if(!c.ratings) return {v:'N/A',cls:''};
      const vals = cars.filter(x=>x.ratings).map(x=>x.ratings.economy);
      const cls = c.ratings.economy===Math.max(...vals)?'cbst':'';
      return {v: dots(c.ratings.economy, c.warning?'da':'db') + ' ' + c.ratings.economy + '/5', cls, raw:true};
    }
  },
  { label: 'Space',
    fn: c => c.ratings ? c.ratings.space + '/5' : 'N/A',
    cell: (c,cars) => {
      if(!c.ratings) return {v:'N/A',cls:''};
      const vals = cars.filter(x=>x.ratings).map(x=>x.ratings.space);
      const cls = c.ratings.space===Math.max(...vals)?'cbst':'';
      return {v: dots(c.ratings.space, c.warning?'da':'db') + ' ' + c.ratings.space + '/5', cls, raw:true};
    }
  },

  { group: 'Credit (5yr, 8%)',
    label: 'Down payment (40%)',
    fn: c => c.price ? Math.round(c.price*.4).toLocaleString()+' TND' : 'N/A',
    cell: (c) => {
      if(!c.price) return {v:'N/A',cls:''};
      return {v: Math.round(c.price*.4).toLocaleString()+' TND', cls:'cmocl'};
    }
  },
  { label: 'Monthly payment',
    fn: c => c.price ? '~'+Math.round(calcMonthly(c.price,5,8)).toLocaleString()+' TND/mo' : 'N/A',
    cell: (c,cars) => {
      if(!c.price) return {v:'N/A',cls:''};
      const mo = Math.round(calcMonthly(c.price,5,8));
      const all = cars.filter(x=>x.price).map(x=>Math.round(calcMonthly(x.price,5,8)));
      const cls = (mo===Math.min(...all)?'cbst':mo===Math.max(...all)?'cwst':'') + (c.warning?' cmocl':'cmocl');
      return {v:'~'+mo.toLocaleString()+' TND/mo', cls: cls.trim()};
    }
  },
];

/* ═══════════════════════════════════════════════════════════════════
   UTILITIES
══════════════════════════════════════════════════════════════════ */
function getSpec(car, label) {
  if (!car.specs) return null;
  for (const sec of car.specs) {
    for (const row of sec.rows) {
      if (row[0] === label || row[0].toLowerCase() === label.toLowerCase()) return row[1];
    }
  }
  return null;
}

function hpNum(v) {
  const m = String(v||'').match(/(\d+)\s*[Cc][Hh]/);
  return m ? parseInt(m[1]) : null;
}

function lNum(v) {
  const m = String(v||'').match(/^([\d.]+)/);
  return m ? parseFloat(m[1]) : null;
}

function bootNum(v) {
  const m = String(v||'').match(/^(\d+)/);
  return m ? parseInt(m[1]) : null;
}

function airbagNum(v) {
  const m = String(v||'').match(/^(\d+)/);
  return m ? parseInt(m[1]) : null;
}

function calcMonthly(price, yr, rate) {
  const loan = price * 0.6;
  const r = rate / 100 / 12;
  const n = yr * 12;
  if (r === 0) return loan / n;
  return loan * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
}

function dots(score, cls) {
  let h = '<span class="dots">';
  for (let i = 1; i <= 5; i++) h += `<span class="dot ${i<=score?cls:''}"></span>`;
  return h + '</span>';
}

function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmt(n) { return Math.round(n).toLocaleString(); }

/* ═══════════════════════════════════════════════════════════════════
   BUILD BRAND / FUEL INDEX
══════════════════════════════════════════════════════════════════ */
const BRANDS_LIST = [...new Set(CARS.map(c => c.brand))].sort();
const FUEL_TYPES = ['Essence', 'Diesel', 'Hybride', 'Électrique'];

function fuelOf(car) {
  const e = (getSpec(car,'Energy / Fuel') || getSpec(car,'Fuel type') || '').toLowerCase();
  if (e.includes('lectrique') || e.includes('electric')) return 'Électrique';
  if (e.includes('hybride') || e.includes('hybrid')) return 'Hybride';
  if (e.includes('diesel')) return 'Diesel';
  if (e.includes('essence') || e.includes('petrol')) return 'Essence';
  return 'Essence';
}

/* ═══════════════════════════════════════════════════════════════════
   FILTER PILLS
══════════════════════════════════════════════════════════════════ */
function buildFilterPills() {
  const pills = [
    { id: 'all', label: 'All' },
    { id: 'Essence', label: 'Petrol' },
    { id: 'Diesel', label: 'Diesel' },
    { id: 'Hybride', label: 'Hybrid' },
    { id: 'Électrique', label: 'Electric' },
    { id: 'warning', label: '⚠ Warning' },
  ];
  document.getElementById('filterPills').innerHTML = pills.map(p =>
    `<button class="fp${state.filterFuel===p.id?' a':''}" onclick="setFilter('${p.id}')" aria-pressed="${state.filterFuel===p.id}">${p.label}</button>`
  ).join('');
}

function setFilter(id) {
  state.filterFuel = id;
  buildFilterPills();
  buildCarList();
}

/* ═══════════════════════════════════════════════════════════════════
   CAR LIST (scrollable multi-select)
══════════════════════════════════════════════════════════════════ */
function filteredCars() {
  const q = state.searchQ.toLowerCase();
  return CARS.filter(car => {
    // Search filter
    if (q && !car.brand.toLowerCase().includes(q) && !car.model.toLowerCase().includes(q) && !car.trim.toLowerCase().includes(q)) return false;
    // Fuel/type filter
    if (state.filterFuel !== 'all') {
      if (state.filterFuel === 'warning') return car.warning;
      const f = fuelOf(car);
      if (state.filterFuel === 'Hybride') return f === 'Hybride';
      if (state.filterFuel === 'Électrique') return f === 'Électrique';
      return f === state.filterFuel;
    }
    return true;
  });
}

function buildCarList() {
  const cars = filteredCars();
  const container = document.getElementById('carList');

  if (cars.length === 0) {
    container.innerHTML = '<div style="text-align:center;padding:2rem 1rem;font-size:12px;color:var(--i40)">No cars match your search</div>';
    return;
  }

  // Group by brand
  const groups = {};
  cars.forEach(car => {
    if (!groups[car.brand]) groups[car.brand] = [];
    groups[car.brand].push(car);
  });

  let html = '';
  Object.entries(groups).sort(([a],[b]) => a.localeCompare(b)).forEach(([brand, brandCars]) => {
    html += `<div class="bl2">${esc(brand)} <span class="bc">${brandCars.length}</span></div>`;
    brandCars.forEach(car => {
      const isSel = state.selected.includes(car.id);
      const isWarn = car.warning;
      const selCls = isSel ? (isWarn ? ' wsel' : ' sel') : '';
      const warnCls = isWarn ? ' warn-item' : '';
      const priceStr = car.price ? Math.round(car.price/1000) + 'k' : '?';
      const disabled = !isSel && state.selected.length >= MAX_SELECT;

      html += `<div class="ci${selCls}${warnCls}${disabled?' ci-disabled':''}"
        role="option" aria-selected="${isSel}"
        onclick="${disabled ? '' : `toggleCar(${car.id})`}"
        style="${disabled ? 'opacity:.4;cursor:not-allowed' : ''}"
        title="${esc(car.brand+' '+car.model+' '+car.trim)}">
        <div class="cb">
          <svg class="ck" viewBox="0 0 10 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1,4 3.5,7 9,1"/></svg>
        </div>
        ${isWarn ? '<span class="wd" title="Engine risk"></span>' : ''}
        <div class="cin">
          <div class="cn">${esc(car.brand)} ${esc(car.model)}</div>
          <div class="ct2">${esc(car.trim)}</div>
        </div>
        <span class="cpp">${priceStr}</span>
      </div>`;
    });
  });

  container.innerHTML = html;
}

function updateSelCount() {
  document.getElementById('selCount').textContent = state.selected.length;
}

/* ═══════════════════════════════════════════════════════════════════
   TOGGLE CAR SELECTION
══════════════════════════════════════════════════════════════════ */
function toggleCar(id) {
  const idx = state.selected.indexOf(id);
  if (idx > -1) {
    state.selected.splice(idx, 1);
  } else {
    if (state.selected.length >= MAX_SELECT) return;
    state.selected.push(id);
  }
  updateSelCount();
  buildCarList();
  render();
}

function clearAll() {
  state.selected = [];
  updateSelCount();
  buildCarList();
  render();
}

/* ═══════════════════════════════════════════════════════════════════
   SEARCH
══════════════════════════════════════════════════════════════════ */
function onSearch(q) {
  state.searchQ = q;
  buildCarList();
}

/* ═══════════════════════════════════════════════════════════════════
   VIEW MODE
══════════════════════════════════════════════════════════════════ */
function setMode(mode, btn) {
  state.viewMode = mode;
  document.querySelectorAll('.vb').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed','false'); });
  btn.classList.add('on');
  btn.setAttribute('aria-pressed','true');
  renderContent();
}

/* ═══════════════════════════════════════════════════════════════════
   CREDIT CALC
══════════════════════════════════════════════════════════════════ */
function onSlider() {
  state.duration = parseInt(document.getElementById('durSlider').value);
  state.rate = parseFloat(document.getElementById('rateSlider').value);
  document.getElementById('durVal').textContent = state.duration + ' years';
  document.getElementById('rateVal').textContent = state.rate.toFixed(1) + '%';
  updateCalcMetrics();
}

function updateCalcMetrics() {
  const selectedCars = CARS.filter(c => state.selected.includes(c.id));
  selectedCars.forEach(car => {
    const el = document.getElementById('mo_' + car.id);
    if (el && car.price) {
      const mo = Math.round(calcMonthly(car.price, state.duration, state.rate));
      el.textContent = '~' + fmt(mo) + ' TND/mo';
    }
  });
}

function buildCalcStrip() {
  return `<div class="calc">
    <div class="calt">Bank credit calculator — 40% down payment</div>
    <div class="calrs">
      <div class="calr">
        <label class="call" for="durSlider">Duration</label>
        <input type="range" id="durSlider" min="3" max="7" step="1" value="${state.duration}" oninput="onSlider()" aria-label="Loan duration">
        <span class="calv" id="durVal">${state.duration} years</span>
      </div>
      <div class="calr">
        <label class="call" for="rateSlider">Interest rate</label>
        <input type="range" id="rateSlider" min="6" max="11" step="0.5" value="${state.rate}" oninput="onSlider()" aria-label="Interest rate">
        <span class="calv" id="rateVal">${state.rate.toFixed(1)}%</span>
      </div>
    </div>
  </div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   SELECTED CHIPS
══════════════════════════════════════════════════════════════════ */
function buildChips(selectedCars) {
  if (!selectedCars.length) return '';
  const chips = selectedCars.map(car =>
    `<button class="chip ${car.warning?'wc':'sc2'}" onclick="toggleCar(${car.id})" title="Remove ${car.brand} ${car.model}" aria-label="Remove ${car.brand} ${car.model}">
      ${esc(car.brand)} ${esc(car.model)}
      <span class="cx">✕</span>
    </button>`
  ).join('');
  return `<div class="chips">
    <span class="chips-lbl">Comparing:</span>
    ${chips}
  </div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   SINGLE CAR CARD
══════════════════════════════════════════════════════════════════ */
function buildCard(car) {
  const isSafe = !car.warning;
  const priceClass = isSafe ? 'safe' : 'warn';
  const vClass = isSafe ? 'sv' : 'wv';
  const mo = car.price ? Math.round(calcMonthly(car.price, state.duration, state.rate)) : null;

  const RATING_KEYS = [
    {k:'space',l:'Space'}, {k:'power',l:'Power'}, {k:'economy',l:'Economy'},
    {k:'safety',l:'Safety'}, {k:'equip',l:'Equipment'}, {k:'sav',l:'After-sales'}
  ];

  let ratsHtml = '';
  if (car.ratings) {
    ratsHtml = '<div class="crats">';
    RATING_KEYS.forEach(({k,l}) => {
      const s = car.ratings[k] || 0;
      const isW = car.warning || (k==='safety' && s<=2);
      const rc = isW ? 'rw' : 'rs';
      ratsHtml += `<div class="crat">
        <div class="rl3">${l}</div>
        <div class="rv ${rc}">${s}<span style="font-size:11px;font-weight:400;opacity:.5">/5</span></div>
        <div class="rb"><div class="rf ${rc}" style="width:${s*20}%"></div></div>
      </div>`;
    });
    ratsHtml += '</div>';
  }

  let specsHtml = '<div class="csecs">';
  if (car.specs) {
    car.specs.forEach(sec => {
      specsHtml += `<div class="ssh">${esc(sec.section)}</div><table class="stbl"><tbody>`;
      sec.rows.forEach(([lbl, val, flag]) => {
        const cls = flag===1?' vg':flag===-1?' vb':'';
        specsHtml += `<tr><td>${esc(lbl)}</td><td class="${cls}">${esc(val)}</td></tr>`;
      });
      specsHtml += '</tbody></table>';
    });
  }
  specsHtml += '</div>';

  return `<div class="card">
    <div class="card-hd">
      <div class="chl">
        <div class="cbl">${esc(car.brand)}</div>
        <div class="cml">${esc(car.model)}</div>
        <div class="ctl">${esc(car.trim)}</div>
      </div>
      <div>
        <div class="cpr ${priceClass}">${car.price ? car.price.toLocaleString() : '—'}<span class="cpr-u">TND</span></div>
        ${mo ? `<div class="cpr-mo ${priceClass}" id="mo_${car.id}">~${fmt(mo)} TND/mo</div>` : ''}
      </div>
    </div>
    <div class="cv">
      <div class="cvb ${vClass}">
        <div class="cvbg">${esc(car.badge||'')}</div><br>
        ${esc(car.verdict||'')}
      </div>
    </div>
    ${ratsHtml}
    ${specsHtml}
  </div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   COMPARISON TABLE
══════════════════════════════════════════════════════════════════ */
function buildCompareTable(selectedCars) {
  const colHdr = selectedCars.map(car => {
    const wCls = car.warning ? ' wth' : '';
    return `<th class="${wCls}" scope="col">${esc(car.brand)}<br><span style="font-weight:400;opacity:.8">${esc(car.model)}</span><br><span style="font-size:10px;font-family:var(--fm);opacity:.6">${car.price?car.price.toLocaleString()+' TND':''}</span></th>`;
  }).join('');

  let lastGroup = '';
  let bodyRows = '';

  CMP_ROWS.forEach(row => {
    if (row.group && row.group !== lastGroup) {
      lastGroup = row.group;
      bodyRows += `<tr class="cg2"><td scope="row">${esc(row.group)}</td>${selectedCars.map(()=>'<td></td>').join('')}</tr>`;
    }

    const cells = selectedCars.map(car => {
      const {v, cls, raw} = row.cell(car, selectedCars);
      return `<td class="${cls||''}">${raw ? v : esc(String(v))}</td>`;
    }).join('');

    bodyRows += `<tr><td class="" scope="row">${esc(row.label)}</td>${cells}</tr>`;
  });

  return `<div class="cmpout">
    <div class="cmpscr">
      <table class="cmpt" role="table" aria-label="Car comparison table">
        <thead><tr><th scope="col">Specification</th>${colHdr}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
  </div>`;
}

/* ═══════════════════════════════════════════════════════════════════
   MAIN RENDER
══════════════════════════════════════════════════════════════════ */
function render() {
  const empty = document.getElementById('emptyState');
  const content = document.getElementById('contentArea');

  if (state.selected.length === 0) {
    empty.style.display = 'flex';
    content.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  content.style.display = 'block';
  renderContent();
}

function renderContent() {
  const selectedCars = CARS.filter(c => state.selected.includes(c.id));
  const content = document.getElementById('contentArea');
  if (!content) return;

  const chips = buildChips(selectedCars);
  const calc = buildCalcStrip();

  // View toggle bar
  const vtbar = `<div class="vtbar">
    <div class="vt" role="group" aria-label="View mode">
      <button class="vb${state.viewMode==='cards'?' on':''}" onclick="setMode('cards',this)" aria-pressed="${state.viewMode==='cards'}">
        Card view
      </button>
      <button class="vb${state.viewMode==='compare'?' on':''}" onclick="setMode('compare',this)" aria-pressed="${state.viewMode==='compare'}">
        Comparison table
      </button>
    </div>
    <span class="nb">${selectedCars.length} car${selectedCars.length>1?'s':''} selected</span>
  </div>`;

  let mainView = '';
  if (state.viewMode === 'cards') {
    mainView = `<div class="cg">${selectedCars.map(buildCard).join('')}</div>`;
  } else {
    mainView = buildCompareTable(selectedCars);
  }

  content.innerHTML = chips + vtbar + calc + mainView;
}

/* ═══════════════════════════════════════════════════════════════════
   INIT
══════════════════════════════════════════════════════════════════ */
function init() {
  buildFilterPills();
  buildCarList();
  updateSelCount();
  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
