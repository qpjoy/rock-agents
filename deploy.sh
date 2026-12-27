#!/usr/bin/env bash
# 仓库根目录和独立部署包共用同一份天气助手部署脚本。
set -eu
root=$(cd "$(dirname "$0")" && pwd -P)
case "${1:-help}" in
  migrate|git-enable|git-disable)
    exec bash "$root/scripts/weather-git.sh" "$@" ;;
  help|-h|--help)
    echo '仅在服务器的 Git 仓库根目录执行'
    echo 'bash deploy.sh migrate /旧版解压目录     # 复制配置、复用数据卷并启用拉取后部署'
    echo 'bash deploy.sh git-enable                # 已迁移或已用 Git 部署的服务器'
    echo 'bash deploy.sh git-disable               # 关闭当前仓库的自动部署'
    echo ;;
esac
exec bash "$root/02_agents/observability/deploy.sh" "$@"
