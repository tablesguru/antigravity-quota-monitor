# Quota Monitor for Antigravity

Live model usage limits (**5-hour** and **weekly** quotas) inside the **Antigravity App** right-hand Side Panel and left sidebar — no need to dig into Settings.

## Features

- **Segmented bars**: 5 segments for the 5-hour window (1h each) and 7 segments for the weekly window (1 day each).
- **Pace marker (КПД)**: vertical line showing normal linear consumption across the current window, plus a live `запас X%` / `перерасход X%` delta.
- **Auto-refresh**: configurable (`30s`, `1m`, `5m`, or manual `↻`), adapts to Antigravity light/dark theme.
- **Zero dependencies at runtime**: pre-bundled `dist/server.cjs` + `app.html` — no `npm install` required.

## Requirements

- **Antigravity App**
- **Antigravity CLI (`agy`) `v1.5.22+`** (provides `agy usage --json`; run `agy update` if you have an older version)
- **Node.js 18+**

## Installation

### Option 1: Directly in Antigravity App (from GitHub URL)
1. Open **Customizations → Plugins** in Antigravity App.
2. Add plugin from GitHub URL:
   ```
   https://github.com/tablesguru/antigravity-quota-monitor
   ```

### Option 2: Manual clone (macOS / Linux)
```bash
git clone https://github.com/tablesguru/antigravity-quota-monitor.git ~/.gemini/config/plugins/quota-monitor
```

## Usage

1. In any conversation, open the **Overview** panel (`⌘ + ⌥ + O`) → hover **Plugins** → click **Quotas** (or click **`+`** in the Side Panel → **Quotas**).
2. Right-click the **Quotas** tab → **Pin Tab** to keep it pinned next to your chats.
3. Also available as a full-page **Quotas** item in the left sidebar.

## Building from source

```bash
npm install
node build.mjs
```
