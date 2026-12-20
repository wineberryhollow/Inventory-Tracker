const STORAGE_KEY = 'house-inventory-logger-v1';
const UPC_CACHE_KEY = 'inventory-upcitemdb-cache-v1';
const UPC_HISTORY_KEY = 'inventory-upc-history-v1';
const state = { items: loadItems(), stream: null, detector: null, scanTimer: null, scanner: null, scanTimeout: null, quaggaActive: false, scanLocked: false, lookupInFlight: '' };
const $ = (id) => document.getElementById(id);
const money = (value) => `$${(Number(value) || 0).toFixed(2)}`;
const integer = (value) => Math.max(0, Math.round(Number(value) || 0));
const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;'}[char]));

function loadItems() {
  try { const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
function loadUpcCache() { try { const parsed = JSON.parse(localStorage.getItem(UPC_CACHE_KEY) || '{}'); return parsed && typeof parsed === 'object' ? parsed : {}; } catch { return {}; } }
function loadUpcHistory() { try { const parsed = JSON.parse(localStorage.getItem(UPC_HISTORY_KEY) || '{}'); return parsed && typeof parsed === 'object' ? parsed : {}; } catch { return {}; } }
function cleanProductDescription(value) {
  let description = String(value || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  description = description.replace(/^bring the excitement and wonder of\s+(?:the\s+)?/i, '').replace(/^experience the excitement and wonder of\s+(?:the\s+)?/i, '').replace(/^discover the excitement and wonder of\s+(?:the\s+)?/i, '');
  if (description.length > 140 || /\b(?:kids|features|great gift|compatible with|sold separately|spark creativity|encouraging active play)\b/i.test(description)) {
    const firstSentence = description.split(/[.!?](?:\s|$)/)[0].trim();
    const titleAfterWith = firstSentence.match(/\bwith\s+(?:the\s+)?(.+)$/i);
    description = titleAfterWith?.[1]?.length >= 10 ? titleAfterWith[1] : firstSentence;
  }
  description = description.replace(/\s+(?:to|for) your (?:collection|home|shelf)\b.*$/i, '').replace(/[.!?]+$/, '').trim();
  return description;
}
function productBrand(product) { return String(product.brands || product.brand || '').split(',')[0].trim(); }
function productCategory(product) { return (Array.isArray(product.categories) ? product.categories[0] : String(product.categories || product.category || '').split(',')[0]).trim(); }
function productDescription(product) {
  const raw = product.title || product.product_name || product.name || product.productName || product.description || '';
  const description = cleanProductDescription(raw);
  const brand = productBrand(product);
  return brand && description && !description.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${description}` : description;
}
function rememberUpc(upc, product, source = 'local inventory') {
  const description = productDescription(product);
  if (!upc || !description) return;
  const history = loadUpcHistory();
  history[upc] = { description, brand: productBrand(product), category: productCategory(product), source, savedAt: Date.now() };
  localStorage.setItem(UPC_HISTORY_KEY, JSON.stringify(history));
}
function cleanSavedDescriptions() {
  const cache = loadUpcCache();
  const history = loadUpcHistory();
  let changed = false;
  state.items.forEach(item => {
    const description = productDescription(cache[item.upc]?.item || history[item.upc] || item);
    if (description && description !== item.description) { item.description = description; changed = true; }
  });
  if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
}
function saveItems() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items)); render(); }
function showToast(message) { const toast = $('toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function setLookup(message, tone = '') { $('lookup-status').textContent = message; $('lookup-status').style.color = tone === 'error' ? '#e76f51' : ''; }
function unitTotal() { return integer($('quantity-input').value) * (Number($('cost-input').value) || 0); }
function updateEntryTotal() { $('entry-total').textContent = money(unitTotal()); }

function render() {
  const query = $('search-input').value.trim().toLowerCase();
  const items = state.items.filter(item => !query || [item.upc, item.description, item.brand, item.category].join(' ').toLowerCase().includes(query));
  $('upc-count').textContent = state.items.length.toLocaleString();
  $('unit-count').textContent = state.items.reduce((sum, item) => sum + integer(item.quantity), 0).toLocaleString();
  $('cost-total').textContent = money(state.items.reduce((sum, item) => sum + Number(item.totalCost || 0), 0));
  $('row-count').textContent = `${items.length.toLocaleString()} ${items.length === 1 ? 'row' : 'rows'}`;
  $('last-saved').textContent = state.items.length ? `Updated ${new Date().toLocaleDateString()}` : 'No items yet';
  const body = $('inventory-body');
  if (!items.length) { body.innerHTML = `<tr class="empty-row"><td colspan="6"><div class="empty-state"><div>⌁</div><h3>${state.items.length ? 'No items match that search.' : 'Your inventory is ready for its first scan.'}</h3><p>${state.items.length ? 'Try a different description, brand, or UPC.' : 'Use the form above, or import the file you already have.'}</p></div></td></tr>`; return; }
  body.innerHTML = items.map(item => `<tr><td><div class="item-cell"><div class="item-icon">▦</div><div><div class="item-name">${esc(item.description || 'Untitled item')}</div><div class="item-meta">${esc([item.brand, item.category].filter(Boolean).join(' · ') || 'Description entered manually')}</div></div></div></td><td class="upc-text">${esc(item.upc)}</td><td class="qty-text">${integer(item.quantity)}</td><td class="money-text">${money(item.costPerUnit)}</td><td class="total-text">${money(item.totalCost)}</td><td><button class="delete-button" data-delete="${esc(item.id)}" aria-label="Delete ${esc(item.description || item.upc)}">×</button></td></tr>`).join('');
}

function fillProductDetails(product, source) {
  const description = productDescription(product);
  if (!description) return false;
  $('description-input').value = description;
  $('brand-input').value = productBrand(product);
  $('category-input').value = productCategory(product);
  setLookup(`Product details found via ${source} · please confirm`);
  return true;
}

const knownProducts = {
  '194735424818': {
    description: 'KPop Demon Hunters Fashion Doll - Mira',
    brand: 'Mattel',
    category: 'Toys'
  }
};

async function fetchLookupJson(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal
    });
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const error = new Error(`${data?.code || 'Lookup service returned'} ${response.status}`);
      error.code = data?.code;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function lookupProduct() {
  const upc = $('upc-input').value.replace(/\D/g, '');
  if (!upc) { setLookup('Enter a UPC first.', 'error'); return; }
  $('upc-input').value = upc; setLookup('Looking up product details…');
  if (knownProducts[upc]) {
    fillProductDetails(knownProducts[upc], 'Inventory Tracker catalog');
    return;
  }
  const savedItem = state.items.find(item => item.upc === upc && item.description && item.description !== `UPC ${upc}`);
  if (savedItem) {
    rememberUpc(upc, savedItem, 'your saved inventory');
    fillProductDetails(savedItem, 'your saved inventory');
    return;
  }
  const history = loadUpcHistory();
  if (history[upc]?.description) {
    fillProductDetails(history[upc], 'your local UPC history');
    return;
  }
  const cache = loadUpcCache();
  if (cache[upc]?.item) {
    rememberUpc(upc, cache[upc].item, 'UPCitemdb cache');
    fillProductDetails(cache[upc].item, 'UPCitemdb cache');
    return;
  }
  const endpoint = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(upc)}`;
  const attempts = [
    { url: `https://proxy.cors.dev/${endpoint}`, source: 'UPCitemdb via browser fallback', timeoutMs: 20000 },
    { url: endpoint, source: 'UPCitemdb' }
  ];
  if (state.lookupInFlight) return;
  state.lookupInFlight = upc;
  let lastError;
  try {
    for (const attempt of attempts) {
      try {
        const data = await fetchLookupJson(attempt.url, attempt.timeoutMs);
        if (data.code === 'OK' && data.items?.[0]) {
          cache[upc] = { item: data.items[0], savedAt: Date.now() };
          localStorage.setItem(UPC_CACHE_KEY, JSON.stringify(cache));
          rememberUpc(upc, data.items[0], attempt.source);
          fillProductDetails(data.items[0], attempt.source);
          return;
        }
        if (data.code === 'NOT_FOUND' || data.total === 0) {
          setLookup('UPCitemdb has no record for this barcode.', 'error');
          return;
        }
        lastError = new Error(data.code || 'UPCitemdb returned no item');
      } catch (error) {
        if (error.code === 'NOT_FOUND') {
          setLookup('UPCitemdb has no record for this barcode.', 'error');
          return;
        }
        lastError = error;
        if (error.code === 'TOO_FAST' || error.code === 'EXCEED_LIMIT' || /429/.test(error.message || '')) break;
      }
    }
    const isTooFast = lastError?.code === 'TOO_FAST' || /TOO_FAST/i.test(lastError?.message || '');
    const isDailyLimit = lastError?.code === 'EXCEED_LIMIT' || /EXCEED_LIMIT/i.test(lastError?.message || '');
    setLookup(isTooFast
      ? 'UPCitemdb is throttling requests. Wait about a minute before trying again.'
      : isDailyLimit
        ? 'UPCitemdb’s free daily limit has been reached. Try again tomorrow or enter the description manually.'
      : 'UPCitemdb could not be reached from this browser. Try again or enter the description manually.', 'error');
  } finally {
    state.lookupInFlight = '';
  }
}

function clearForm() { ['upc-input','description-input','brand-input','category-input','cost-input'].forEach(id => $(id).value = ''); $('quantity-input').value = '1'; $('form-error').textContent = ''; setLookup(''); updateEntryTotal(); }
function addItem() {
  const upc = $('upc-input').value.replace(/\D/g, ''); const description = $('description-input').value.trim(); const quantity = integer($('quantity-input').value); const costPerUnit = Number($('cost-input').value);
  if (!upc) { $('form-error').textContent = 'Enter or scan a UPC.'; return; }
  if (!description) { $('form-error').textContent = 'Add an item description.'; return; }
  if (quantity < 1) { $('form-error').textContent = 'Quantity must be at least 1.'; return; }
  if (!Number.isFinite(costPerUnit) || costPerUnit < 0) { $('form-error').textContent = 'Enter the cost you paid per unit.'; return; }
  rememberUpc(upc, { description, brand: $('brand-input').value.trim(), category: $('category-input').value.trim() });
  const existing = state.items.find(item => item.upc === upc);
  if (existing) { existing.quantity = integer(existing.quantity) + quantity; existing.costPerUnit = costPerUnit; existing.totalCost = existing.quantity * costPerUnit; existing.description = description; existing.brand = $('brand-input').value.trim(); existing.category = $('category-input').value.trim(); showToast('Quantity added to existing UPC'); }
  else state.items.unshift({ id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, upc, description, brand: $('brand-input').value.trim(), category: $('category-input').value.trim(), quantity, costPerUnit, totalCost: quantity * costPerUnit, updatedAt: new Date().toISOString() });
  saveItems(); clearForm(); showToast(existing ? 'Inventory updated' : 'Added to inventory');
}

function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) { const char = text[i], next = text[i + 1]; if (char === '"' && quoted && next === '"') { cell += '"'; i++; } else if (char === '"') quoted = !quoted; else if (char === ',' && !quoted) { row.push(cell); cell = ''; } else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && next === '\n') i++; row.push(cell); if (row.some(value => value.trim())) rows.push(row); row = []; cell = ''; } else cell += char; }
  if (cell || row.length) { row.push(cell); rows.push(row); } return rows;
}
function normalizeHeader(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function importRows(rows, filename) {
  if (!rows.length) throw new Error('The file has no rows.'); const headers = rows[0].map(normalizeHeader); const find = (...names) => names.map(normalizeHeader).map(name => headers.indexOf(name)).find(index => index >= 0);
  const columns = { upc: find('upc','barcode','productcode','ean','gtin'), description: find('description','itemdescription','product','productname','title','name'), quantity: find('quantity','qty','units'), costPerUnit: find('costperunit','unitcost','cost','costbasis','price'), totalCost: find('totalcost','total'), brand: find('brand'), category: find('category') };
  if (columns.upc == null || columns.upc < 0) throw new Error('Could not find a UPC or barcode column.');
  let imported = 0;
  rows.slice(1).forEach(values => { const upc = String(values[columns.upc] || '').replace(/\D/g, ''); if (!upc) return; const quantity = integer(columns.quantity >= 0 ? values[columns.quantity] : 1); const total = Number(String(columns.totalCost >= 0 ? values[columns.totalCost] : '').replace(/[$,]/g, '')); const cost = Number(String(columns.costPerUnit >= 0 ? values[columns.costPerUnit] : '').replace(/[$,]/g, '')) || (quantity ? total / quantity : 0); const item = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, upc, description: String(columns.description >= 0 ? values[columns.description] || '' : '').trim() || `UPC ${upc}`, brand: String(columns.brand >= 0 ? values[columns.brand] || '' : '').trim(), category: String(columns.category >= 0 ? values[columns.category] || '' : '').trim(), quantity: quantity || 1, costPerUnit: Number.isFinite(cost) ? cost : 0, totalCost: (quantity || 1) * (Number.isFinite(cost) ? cost : 0), updatedAt: new Date().toISOString() }; rememberUpc(upc, item, `imported from ${filename}`); const existing = state.items.find(entry => entry.upc === upc); if (existing) { existing.quantity += item.quantity; existing.totalCost += item.totalCost; existing.costPerUnit = existing.quantity ? existing.totalCost / existing.quantity : item.costPerUnit; } else state.items.push(item); imported++; });
  saveItems(); showToast(`${imported} ${imported === 1 ? 'item' : 'items'} imported from ${filename}`);
}
function csvCell(value) { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; }
function exportFile() { const headers = ['UPC','Description','Brand','Category','Quantity','Cost Per Unit','Total Cost']; const lines = [headers, ...state.items.map(item => [item.upc,item.description,item.brand,item.category,integer(item.quantity),Number(item.costPerUnit).toFixed(2),Number(item.totalCost).toFixed(2)])].map(row => row.map(csvCell).join(',')); const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8'}); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `inventory-tracker-${new Date().toISOString().slice(0,10)}.csv`; link.click(); URL.revokeObjectURL(link.href); showToast('CSV downloaded'); }
function exportExcel() { if (!state.items.length) { showToast('Add an item before exporting'); return; } if (!window.XLSX) { exportFile(); return; } const rows = [['UPC','Description','Brand','Category','Quantity','Cost Per Unit','Total Cost'], ...state.items.map(item => [item.upc,item.description,item.brand,item.category,integer(item.quantity),Number(item.costPerUnit),Number(item.totalCost)])]; const sheet = XLSX.utils.aoa_to_sheet(rows); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Inventory'); XLSX.writeFile(book, `inventory-tracker-${new Date().toISOString().slice(0,10)}.xlsx`); showToast('Excel workbook downloaded'); }

async function handleImport(file) { try { const buffer = await file.arrayBuffer(); if (/\.xlsx?$/.test(file.name.toLowerCase())) { if (!window.XLSX) throw new Error('Excel support needs an internet connection.'); const workbook = XLSX.read(buffer, {type:'array'}); const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {header:1, defval:''}); importRows(rows, file.name); } else importRows(parseCSV(new TextDecoder().decode(buffer)), file.name); } catch (error) { showToast(error.message || 'Could not import that file.'); } $('import-file').value = ''; }

function normalizeBarcode(value) { return String(value || '').replace(/\D/g, ''); }
function handleDecodedBarcode(value) { const upc = normalizeBarcode(value); if (upc.length < 8 || state.scanLocked) return; state.scanLocked = true; $('upc-input').value = upc; closeScanner(); lookupProduct(); }
function handleQuaggaDetected(result) { handleDecodedBarcode(result?.codeResult?.code); }
async function scanBarcodePhoto(file) { if (!file || !window.Html5Qrcode) return; $('scanner-modal').hidden = false; $('scanner-message').textContent = 'Reading barcode photo…'; const photoScanner = new Html5Qrcode('scanner-reader'); try { const reading = normalizeBarcode(await photoScanner.scanFile(file, true)); await photoScanner.clear(); $('barcode-photo-input').value = ''; handleDecodedBarcode(reading); } catch { try { await photoScanner.clear(); } catch {} $('barcode-photo-input').value = ''; $('scanner-message').textContent = 'Could not read that barcode. Take a closer, brighter photo or type the UPC.'; } }
async function startHtml5Scanner() { state.scanner = new Html5Qrcode('scanner-reader'); const config = { fps: 20, qrbox: (viewfinderWidth, viewfinderHeight) => { const size = Math.min(viewfinderWidth, viewfinderHeight, 320); return { width: size, height: size }; }, disableFlip: true, useBarCodeDetectorIfSupported: true }; if (window.Html5QrcodeSupportedFormats) config.formatsToSupport = [Html5QrcodeSupportedFormats.UPC_A, Html5QrcodeSupportedFormats.UPC_E, Html5QrcodeSupportedFormats.EAN_13, Html5QrcodeSupportedFormats.EAN_8]; try { await state.scanner.start({ facingMode: 'environment' }, config, handleDecodedBarcode, () => {}); } catch (error) { try { await state.scanner.clear(); } catch {} state.scanner = null; throw error; } }
async function startNativeScanner() { if (!window.BarcodeDetector) throw new Error('Native barcode detection unavailable'); state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); $('scanner-video').hidden = false; $('scanner-video').srcObject = state.stream; state.detector = new BarcodeDetector({formats:['upc_a','upc_e','ean_13','ean_8']}); scanLoop(); }
async function startQuagga() { return new Promise((resolve, reject) => { window.Quagga.init({ inputStream: { name: 'Live', type: 'LiveStream', target: document.querySelector('#scanner-reader'), constraints: { facingMode: 'environment', width: { min: 640, ideal: 1280 }, height: { min: 480, ideal: 720 } } }, decoder: { readers: ['upc_reader', 'upc_e_reader', 'ean_reader', 'ean_8_reader'] }, locate: true }, error => { if (error) { reject(error); return; } window.Quagga.onDetected(handleQuaggaDetected); window.Quagga.start(); state.quaggaActive = true; resolve(); }); }); }
async function openScanner() { $('scanner-modal').hidden = false; state.scanLocked = false; $('scanner-message').textContent = 'Starting live camera…'; state.scanTimeout = setTimeout(() => { if (!$('scanner-modal').hidden) $('scanner-message').textContent = 'No barcode found yet — keep it inside the box.'; }, 12000); try { if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable'); if (window.BarcodeDetector) { try { await startNativeScanner(); $('scanner-message').textContent = 'Scanning live… hold the barcode inside the box'; return; } catch { if (state.stream) state.stream.getTracks().forEach(track => track.stop()); state.stream = null; $('scanner-video').srcObject = null; $('scanner-video').hidden = true; } } if (window.Html5Qrcode) { try { await startHtml5Scanner(); $('scanner-message').textContent = 'Scanning live… hold the barcode inside the box'; return; } catch {} } if (window.Quagga) { await startQuagga(); $('scanner-message').textContent = 'Scanning live… hold the barcode inside the box'; return; } $('scanner-message').textContent = 'Live camera scanning is unavailable in this browser. Type the UPC manually.'; } catch { $('scanner-message').textContent = 'The live scanner could not start. Check camera permission and try again.'; } }
async function scanLoop() { if (!$('scanner-modal').hidden && state.detector && state.stream) { try { const codes = await state.detector.detect($('scanner-video')); if (codes[0]?.rawValue) handleDecodedBarcode(codes[0].rawValue); } catch {} state.scanTimer = requestAnimationFrame(scanLoop); } }
async function closeScanner() { if (state.scanTimer) cancelAnimationFrame(state.scanTimer); if (state.scanTimeout) clearTimeout(state.scanTimeout); if (state.quaggaActive && window.Quagga) { try { window.Quagga.offDetected(handleQuaggaDetected); window.Quagga.stop(); } catch {} state.quaggaActive = false; } if (state.scanner) { try { await state.scanner.stop(); await state.scanner.clear(); } catch {} state.scanner = null; } if (state.stream) state.stream.getTracks().forEach(track => track.stop()); state.stream = null; $('scanner-video').srcObject = null; $('scanner-video').hidden = true; $('scanner-modal').hidden = true; }

document.addEventListener('input', event => { if (['quantity-input','cost-input'].includes(event.target.id)) updateEntryTotal(); if (event.target.id === 'search-input') render(); });
$('add-button').addEventListener('click', addItem); $('lookup-button').addEventListener('click', lookupProduct); $('scan-button').addEventListener('click', openScanner); $('photo-scan-button').addEventListener('click', () => $('barcode-photo-input').click()); $('barcode-photo-input').addEventListener('change', event => scanBarcodePhoto(event.target.files[0])); $('close-scanner').addEventListener('click', closeScanner); $('scanner-modal').addEventListener('click', event => { if (event.target === $('scanner-modal')) closeScanner(); }); $('upc-input').addEventListener('change', () => { $('upc-input').value = $('upc-input').value.replace(/\D/g, ''); }); $('import-file').addEventListener('change', event => { if (event.target.files[0]) handleImport(event.target.files[0]); }); $('export-button').addEventListener('click', exportExcel); $('download-button').addEventListener('click', exportExcel); $('inventory-body').addEventListener('click', event => { const button = event.target.closest('[data-delete]'); if (!button) return; state.items = state.items.filter(item => item.id !== button.dataset.delete); saveItems(); showToast('Item removed'); }); $('clear-button').addEventListener('click', () => { if (!state.items.length || confirm('Clear the entire inventory on this device?')) { state.items = []; saveItems(); showToast('Inventory cleared'); } });
cleanSavedDescriptions(); render(); updateEntryTotal();
