#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo '请在电脑上安装 Node.js 22'; exit 1; }
if [[ ! -d node_modules/@langfuse/otel ]]; then npm ci --no-audit --no-fund --ignore-scripts; fi
NODE_EXTRA_CA_CERTS="$PWD/server.crt" node send.js
