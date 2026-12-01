(() => {
  'use strict';

  const STORE_KEY = 'kantong.v1';
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const PALETTE = ['#7fd69a', '#3f8f6c', '#d9b45f', '#4aa3a0', '#b9d96c', '#8a9a8f'];
  const PRIORITAS = [['High', 'Tinggi'], ['Medium', 'Sedang'], ['Low', 'Rendah'], ['Optional', 'Opsional']];
  const LABEL_PRIORITAS = Object.fromEntries(PRIORITAS);

  const SECTIONS = [
    ['income', 'Pendapatan'],
    ['saving', 'Nabung'],
    ['fixed', 'Pengeluaran tetap'],
    ['variable', 'Pengeluaran tidak tetap'],
    ['subs', 'Langganan dan hutang']
  ];
  const NOUN = {
    income: 'pendapatan', saving: 'tabungan', fixed: 'pengeluaran tetap',
    variable: 'pengeluaran', subs: 'langganan', jajan: 'jajan', nongkrong: 'nongkrong'
  };

  const budgetFields = [
    ['name', 'Keterangan', 'text'],
    ['priority', 'Prioritas', 'select', PRIORITAS],
    ['plan', 'Rencana', 'money'],
    ['actual', 'Aktual', 'money']
  ];
  const FORMS = {
    income: [
      ['name', 'Sumber', 'text'],
      ['type', 'Tipe', 'select', [['Utama', 'Utama'], ['Sampingan', 'Sampingan']]],
      ['amount', 'Jumlah', 'money']
    ],
    saving: budgetFields,
    fixed: budgetFields,
    variable: budgetFields,
    subs: budgetFields,
    jajan: [
      ['date', 'Tanggal', 'date'],
      ['name', 'Nama jajanan', 'text'],
      ['qty', 'Jumlah', 'number'],
      ['price', 'Harga satuan', 'money']
    ],
    nongkrong: [
      ['date', 'Tanggal', 'date'],
      ['place', 'Nama tempat', 'text'],
      ['amount', 'Uang yang dihabiskan', 'money'],
      ['note', 'Keterangan', 'text']
    ]
  };

  const $ = sel => document.querySelector(sel);
  const view = $('#view');
  const sheet = $('#sheet');
  const form = $('#sheetForm');
  const toastEl = $('#toast');

  const uid = () => Math.random().toString(36).slice(2, 9);
  const sum = (list, key) => list.reduce((total, item) => total + (+item[key] || 0), 0);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupiah = n => (n < 0 ? '-' : '') + 'Rp' + Math.abs(Math.round(n || 0)).toLocaleString('id-ID');
  const parseMoney = text => parseInt(String(text).replace(/\D/g, ''), 10) || 0;
  const ymOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const shortDate = iso => `${+iso.slice(8)} ${BULAN[+iso.slice(5, 7) - 1].slice(0, 3)}`;

  const blankMonth = () => ({ income: [], saving: [], fixed: [], variable: [], subs: [], jajan: [], nongkrong: [] });

  let db = load();
  let cursor = ymOf(new Date());
  let tab = 'ringkasan';
  let trackerKind = 'jajan';
  let editing = null;
  let toastTimer;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (saved && typeof saved.months === 'object') return saved;
    } catch { /* penyimpanan kosong atau rusak */ }
    return { months: {} };
  }

  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(db));
    } catch {
      toast('Data gagal disimpan. Cek ruang penyimpanan iPhone.');
    }
  }

  const monthData = (ym = cursor) => db.months[ym] || (db.months[ym] = blankMonth());
  const entryTotal = (kind, item) => (kind === 'jajan' ? item.qty * item.price : item.amount);

  function totals(m) {
    const jajan = m.jajan.reduce((t, x) => t + x.qty * x.price, 0);
    const nongkrong = sum(m.nongkrong, 'amount');
    const plan = {
      saving: sum(m.saving, 'plan'), fixed: sum(m.fixed, 'plan'),
      variable: sum(m.variable, 'plan'), subs: sum(m.subs, 'plan')
    };
    const actual = {
      saving: sum(m.saving, 'actual'), fixed: sum(m.fixed, 'actual'),
      variable: sum(m.variable, 'actual') + jajan + nongkrong, subs: sum(m.subs, 'actual')
    };
    const income = sum(m.income, 'amount');
    const spent = actual.fixed + actual.variable + actual.subs;
    return { income, jajan, nongkrong, plan, actual, saved: actual.saving, spent, left: income - spent - actual.saving };
  }

  const stat = (label, value, plain) =>
    `<div class="stat"><p class="label">${label}</p><p class="stat-value">${plain ? value : rupiah(value)}</p></div>`;
  const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
  const emptyNote = text => `<p class="empty">${text}</p>`;

  function donut(items) {
    const data = items.filter(([, v]) => v > 0);
    const total = data.reduce((t, [, v]) => t + v, 0);
    if (!total) return emptyNote('Belum ada data bulan ini.');
    let offset = 25;
    const arcs = data.map(([, v], i) => {
      const share = (v / total) * 100;
      const arc = `<circle cx="21" cy="21" r="15.915" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="5" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${offset}"/>`;
      offset -= share;
      return arc;
    }).join('');
    const legend = data.map(([name, v], i) =>
      `<li><i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(name)}</span><b>${Math.round((v / total) * 100)}%</b></li>`
    ).join('');
    return `<div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Diagram proporsi" style="stroke-width:5"><circle cx="21" cy="21" r="15.915" stroke="#1a221c" stroke-width="5"/>${arcs}</svg><ul>${legend}</ul></div>`;
  }

  function compareBars(t) {
    const rows = [
      ['Tetap', t.plan.fixed, t.actual.fixed, true],
      ['Tidak tetap', t.plan.variable, t.actual.variable, true],
      ['Langganan', t.plan.subs, t.actual.subs, true],
      ['Tabungan', t.plan.saving, t.actual.saving, false]
    ];
    const max = Math.max(...rows.flatMap(r => [r[1], r[2]]));
    if (!max) return emptyNote('Isi anggaran untuk melihat perbandingannya.');
    return rows.map(([name, plan, actual, isSpending]) => `
      <div class="pair">
        <div class="pair-head"><span>${name}</span><span>${rupiah(actual)} <em>dari ${rupiah(plan)}</em></span></div>
        <div class="bar plan"><i style="width:${(plan / max) * 100}%"></i></div>
        <div class="bar actual ${isSpending && actual > plan ? 'over' : ''}"><i style="width:${(actual / max) * 100}%"></i></div>
      </div>`).join('');
  }

  function summaryView(m, t) {
    const base = t.income || t.spent + t.saved || 1;
    const spentPct = Math.min(100, (t.spent / base) * 100);
    const savedPct = Math.min(100 - spentPct, (t.saved / base) * 100);
    return `
      <section class="hero">
        <p class="label">Sisa uang bulan ini</p>
        <p class="hero-value ${t.left < 0 ? 'neg' : ''}">${rupiah(t.left)}</p>
        <div class="split" role="img" aria-label="Pembagian pendapatan">
          ${t.spent ? `<i class="s-spent" style="flex:0 0 ${spentPct}%"></i>` : ''}
          ${t.saved ? `<i class="s-saved" style="flex:0 0 ${savedPct}%"></i>` : ''}
          <i class="s-left"></i>
        </div>
        <div class="split-key">
          <span style="--dot:var(--amber)">Pengeluaran</span>
          <span style="--dot:var(--accent)">Ditabung</span>
          <span style="--dot:var(--line)">Sisa</span>
        </div>
      </section>
      <div class="stats">
        ${stat('Pendapatan', t.income)}${stat('Uang ditabung', t.saved)}
        ${stat('Pengeluaran', t.spent)}${stat('Jajan dan nongkrong', t.jajan + t.nongkrong)}
      </div>
      ${card('Rencana dan aktual', compareBars(t))}
      ${card('Jajan dan nongkrong', donut([['Jajan', t.jajan], ['Nongkrong', t.nongkrong]]))}
      ${card('Alokasi tabungan', donut(m.saving.map(x => [x.name, x.actual])))}
      ${card('Sumber pendapatan', donut(m.income.map(x => [x.name, x.amount])))}
      ${card('Data', `
        <p class="label">Data tersimpan di iPhone ini. Ekspor secara berkala sebagai cadangan.</p>
        <div class="btn-row">
          <button class="btn" data-action="export">Ekspor data</button>
          <button class="btn" data-action="import">Impor data</button>
        </div>`)}`;
  }

  function budgetRow(key, item) {
    const isIncome = key === 'income';
    const badge = isIncome
      ? `<span class="badge" data-level="${esc(item.type)}">${esc(item.type)}</span>`
      : `<span class="badge" data-level="${esc(item.priority)}">${LABEL_PRIORITAS[item.priority] || ''}</span>`;
    const amount = isIncome
      ? `<b>${rupiah(item.amount)}</b>`
      : `<b>${rupiah(item.actual)}</b><small>Rencana ${rupiah(item.plan)}</small>`;
    return `<li><button class="row" data-action="edit" data-key="${key}" data-id="${item.id}">
      <span class="row-main"><span class="row-name">${esc(item.name)}</span>${badge}</span>
      <span class="row-amt">${amount}</span></button></li>`;
  }

  const autoRow = (name, value) =>
    `<li><div class="row auto"><span class="row-main"><span class="row-name">${name}</span><span class="row-sub">Otomatis dari tab Tracker</span></span><span class="row-amt"><b>${rupiah(value)}</b></span></div></li>`;

  function sectionCard(key, title, m, t) {
    const rows = m[key].map(item => budgetRow(key, item)).join('');
    const auto = key === 'variable' ? autoRow('Jajan', t.jajan) + autoRow('Nongkrong', t.nongkrong) : '';
    const footer = key === 'income'
      ? `<b>${rupiah(t.income)}</b>`
      : `<span>Rencana ${rupiah(t.plan[key])}</span><b>Aktual ${rupiah(t.actual[key])}</b>`;
    const empty = !rows && !auto ? `<li>${emptyNote('Belum ada catatan.')}</li>` : '';
    return `<section class="card">
      <div class="card-head"><h2>${title}</h2><button class="btn small" data-action="add" data-key="${key}">Tambah</button></div>
      <ul class="list">${rows}${auto}${empty}</ul>
      <div class="total"><span>Total</span>${footer}</div>
    </section>`;
  }

  function budgetView(m, t) {
    const hasAny = SECTIONS.some(([k]) => m[k].length);
    const intro = hasAny ? '' : `<section class="card empty-card">
      <p>Belum ada anggaran untuk bulan ini.</p>
      <button class="btn" data-action="copy-prev">Salin dari bulan sebelumnya</button></section>`;
    return intro + SECTIONS.map(([key, title]) => sectionCard(key, title, m, t)).join('');
  }

  function dailyBars(list) {
    const [year, month] = cursor.split('-').map(Number);
    const days = new Date(year, month, 0).getDate();
    const perDay = Array(days).fill(0);
    list.forEach(x => { perDay[+x.date.slice(8) - 1] += entryTotal(trackerKind, x); });
    const max = Math.max(...perDay);
    if (!max) return emptyNote('Belum ada pengeluaran yang dicatat.');
    const bars = perDay.map(v => v
      ? `<i style="height:${Math.max(5, (v / max) * 100)}%"></i>`
      : '<i class="zero" style="height:2px"></i>').join('');
    return `<div class="daily" aria-hidden="true">${bars}</div>
      <div class="daily-axis"><span>1</span><span>${days}</span></div>
      <p class="hint">Hari termahal: ${rupiah(max)}</p>`;
  }

  function logRow(kind, item) {
    const isJajan = kind === 'jajan';
    const title = isJajan ? item.name : item.place;
    const sub = isJajan ? `${item.qty} x ${rupiah(item.price)}` : item.note;
    return `<li><button class="row" data-action="edit" data-key="${kind}" data-id="${item.id}">
      <span class="row-main"><span class="row-name">${esc(title)}</span><span class="row-sub">${shortDate(item.date)}${sub ? ' - ' + esc(sub) : ''}</span></span>
      <span class="row-amt"><b>${rupiah(entryTotal(kind, item))}</b></span></button></li>`;
  }

  function trackerView(m, t) {
    const isJajan = trackerKind === 'jajan';
    const list = [...(isJajan ? m.jajan : m.nongkrong)].sort((a, b) => b.date.localeCompare(a.date));
    const noun = isJajan ? 'jajan' : 'nongkrong';
    return `
      <div class="segment">
        <button data-action="kind" data-kind="jajan" aria-pressed="${isJajan}">Jajan</button>
        <button data-action="kind" data-kind="nongkrong" aria-pressed="${!isJajan}">Nongkrong</button>
      </div>
      <div class="stats">
        ${stat(`Total ${noun}`, isJajan ? t.jajan : t.nongkrong)}
        ${stat(`Berapa kali ${noun}`, list.length, true)}
      </div>
      ${card('Pengeluaran harian', dailyBars(list))}
      <div class="list-head"><h2>Catatan ${noun}</h2><button class="btn small" data-action="add" data-key="${trackerKind}">Tambah</button></div>
      <ul class="list">${list.map(x => logRow(trackerKind, x)).join('') || `<li>${emptyNote('Belum ada catatan bulan ini.')}</li>`}</ul>`;
  }

  function render() {
    const [year, month] = cursor.split('-');
    $('#monthLabel').innerHTML = `${BULAN[+month - 1]}<span>${year}</span>`;
    document.querySelectorAll('.tabbar button').forEach(b =>
      b.setAttribute('aria-current', String(b.dataset.tab === tab)));
    const m = monthData();
    const t = totals(m);
    view.innerHTML = tab === 'ringkasan' ? summaryView(m, t) : tab === 'anggaran' ? budgetView(m, t) : trackerView(m, t);
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function defaultDate() {
    const today = new Date();
    if (cursor === ymOf(today)) return `${cursor}-${String(today.getDate()).padStart(2, '0')}`;
    return `${cursor}-01`;
  }

  function fieldHtml([name, label, type, options], item) {
    const defaults = { priority: 'Medium', type: 'Utama', qty: 1, date: defaultDate() };
    const value = item ? item[name] : defaults[name] ?? '';
    const required = name === 'name' || name === 'place' ? 'required' : '';
    let control;
    if (type === 'select') {
      control = `<select name="${name}">${options.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    } else if (type === 'money') {
      control = `<input name="${name}" inputmode="numeric" autocomplete="off" placeholder="0" data-money value="${value ? Number(value).toLocaleString('id-ID') : ''}">`;
    } else if (type === 'number') {
      control = `<input name="${name}" type="number" inputmode="numeric" min="1" step="1" value="${value}">`;
    } else if (type === 'date') {
      const [year, month] = cursor.split('-').map(Number);
      const last = new Date(year, month, 0).getDate();
      control = `<input name="${name}" type="date" min="${cursor}-01" max="${cursor}-${last}" value="${value}" required>`;
    } else {
      control = `<input name="${name}" type="text" autocomplete="off" maxlength="60" value="${esc(value)}" ${required}>`;
    }
    return `<label class="field">${label}${control}</label>`;
  }

  function openSheet(key, id) {
    const item = id ? monthData()[key].find(x => x.id === id) : null;
    editing = { key, id: item ? id : null };
    form.innerHTML = `<h2>${item ? 'Ubah' : 'Tambah'} ${NOUN[key]}</h2>
      ${FORMS[key].map(field => fieldHtml(field, item)).join('')}
      <div class="actions">
        ${item ? '<button type="button" class="btn danger" data-action="delete">Hapus</button>' : ''}
        <button type="submit" class="btn primary">Simpan</button>
      </div>`;
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('open'));
  }

  function closeSheet() {
    sheet.classList.remove('open');
    setTimeout(() => { sheet.hidden = true; }, 220);
    editing = null;
  }

  function saveEntry(event) {
    event.preventDefault();
    if (!editing) return;
    const data = new FormData(form);
    const record = {};
    for (const [name, , type] of FORMS[editing.key]) {
      const raw = data.get(name);
      if (type === 'money') record[name] = parseMoney(raw);
      else if (type === 'number') record[name] = Math.max(1, parseInt(raw, 10) || 1);
      else record[name] = String(raw ?? '').trim();
    }
    const list = monthData()[editing.key];
    if (editing.id) Object.assign(list.find(x => x.id === editing.id), record);
    else list.push({ id: uid(), ...record });
    persist();
    closeSheet();
    render();
  }

  function deleteEntry() {
    if (!editing || !confirm('Hapus catatan ini?')) return;
    const m = monthData();
    m[editing.key] = m[editing.key].filter(x => x.id !== editing.id);
    persist();
    closeSheet();
    render();
  }

  function copyFromPrevious() {
    const [year, month] = cursor.split('-').map(Number);
    const source = db.months[ymOf(new Date(year, month - 2, 1))];
    if (!source || !SECTIONS.some(([k]) => source[k].length)) {
      toast('Anggaran bulan sebelumnya masih kosong.');
      return;
    }
    const target = monthData();
    SECTIONS.forEach(([key]) => {
      target[key] = source[key].map(x => ({ ...x, id: uid(), ...(key === 'income' ? {} : { actual: 0 }) }));
    });
    persist();
    render();
    toast('Anggaran disalin. Nilai aktual dikosongkan.');
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `kantong-cadangan-${ymOf(new Date())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function importData(file) {
    if (!file) return;
    file.text().then(text => {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed.months !== 'object') throw new Error('format');
      if (!confirm('Data di perangkat ini akan diganti dengan isi file cadangan. Lanjutkan?')) return;
      db = parsed;
      persist();
      render();
      toast('Data berhasil diimpor.');
    }).catch(() => toast('File cadangan tidak valid.'));
  }

  function shiftMonth(step) {
    const [year, month] = cursor.split('-').map(Number);
    cursor = ymOf(new Date(year, month - 1 + step, 1));
    render();
  }

  document.addEventListener('click', event => {
    const el = event.target.closest('[data-action], [data-tab]');
    if (!el) return;
    if (el.dataset.tab) {
      tab = el.dataset.tab;
      render();
      window.scrollTo(0, 0);
      return;
    }
    const { action, key, id, kind } = el.dataset;
    switch (action) {
      case 'prev-month': shiftMonth(-1); break;
      case 'next-month': shiftMonth(1); break;
      case 'add': openSheet(key); break;
      case 'edit': openSheet(key, id); break;
      case 'delete': deleteEntry(); break;
      case 'close': closeSheet(); break;
      case 'kind': trackerKind = kind; render(); break;
      case 'copy-prev': copyFromPrevious(); break;
      case 'export': exportData(); break;
      case 'import': $('#importFile').click(); break;
    }
  });

  form.addEventListener('submit', saveEntry);
  form.addEventListener('input', event => {
    if (!event.target.matches('[data-money]')) return;
    const digits = parseMoney(event.target.value);
    event.target.value = digits ? digits.toLocaleString('id-ID') : '';
  });
  $('#importFile').addEventListener('change', event => {
    importData(event.target.files[0]);
    event.target.value = '';
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !sheet.hidden) closeSheet();
  });

  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
