# House Inventory Logger

A standalone, phone-friendly inventory logger for year-end household inventory. It is intentionally separate from the existing Amazon Buy Trigger app.

## Features

- Scan UPC/EAN barcodes with a phone camera when the browser supports `BarcodeDetector`.
- Enter a UPC manually when camera scanning is unavailable.
- Look up product name, brand, and category from Open Food Facts when a match exists; all fields remain editable.
- Enter quantity and your own cost basis per unit; the row total is calculated automatically.
- Keep data in browser `localStorage` on the device where it is entered.
- Import an existing `.csv`, `.xlsx`, or `.xls` file and merge matching UPCs.
- Export an Excel workbook when the SheetJS CDN is available, with CSV fallback support.

## Run locally

From this folder, run:

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```

Open `http://localhost:8080` on the laptop. A phone on the same Wi-Fi can reach it at the laptop's local IP address, but phone browsers commonly block camera access on plain `http://` pages. For camera scanning, use the free hosted version below or a secure local tunnel such as `cloudflared tunnel --url http://localhost:8080`.

## Free hosting

The folder is static and can be hosted for free on GitHub Pages, Netlify Drop, Cloudflare Pages, or any other static host. Upload the contents of `inventory-logger` as the site root. The easiest option is to drag this folder into Netlify Drop; the resulting HTTPS URL can be opened on your phone and will allow camera permission. Keep in mind that browser storage is device-specific: an inventory entered on the phone is not automatically shared with the laptop. Export from one device and import on the other when needed.

## Import columns

The importer recognizes common names such as `UPC`, `Barcode`, `GTIN`, `Description`, `Product`, `Quantity`, `Qty`, `Cost Per Unit`, `Unit Cost`, `Total Cost`, `Brand`, and `Category`.

Product lookup is best-effort and depends on the public Open Food Facts catalog. For products that are not in that catalog, type or paste the description manually.
