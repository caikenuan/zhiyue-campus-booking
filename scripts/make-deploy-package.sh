#!/usr/bin/env bash
# 生成离线部署包：用于服务器无法访问 GitHub 时直接上传。
# 用法：bash scripts/make-deploy-package.sh [输出路径]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAMP="$(date +%Y%m%d-%H%M)"
OUT="${1:-$ROOT/dist-packages/zhiyue-deploy-$STAMP.tar.gz}"

mkdir -p "$(dirname "$OUT")"

# 排除依赖、密钥、上传文件、Git 历史和体积较大的文档附件。
# 保留 frontend/admin/dist：服务器不装 Node 也能直接托管管理端。
tar -czf "$OUT" \
  -C "$ROOT" \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='backend/uploads' \
  --exclude='backend/.env' \
  --exclude='deploy/.env' \
  --exclude='deploy/certbot' \
  --exclude='dist-packages' \
  --exclude='*.docx' \
  --exclude='*.pptx' \
  --exclude='*.pdf' \
  --exclude='docs/验收截图' \
  --exclude='frontend/admin/node_modules' \
  backend database deploy docs README.md render.yaml frontend/admin frontend/mini-program scripts

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$OUT" > "$OUT.sha256"
  echo "SHA256: $(cat "$OUT.sha256")"
fi

echo "部署包已生成：$OUT"
echo "大小：$(du -h "$OUT" | cut -f1)"
