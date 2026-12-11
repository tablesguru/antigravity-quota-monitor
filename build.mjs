import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Bundle client UI into a single self-contained app.html
const uiResult = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src', 'app.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  target: ['es2022'],
});

const js = uiResult.outputFiles[0].text;

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Quota Monitor</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: var(--color-background-primary, #19191b);
    --bg-card: var(--color-background-secondary, #232326);
    --bg-track: var(--color-background-tertiary, rgba(140, 140, 150, 0.28));
    --fg: var(--color-text-primary, #f4f4f5);
    --fg-muted: var(--color-text-secondary, #9a9aa3);
    --border: var(--color-border-primary, rgba(161, 161, 170, 0.16));
    --pace-blue: #00b4ff;
    --surplus: #10d998;
    --warn: var(--color-text-warning, #f59e0b);
    --danger: var(--color-text-danger, #ef4444);
    --tick-color: #d4d4d8;
    --font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  }

  [data-theme="light"] {
    --bg-track: rgba(120, 120, 130, 0.22);
    --pace-blue: #0284c7;
    --surplus: #059669;
    --tick-color: #3f3f46;
  }

  * { box-sizing: border-box; }

  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font);
    font-size: 13px;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
  }

  #root {
    max-width: 640px;
    margin: 0 auto;
    padding: 12px 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .title-wrap h1 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .dot.live { background: var(--surplus); }
  .dot.loading { background: var(--warn); animation: pulse 1s infinite; }
  .dot.err { background: var(--danger); }

  .controls {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .select, .btn {
    background: var(--bg-card);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 6px;
    font-family: inherit;
    font-size: 12px;
    height: 26px;
    cursor: pointer;
  }

  .select { padding: 0 6px; }

  .btn {
    width: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }

  .btn:hover:not(:disabled), .select:hover {
    border-color: var(--fg-muted);
  }

  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .spin-icon {
    display: inline-block;
    font-size: 14px;
    line-height: 1;
  }

  .spinning { animation: spin 0.8s linear infinite; }

  .main {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .card {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 13px 14px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .group-header h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-muted);
    letter-spacing: 0.01em;
  }

  .buckets {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .bucket {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .bucket-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .bucket-label {
    font-size: 14px;
    font-weight: 500;
    color: var(--fg);
  }

  .bucket-pct {
    font-size: 14px;
    font-weight: 500;
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
  }

  .seg-bar-wrap {
    position: relative;
    padding: 4px 0;
  }

  .seg-bar {
    display: flex;
    gap: 4px;
    width: 100%;
    height: 8px;
  }

  .seg-track {
    flex: 1;
    height: 100%;
    border-radius: 999px;
    background: var(--bg-track);
    overflow: hidden;
  }

  .seg-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.35s ease;
  }

  .seg-fill.pace-blue { background: var(--pace-blue); }
  .seg-fill.warning { background: var(--warn); }
  .seg-fill.danger { background: var(--danger); }

  .pace-line {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2.5px;
    border-radius: 2px;
    background: var(--tick-color);
    transform: translateX(-50%);
    pointer-events: none;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
    z-index: 2;
  }

  .bucket-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    gap: 8px;
  }

  .reset-info {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
  }

  .reset-icon {
    font-size: 13px;
    opacity: 0.85;
  }

  .pace-badge {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .pace-badge.surplus { color: var(--surplus); }
  .pace-badge.deficit { color: var(--warn); }
  .pace-badge.even { color: var(--fg-muted); }

  .models-list {
    font-size: 11px;
    color: var(--fg-muted);
    border-top: 1px solid var(--border);
    padding-top: 9px;
    line-height: 1.45;
  }

  .error-card { border-color: var(--danger); }
  .error-title { font-weight: 600; color: var(--danger); }
  .error-text { font-size: 12px; color: var(--fg-muted); word-break: break-word; }

  .empty {
    text-align: center;
    padding: 24px 12px;
    color: var(--fg-muted);
  }

  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: var(--fg-muted);
    padding: 0 2px;
  }

  .legend {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .legend-tick {
    display: inline-block;
    width: 2.5px;
    height: 11px;
    border-radius: 2px;
    background: var(--tick-color);
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`;

fs.writeFileSync(path.join(__dirname, 'app.html'), html, 'utf8');
console.log('Built app.html:', html.length, 'bytes');

// 2. Bundle MCP server into a zero-dependency dist/server.cjs
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
await esbuild.build({
  entryPoints: [path.join(__dirname, 'server.mjs')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  minify: true,
  target: ['node18'],
  outfile: path.join(__dirname, 'dist', 'server.cjs'),
});

const serverSize = fs.statSync(path.join(__dirname, 'dist', 'server.cjs')).size;
console.log('Built dist/server.cjs:', serverSize, 'bytes');
