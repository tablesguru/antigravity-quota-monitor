import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const APP_URI = 'ui://quota-monitor/app.html';

function resolveAppHtmlPath() {
  const candidates = [
    path.join(process.cwd(), 'app.html'),
    typeof __dirname !== 'undefined' ? path.join(__dirname, 'app.html') : null,
    typeof __dirname !== 'undefined' ? path.join(__dirname, '..', 'app.html') : null,
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function resolveAgyBinary() {
  const home = os.homedir();
  const isWin = process.platform === 'win32';
  const candidates = isWin
    ? [
        path.join(home, '.local', 'bin', 'agy.exe'),
        path.join(home, 'AppData', 'Local', 'Programs', 'agy', 'agy.exe'),
      ]
    : [
        path.join(home, '.local', 'bin', 'agy'),
        '/opt/homebrew/bin/agy',
        '/usr/local/bin/agy',
      ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return 'agy';
}

async function queryQuotas() {
  const agyBin = resolveAgyBinary();
  const extraPath =
    process.platform === 'win32'
      ? ''
      : `${path.join(os.homedir(), '.local', 'bin')}:/opt/homebrew/bin:/usr/local/bin:`;

  const { stdout } = await execFileAsync(agyBin, ['usage', '--json'], {
    timeout: 15_000,
    maxBuffer: 2 * 1024 * 1024,
    env: {
      ...process.env,
      PATH: `${extraPath}${process.env.PATH || ''}`,
    },
  });

  const parsed = JSON.parse(stdout);
  const data = parsed?.command?.data || {};
  const groups = Array.isArray(data.groups) ? data.groups : [];

  return {
    fetched_at: new Date().toISOString(),
    description: data.description || '',
    groups,
    raw_summary: parsed?.response || '',
  };
}

function summarizeQuotas(data) {
  if (!data.groups?.length) return 'No quota data available.';
  const lines = [];
  for (const g of data.groups) {
    const parts = (g.buckets || []).map((b) => {
      const pct = Math.round((b.remaining_fraction ?? 0) * 100);
      return `${b.window || b.name}: ${pct}%`;
    });
    lines.push(`${g.name}: ${parts.join(', ')}`);
  }
  return lines.join('\n');
}

const server = new McpServer({
  name: 'quota-monitor',
  version: '1.1.0',
});

server.registerResource(
  'quota-monitor-app',
  APP_URI,
  {
    title: 'Quota Monitor',
    description: 'Interactive panel showing Antigravity model usage limits.',
    mimeType: 'text/html;profile=mcp-app',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const html = fs.readFileSync(resolveAppHtmlPath(), 'utf8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
        },
      ],
    };
  },
);

async function handleQuotaTool() {
  try {
    const data = await queryQuotas();
    return {
      content: [{ type: 'text', text: summarizeQuotas(data) }],
      structuredContent: data,
    };
  } catch (err) {
    const msg = err?.stderr?.trim() || err?.message || String(err);
    return {
      isError: true,
      content: [{ type: 'text', text: `Failed to fetch quotas: ${msg}` }],
      structuredContent: {
        fetched_at: new Date().toISOString(),
        groups: [],
        error: msg,
      },
    };
  }
}

server.registerTool(
  'open_quota_monitor',
  {
    title: 'Quota Monitor',
    description: 'Open the live Antigravity model quota panel (5-hour and weekly limits).',
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Quotas' },
          { type: 'global', title: 'Quotas' },
        ],
      },
    },
  },
  handleQuotaTool,
);

server.registerTool(
  'fetch_quotas',
  {
    title: 'Fetch Quotas',
    description: 'Refresh model usage quotas from agy usage --json.',
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  handleQuotaTool,
);

const transport = new StdioServerTransport();
server.connect(transport).catch((err) => {
  console.error(err);
  process.exit(1);
});
