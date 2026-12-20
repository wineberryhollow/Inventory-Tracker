const STORAGE_KEY = 'house-inventory-logger-v1';
const state = { items: loadItems(), stream: null, detector: null, scanTimer: null, scanner: null, scanTimeout: null, quaggaActive: false };
const $ = (id) => document.getElementById(id);
const money = (value) => `$${(Number(value) || 0).toFixed(2)}`;
const integer = (value) => Math.max(0, Math.round(Number(value) || 0));
const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;'}[char]));

function loadItems() {
  try { const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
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
  const description = product.description || product.product_name || product.title || product.name || product.productName || '';
  if (!description) return false;
  $('description-input').value = description;
  $('brand-input').value = product.brands || product.brand || '';
  $('category-input').value = product.categories ? product.categories.split(',')[0].trim() : (product.category || '');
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

async function fetchLookupJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Lookup service returned ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function noteLookupError(error) {
  return /Lookup service returned \d+/.test(error?.message || '');
}

async function lookupProduct() {
  const upc = $('upc-input').value.replace(/\D/g, '');
  if (!upc) { setLookup('Enter a UPC first.', 'error'); return; }
  $('upc-input').value = upc; setLookup('Looking up product details…');
  if (knownProducts[upc]) {
    fillProductDetails(knownProducts[upc], 'Inventory Tracker catalog');
    return;
  }
  let serviceWorked = false;
  try {
    const data = await fetchLookupJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(upc)}.json`);
    serviceWorked = true;
    if (data.status === 1 && data.product) { fillProductDetails(data.product, 'Open Food Facts'); return; }
  } catch (error) { if (noteLookupError(error)) serviceWorked = true; }
  try {
    const data = await fetchLookupJson(`https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(upc)}.json`);
    serviceWorked = true;
    if (data.status === 1 && data.product) { fillProductDetails(data.product, 'Open Products Facts'); return; }
  } catch (error) { if (noteLookupError(error)) serviceWorked = true; }
  try {
    const data = await fetchLookupJson(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(upc)}`);
    serviceWorked = true;
    if (data.items?.[0]) { fillProductDetails(data.items[0], 'UPCitemdb'); return; }
  } catch (error) { if (noteLookupError(error)) serviceWorked = true; }
  try {
    const data = await fetchLookupJson(`https://www.gtinsearch.org/api/items/${encodeURIComponent(upc)}`);
    serviceWorked = true;
    if (fillProductDetails(data.item || data, 'GTINsearch')) return;
  } catch (error) { if (noteLookupError(error)) serviceWorked = true; }
  setLookup(serviceWorked
    ? 'No catalog match. Search Google or enter the description manually.'
    : 'Online catalogs are unavailable. Search Google or try again later.', 'error');
}

function searchGoogleForUpc() {
  const upc = $('upc-input').value.replace(/\D/g, '');
  if (!upc) { setLookup('Enter a UPC first.', 'error'); return; }
  window.open(`https://www.google.com/search?q=${encodeURIComponent(`${upc} UPC product`)}`, '_blank', 'noopener');
}

function clearForm() { ['upc-input','description-input','brand-input','category-input','cost-input'].forEach(id => $(id).value = ''); $('quantity-input').value = '1'; $('form-error').textContent = ''; setLookup(''); updateEntryTotal(); }
function addItem() {
  const upc = $('upc-input').value.replace(/\D/g, ''); const description = $('description-input').value.trim(); const quantity = integer($('quantity-input').value); const costPerUnit = Number($('cost-input').value);
  if (!upc) { $('form-error').textContent = 'Enter or scan a UPC.'; return; }
  if (!description) { $('form-error').textContent = 'Add an item description.'; return; }
  if (quantity < 1) { $('form-error').textContent = 'Quantity must be at least 1.'; return; }
  if (!Number.isFinite(costPerUnit) || costPerUnit < 0) { $('form-error').textContent = 'Enter the cost you paid per unit.'; return; }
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
  rows.slice(1).forEach(values => { const upc = String(values[columns.upc] || '').replace(/\D/g, ''); if (!upc) return; const quantity = integer(columns.quantity >= 0 ? values[columns.quantity] : 1); const total = Number(String(columns.totalCost >= 0 ? values[columns.totalCost] : '').replace(/[$,]/g, '')); const cost = Number(String(columns.costPerUnit >= 0 ? values[columns.costPerUnit] : '').replace(/[$,]/g, '')) || (quantity ? total / quantity : 0); const item = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, upc, description: String(columns.description >= 0 ? values[columns.description] || '' : '').trim() || `UPC ${upc}`, brand: String(columns.brand >= 0 ? values[columns.brand] || '' : '').trim(), category: String(columns.category >= 0 ? values[columns.category] || '' : '').trim(), quantity: quantity || 1, costPerUnit: Number.isFinite(cost) ? cost : 0, totalCost: (quantity || 1) * (Number.isFinite(cost) ? cost : 0), updatedAt: new Date().toISOString() }; const existing = state.items.find(entry => entry.upc === upc); if (existing) { existing.quantity += item.quantity; existing.totalCost += item.totalCost; existing.costPerUnit = existing.quantity ? existing.totalCost / existing.quantity : item.costPerUnit; } else state.items.push(item); imported++; });
  saveItems(); showToast(`${imported} ${imported === 1 ? 'item' : 'items'} imported from ${filename}`);
}
function csvCell(value) { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; }
function exportFile() { const headers = ['UPC','Description','Brand','Category','Quantity','Cost Per Unit','Total Cost']; const lines = [headers, ...state.items.map(item => [item.upc,item.description,item.brand,item.category,integer(item.quantity),Number(item.costPerUnit).toFixed(2),Number(item.totalCost).toFixed(2)])].map(row => row.map(csvCell).join(',')); const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8'}); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `inventory-tracker-${new Date().toISOString().slice(0,10)}.csv`; link.click(); URL.revokeObjectURL(link.href); showToast('CSV downloaded'); }
function exportExcel() { if (!state.items.length) { showToast('Add an item before exporting'); return; } if (!window.XLSX) { exportFile(); return; } const rows = [['UPC','Description','Brand','Category','Quantity','Cost Per Unit','Total Cost'], ...state.items.map(item => [item.upc,item.description,item.brand,item.category,integer(item.quantity),Number(item.costPerUnit),Number(item.totalCost)])]; const sheet = XLSX.utils.aoa_to_sheet(rows); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Inventory'); XLSX.writeFile(book, `inventory-tracker-${new Date().toISOString().slice(0,10)}.xlsx`); showToast('Excel workbook downloaded'); }

async function handleImport(file) { try { const buffer = await file.arrayBuffer(); if (/\.xlsx?$/.test(file.name.toLowerCase())) { if (!window.XLSX) throw new Error('Excel support needs an internet connection.'); const workbook = XLSX.read(buffer, {type:'array'}); const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {header:1, defval:''}); importRows(rows, file.name); } else importRows(parseCSV(new TextDecoder().decode(buffer)), file.name); } catch (error) { showToast(error.message || 'Could not import that file.'); } $('import-file').value = ''; }

function handleDecodedBarcode(value) { const upc = String(value || '').replace(/\D/g, ''); if (upc.length < 8) return; $('upc-input').value = upc; closeScanner(); lookupProduct(); }
function handleQuaggaDetected(result) { handleDecodedBarcode(result?.codeResult?.code); }
function isChromeOnIOS() { return /CriOS/i.test(navigator.userAgent); }
async function scanBarcodePhoto(file) { if (!file || !window.Html5Qrcode) return; $('scanner-modal').hidden = false; $('scanner-message').textContent = 'Reading barcode photo…'; const photoScanner = new Html5Qrcode('scanner-reader'); try { const decoded = await photoScanner.scanFile(file, true); await photoScanner.clear(); $('barcode-photo-input').value = ''; handleDecodedBarcode(decoded); } catch { try { await photoScanner.clear(); } catch {} $('barcode-photo-input').value = ''; $('scanner-message').textContent = 'Could not read that photo. Take a closer, brighter photo of the printed barcode or type the UPC.'; } }
async function startQuagga() { return new Promise((resolve, reject) => { window.Quagga.init({ inputStream: { name: 'Live', type: 'LiveStream', target: document.querySelector('#scanner-reader'), constraints: { facingMode: 'environment', width: { min: 640, ideal: 1280 }, height: { min: 480, ideal: 720 } } }, decoder: { readers: ['upc_reader', 'upc_e_reader', 'ean_reader', 'ean_8_reader'] }, locate: true }, error => { if (error) { reject(error); return; } window.Quagga.onDetected(handleQuaggaDetected); window.Quagga.start(); state.quaggaActive = true; resolve(); }); }); }
async function openScanner() { $('scanner-modal').hidden = false; $('scanner-message').textContent = 'Starting camera…'; if (isChromeOnIOS()) { $('scanner-message').textContent = 'Use the camera to take a barcode photo…'; $('barcode-photo-input').click(); return; } state.scanTimeout = setTimeout(() => { if (!$('scanner-modal').hidden) $('scanner-message').textContent = 'No barcode found yet — try a printed UPC or type it manually.'; }, 12000); try { if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable'); if (window.Quagga) { await startQuagga(); $('scanner-message').textContent = 'Scanning…'; return; } if (window.Html5Qrcode) { state.scanner = new Html5Qrcode('scanner-reader'); const config = { fps: 12, qrbox: { width: 320, height: 180 }, disableFlip: true }; if (window.Html5QrcodeSupportedFormats) config.formatsToSupport = [Html5QrcodeSupportedFormats.UPC_A, Html5QrcodeSupportedFormats.UPC_E, Html5QrcodeSupportedFormats.EAN_13, Html5QrcodeSupportedFormats.EAN_8]; await state.scanner.start({ facingMode: 'environment' }, config, handleDecodedBarcode, () => {}); $('scanner-message').textContent = 'Scanning…'; return; } state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); $('scanner-video').hidden = false; $('scanner-video').srcObject = state.stream; if ('BarcodeDetector' in window) { state.detector = new BarcodeDetector({formats:['upc_a','upc_e','ean_13','ean_8','code_128']}); $('scanner-message').textContent = 'Scanning…'; scanLoop(); } else $('scanner-message').textContent = 'Camera scanning is unavailable in this browser. Type the UPC manually.'; } catch { $('scanner-message').textContent = 'The scanner could not start. Close this window and type the UPC manually.'; } }
async function scanLoop() { if (!$('scanner-modal').hidden && state.detector && state.stream) { try { const codes = await state.detector.detect($('scanner-video')); if (codes[0]?.rawValue) { $('upc-input').value = codes[0].rawValue.replace(/\D/g, ''); closeScanner(); lookupProduct(); return; } } catch {} state.scanTimer = requestAnimationFrame(scanLoop); } }
async function closeScanner() { if (state.scanTimer) cancelAnimationFrame(state.scanTimer); if (state.scanTimeout) clearTimeout(state.scanTimeout); if (state.quaggaActive && window.Quagga) { try { window.Quagga.offDetected(handleQuaggaDetected); window.Quagga.stop(); } catch {} state.quaggaActive = false; } if (state.scanner) { try { await state.scanner.stop(); await state.scanner.clear(); } catch {} state.scanner = null; } if (state.stream) state.stream.getTracks().forEach(track => track.stop()); state.stream = null; $('scanner-video').srcObject = null; $('scanner-video').hidden = true; $('scanner-modal').hidden = true; }

document.addEventListener('input', event => { if (['quantity-input','cost-input'].includes(event.target.id)) updateEntryTotal(); if (event.target.id === 'search-input') render(); });
$('add-button').addEventListener('click', addItem); $('lookup-button').addEventListener('click', lookupProduct); $('google-search-button').addEventListener('click', searchGoogleForUpc); $('scan-button').addEventListener('click', openScanner); $('photo-scan-button').addEventListener('click', () => $('barcode-photo-input').click()); $('barcode-photo-input').addEventListener('change', event => scanBarcodePhoto(event.target.files[0])); $('close-scanner').addEventListener('click', closeScanner); $('scanner-modal').addEventListener('click', event => { if (event.target === $('scanner-modal')) closeScanner(); }); $('upc-input').addEventListener('change', () => { $('upc-input').value = $('upc-input').value.replace(/\D/g, ''); }); $('import-file').addEventListener('change', event => { if (event.target.files[0]) handleImport(event.target.files[0]); }); $('export-button').addEventListener('click', exportExcel); $('download-button').addEventListener('click', exportExcel); $('inventory-body').addEventListener('click', event => { const button = event.target.closest('[data-delete]'); if (!button) return; state.items = state.items.filter(item => item.id !== button.dataset.delete); saveItems(); showToast('Item removed'); }); $('clear-button').addEventListener('click', () => { if (!state.items.length || confirm('Clear the entire inventory on this device?')) { state.items = []; saveItems(); showToast('Inventory cleared'); } });
render(); updateEntryTotal();
