#!/usr/bin/env bash
# 在部署机上运行。整个项目只有 gateway 发布端口。
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export LC_ALL=C COPYFILE_DISABLE=1
dir=data/weather
settings=$dir/stack.env
project=rock-weather
model_file=.env
# 源码版复用仓库配置，独立部署只查解压目录。子项目的 .env 可以单独覆盖。
if [[ ! -f .env && -f ../../scripts/run.js && ../../02_agents/observability/deploy.sh -ef deploy.sh ]]; then
  model_file=../../.env
fi
action=${1:-help}
shift || true

usage() {
  cat <<'HELP'
天气助手和 Langfuse 共用一个 Compose 项目。完整仓库和服务器部署包使用相同命令。
bash deploy.sh up 192.168.1.20              # HTTPS，默认 18080
bash deploy.sh up 192.168.1.20 18080 --lan  # 仅可信内网，显式使用 HTTP
bash deploy.sh up 127.0.0.1                  # 本机练习
bash deploy.sh info                          # 入口和登录信息位置
bash deploy.sh reload                        # 修改 .env 后仅更新天气助手
bash deploy.sh client                        # 生成私密的电脑端上报包
bash deploy.sh check | demo | inspect | compare | bridge        # 健康检查 / 四次演示 / 版本对照
bash deploy.sh ps | logs | stop | start | down
HELP
}
fail() { printf '错误：%s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null || fail "缺少 $1，参阅 SERVER.md"; }
compose() {
  # Compose 负责读取 dotenv 文件，只将四个模型字段传给 weather，不执行 .env。
  local args=(-p "$project")
  if [[ -f "$model_file" ]]; then args+=(--env-file "$model_file"); fi
  # Git 更新单文件挂载时可能替换 inode，用内容变化通知 Compose 重建网关。
  export ROCK_GATEWAY_CONFIG
  ROCK_GATEWAY_CONFIG=$(cksum < nginx.conf)
  docker compose "${args[@]}" --env-file "$settings" -f compose.yaml "$@"
}
read_value() { sed -n "s/^$1=//p" "$settings"; }
random() { openssl rand -hex "$1"; }
valid_ip() {
  local octet
  [[ $1 =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  for octet in ${1//./ }; do
    [[ $octet == 0 || $octet != 0* ]] && (( 10#$octet <= 255 )) || return 1
  done
  [[ $1 != 0.* && $1 != 127.* || $1 == 127.0.0.1 ]] && (( ${1%%.*} < 224 ))
}
configure() {
  local ip=${1:-127.0.0.1} port=${2:-18080} mode=${3:-} proto=https inner=8443 bind=0.0.0.0
  if [[ $port == --lan || $port == --https ]]; then mode=$port; port=18080; fi
  valid_ip "$ip" || fail "请填写浏览器能到达的 IPv4 地址，不含协议、端口和路径"
  [[ $port =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || fail "端口必须在 1 到 65535"
  [[ $mode == "" || $mode == --https || $mode == --lan ]] && (( $# <= 3 )) || fail "参数错误，运行 bash deploy.sh help"
  if [[ $ip == 127.0.0.1 ]]; then bind=$ip; [[ -n $mode ]] || mode=--lan; fi
  if [[ $mode == --lan ]]; then
    [[ $ip =~ ^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|127\.0\.0\.1$) ]] || fail "公网 IP 必须使用 HTTPS"
    proto=http; inner=8080; bind=$ip
  fi
  need openssl
  mkdir -p "$dir/tls"
  if [[ ! -f $settings ]]; then
    if [[ -n $(docker volume ls -q --filter "label=com.docker.compose.project=$project") ]]; then
      fail "检测到旧卷但没有 stack.env，请恢复原配置或使用原部署目录"
    fi
    {
      printf 'ROCK_EMAIL=learner@example.org\nROCK_PK=pk-lf-%s\nROCK_SK=sk-lf-%s\n' "$(random 16)" "$(random 24)"
      for key in PG REDIS CH S3 SALT AUTH ENCRYPTION; do printf 'ROCK_%s=%s\n' "$key" "$(random 32)"; done
      printf 'ROCK_PASSWORD=%s\nROCK_DEMO_PASS=%s\n' "$(random 12)" "$(random 10)"
    } > "$settings.new"
    mv "$settings.new" "$settings"
  fi
  # 更换外部 IP 时保留数据库、初始用户和项目密钥，只重新生成对应的测试证书。
  if [[ ! -s $dir/tls/server.crt || ! -s $dir/tls/server.key || $(read_value ROCK_IP) != "$ip" ]]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout "$dir/tls/server.key" -out "$dir/tls/server.crt" \
      -subj "/CN=$ip" -addext "subjectAltName=IP:$ip" -addext "basicConstraints=critical,CA:FALSE" \
      -addext "extendedKeyUsage=serverAuth" 2>"$dir/cert.log" || fail "证书生成失败，需 OpenSSL 1.1.1+，参阅 $dir/cert.log"
  fi
  {
    grep -Ev '^ROCK_(IP|URL|BIND|PORT|INNER_PORT)=' "$settings"
    printf 'ROCK_IP=%s\nROCK_URL=%s://%s:%s\nROCK_BIND=%s\nROCK_PORT=%s\nROCK_INNER_PORT=%s\n' \
      "$ip" "$proto" "$ip" "$port" "$bind" "$port" "$inner"
  } > "$settings.next"
  mv "$settings.next" "$settings"
  {
    printf 'Langfuse  %s\n邮箱  %s\n密码  %s\n' "$(read_value ROCK_URL)" "$(read_value ROCK_EMAIL)" "$(read_value ROCK_PASSWORD)"
    printf '天气实验  %s/weather/\n' "$(read_value ROCK_URL)"
    if [[ $ip != 127.0.0.1 ]]; then printf '实验用户名  lab\n实验密码  %s\n' "$(read_value ROCK_DEMO_PASS)"; fi
  } > "$dir/login.txt"
}
info() {
  echo "Langfuse   $url"
  echo "天气实验   $url/weather/"
  echo "模型配置   $(cd "$(dirname "$model_file")" && pwd)/.env    改动后执行 bash deploy.sh reload"
  printf '查看登录信息   cat %q\n' "$PWD/$dir/login.txt"
  if [[ $action == info && -f $dir/deployed-revision && -d ../../.git ]]; then
    local deployed current
    deployed=$(cat "$dir/deployed-revision")
    current=$(git rev-parse HEAD)
    echo "当前代码   ${current:0:12}    上次 Git 部署验收   ${deployed:0:12}"
    if [[ $current != "$deployed" ]]; then
      echo "版本不同，检查日志后可用 bash deploy.sh git-enable 重新部署并启用自动更新。"
    fi
  fi
  if [[ $url == https:* ]]; then
    echo "教学用自签名证书。浏览器访问前核对指纹，客户端包自带证书。"
    openssl x509 -in "$dir/tls/server.crt" -noout -fingerprint -sha256
  fi
}
model_status() {
  compose exec -T weather node --input-type=module -e '
    import { modelInfo } from "./lib/model.js";
    const info=modelInfo();
    console.log(info.enabled ? "真实模型可选，默认模拟。尚未请求模型。" : "仅模拟模式。"+info.reason);'
}
health() {
  local retries=$1 host port
  port=$(read_value ROCK_PORT)
  host=$(read_value ROCK_IP)
  local opts=(-fsS --noproxy '*' --connect-timeout 2 --max-time 4)
  if [[ $url == https:* ]]; then
    opts+=(--cacert "$dir/tls/server.crt" --connect-to "$host:$port:127.0.0.1:$port")
  fi
  for ((n=0;n<retries;n++)); do
    if curl "${opts[@]}" "$url/api/public/health" 2>/dev/null | grep -q '"OK"' &&
       curl "${opts[@]}" "$url/weather/health" 2>/dev/null | grep -q '"OK"'; then
      echo "入口、Langfuse 和练习服务就绪。"
      return
    fi
    sleep 2
  done
  fail "等待入口超时。运行 bash deploy.sh ps 和 bash deploy.sh logs"
}
package_client() {
  mkdir -p "$dir/client"
  cp send.js send.sh package.json package-lock.json "$dir/client/"
  printf '/client.env\n/weather-client.tar.gz\n/node_modules/\n/server.crt\n/.env\n/.env.*\n' > "$dir/client/.gitignore"
  cp "$dir/tls/server.crt" "$dir/client/"
  {
    printf 'LANGFUSE_BASE_URL=%s\n' "$url"
    printf 'LANGFUSE_PUBLIC_KEY=%s\nLANGFUSE_SECRET_KEY=%s\n' "$(read_value ROCK_PK)" "$(read_value ROCK_SK)"
  } > "$dir/client/client.env"
  tar -C "$dir/client" -czf "$dir/weather-client.tar.gz" .gitignore send.js send.sh package.json package-lock.json server.crt client.env
  echo "$dir/weather-client.tar.gz 包含测试项目密钥。通过可信通道复制到自己的电脑，解压后运行 bash send.sh"
}
case "$action" in
  help|-h|--help) usage; exit 0 ;;
  up|config|start|stop|down|logs|ps|check|demo|inspect|compare|bridge|info|client|reload) ;;
  *) usage; exit 1 ;;
esac
if [[ $action != client && $action != info ]]; then
  need docker
  docker compose version >/dev/null || fail "需要 Docker Compose v2"
  docker info >/dev/null 2>&1 || fail "Docker 未运行或当前用户无权限"
fi
# 环境中的同名值不可覆盖这个项目的密钥和目的地址。
for key in IP URL BIND PORT INNER_PORT PG REDIS CH S3 SALT AUTH ENCRYPTION EMAIL PASSWORD PK SK DEMO_PASS; do unset "ROCK_$key"; done
unset BASE_URL API_KEY MODEL_NAME WEATHER_LIVE_ENABLED
if [[ $action == up || $action == reload ]] && [[ $model_file == .env && ! -e .env ]]; then
  cp .env.example .env
  echo "已创建 .env，未填写 API_KEY 时仅启用模拟模式。"
fi
if [[ $action == up || $action == config ]]; then
  if (( $# > 0 )) || [[ ! -f $settings ]]; then configure "$@"; fi
fi
[[ -s $settings ]] || fail "请先运行 bash deploy.sh up 服务器IP"
url=$(read_value ROCK_URL)
case "$action" in
  up)
    need curl
    compose config -q
    compose up -d --build
    health 90
    info
    model_status
    compose exec -T weather node lab.js 03 --local --case normal
    ;;
  reload)
    need curl
    compose config -q
    compose up -d --build --no-deps --force-recreate weather
    health 45
    info
    model_status
    ;;
  config) compose config -q; info ;;
  check) health 2; compose exec -T weather node lab.js 03 --local --case normal ;;
  demo) compose exec -T weather node lab.js 03 --local ;;
  inspect) compose exec -T weather node lab.js 04 --local ;;
  bridge) compose exec -T weather node lab.js call --local ;;
  compare) compose exec -T weather node lab.js 05 --local ;;
  ps) compose ps -a ;;
  logs) compose logs --tail=45 web worker weather gateway ;;
  start) compose start; health 90; info ;;
  stop|down) compose "$action" ;;
  client) package_client ;;
  info) info ;;
esac
