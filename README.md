# Inventory Tracker

A standalone, phone-friendly inventory logger for year-end household inventory. It is intentionally separate from the existing Amazon Buy Trigger app.

## Features

- Scan UPC/EAN barcodes with native `BarcodeDetector` when supported, then a live `html5-qrcode` camera fallback, with Quagga2 as a final fallback.
- Enter a UPC manually when camera scanning is unavailable.
- Look up product name, brand, and category from UPCitemdb when a match exists; all fields remain editable.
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

## GitHub Pages hosting

This app is published as a static GitHub Pages site. GitHub Pages serves the HTML, CSS, and JavaScript over HTTPS, which allows supported phone browsers to request camera access.

For a separate repository named `house-inventory-logger`, the default address is:

```text
https://YOUR-GITHUB-USERNAME.github.io/house-inventory-logger/
```

If the app is inside an `inventory-logger` subfolder of a larger repository, include that folder in the URL:

```text
https://YOUR-GITHUB-USERNAME.github.io/REPOSITORY-NAME/inventory-logger/
```

To publish updates, push the changed files to the GitHub Pages source branch. GitHub automatically rebuilds the site, usually within a few minutes. A custom domain can be configured under the repository's **Settings → Pages** screen. A subdomain such as `tracker.example.com` is usually the simplest option when the main domain already hosts another website.

GitHub Pages hosts the app code, not your inventory. The repository should not contain personal inventory spreadsheets. The app stores working data in browser `localStorage`, so each device has its own copy.

## Moving inventory between devices

To continue on another device, use the app's **Download file** button on the first device, save the `.xlsx` or `.csv` file to iCloud Drive, Google Drive, Dropbox, or another cloud drive, then use **Import file** on the second device. Matching UPCs are merged into the existing inventory.

## Import columns

The importer recognizes common names such as `UPC`, `Barcode`, `GTIN`, `Description`, `Product`, `Quantity`, `Qty`, `Cost Per Unit`, `Unit Cost`, `Total Cost`, `Brand`, and `Category`.

Product lookup uses a device-local UPC history first. Successful online lookups, manually completed items, and imported rows are remembered by UPC and reused before contacting UPCitemdb. Product titles are preferred over UPCitemdb marketing descriptions, and older saved sales copy is cleaned when the app loads. New lookups use `proxy.cors.dev` to reach UPCitemdb from the browser, with a direct UPCitemdb fallback if the proxy is unavailable. UPCitemdb’s free Explorer plan allows 100 combined requests per day and up to 6 lookup requests per minute, so avoid repeatedly tapping lookup for the same code. Camera scanning uses the native `BarcodeDetector` path first when supported, then live `html5-qrcode`, with Quagga2 as a final fallback. The first successful live or photo read is accepted immediately.
