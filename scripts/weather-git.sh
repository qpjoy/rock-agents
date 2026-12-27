#!/usr/bin/env bash
# 服务器专用。日常的 pull 由本克隆的 post-merge 通知 Compose。
set -euo pipefail
umask 077
fail() { printf '错误：%s\n' "$*" >&2; exit 1; }

action=${1:-}
old=
if [[ $action == migrate ]]; then
  [[ $# == 2 && -d $2 ]] || fail "用法：bash deploy.sh migrate /旧版解压目录"
  old=$(cd "$2" && pwd -P)
fi
cd "$(dirname "$0")/.."
app=02_agents/observability
state=$app/data/weather
[[ -d .git && $(git rev-parse --show-toplevel) == "$(pwd -P)" ]] || fail "请使用单独克隆的服务器仓库"
if git config --get core.hooksPath >/dev/null; then
  fail "检测到自定义 core.hooksPath，未修改。请手动执行 git pull --ff-only && bash deploy.sh up"
fi
hook=.git/hooks/post-merge
# 只在这个克隆主动安装。不会写入 Git 跟踪的文件或改变其他仓库的 hooks。
hook_text=$(cat <<'HOOK'
#!/usr/bin/env bash
# rock-weather managed post-merge v1
set -eu
[[ $(git symbolic-ref -q HEAD) == refs/heads/main ]] || exit 0
# 不在其他分支、手动合入本地提交或远端不匹配时部署。
if [[ $(git rev-parse HEAD) != "$(git rev-parse --verify refs/remotes/origin/main)" ]]; then
  echo "天气服务未更新，当前提交与 origin/main 不一致。" >&2
  exit 1
fi
if ! bash scripts/weather-git.sh apply; then
  echo "Git 已更新，天气服务部署失败。排查后运行 bash deploy.sh git-enable 重试。" >&2
  exit 1
fi
HOOK
)
if [[ -e $hook || -L $hook ]]; then
  [[ -f $hook && ! -L $hook && $(cat "$hook") == "$hook_text" ]] ||
    fail "已有其他 post-merge，未覆盖。可手动执行 git pull --ff-only && bash deploy.sh up"
fi
if [[ $action == git-disable ]]; then
  if [[ -f $hook ]]; then mv "$hook" "$hook.disabled.$(date +%s)"; fi
  echo "已关闭此仓库拉取后的自动部署，运行中的服务未改动。"
  exit 0
fi

case "$action" in migrate|git-enable|apply) ;; *) fail "不支持的 Git 部署动作" ;; esac
[[ $(git symbolic-ref -q HEAD) == refs/heads/main ]] || fail "只允许在服务器的 main 分支启用"
revision=$(git rev-parse --verify HEAD)
[[ $revision == "$(git rev-parse --verify refs/remotes/origin/main)" ]] || fail "服务器 main 与 origin/main 不一致，请先核对"
changes=$(git status --porcelain --untracked-files=normal -- deploy.sh scripts/weather-git.sh "$app")
[[ -z $changes ]] || fail "部署文件有本地改动，请先 git status 查看。不会覆盖"
for file in .env "$app/.env" "$state/stack.env" "$state/login.txt" "$state/tls/server.key" "$state/tls/server.crt"; do
  git check-ignore -q -- "$file" || fail "配置文件未被 Git 忽略，请核对 $file"
done

# 此入口只接管已部署的项目，避免在错误的 Docker 主机上初始化空数据库。
for service in postgres redis clickhouse minio; do
  volume="rock-weather_$service"
  owner=$(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}}' "$volume") ||
    fail "未找到 $volume，请检查旧项目名、Docker 上下文和登录用户"
  [[ $owner == rock-weather ]] || fail "数据卷 $volume 不属于 rock-weather"
done

if [[ $action == migrate ]]; then
  [[ -f $old/compose.yaml && -f $old/deploy.sh ]] || fail "参数应指向旧版服务端解压目录"
  src=$old/data/weather
  [[ ! -e $state && ! -L $state && ! -e $app/.env && ! -L $app/.env && ! -e .env ]] ||
    fail "新仓库已有配置，拒绝覆盖。已完成复制时请核对后执行 bash deploy.sh git-enable"
  for name in stack.env login.txt tls/server.crt tls/server.key; do
    [[ -s $src/$name && -f $src/$name ]] || fail "旧配置缺少 data/weather/$name，未迁移"
  done
  grep -q '^ROCK_URL=https\?://' "$src/stack.env" || fail "旧配置无有效的 ROCK_URL"
  gateway=$(docker ps -aq --filter label=com.docker.compose.project=rock-weather --filter label=com.docker.compose.service=gateway)
  if [[ -n $gateway ]]; then
    previous=$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$gateway")
    [[ $previous -ef $old ]] || fail "当前网关不属于指定旧目录，请用原部署目录并确认 Docker 上下文"
  fi
  mkdir -p "$state/tls"
  cp "$src/stack.env" "$src/login.txt" "$state/"
  cp "$src/tls/server.crt" "$src/tls/server.key" "$state/tls/"
  if [[ -f $old/.env ]]; then
    cp "$old/.env" "$app/.env"
  else
    cp "$app/.env.example" "$app/.env"
    echo "旧目录没有 .env，已使用模拟模型模板。"
  fi
  echo "配置复制完成，原目录和数据卷均保留。"
fi

[[ -s $state/stack.env && -s $state/tls/server.crt && -s $state/tls/server.key ]] ||
  fail "找不到本仓库对应的部署配置，旧包请先使用 migrate"
echo "开始部署 main ${revision:0:12}"
bash deploy.sh up
if [[ $action != apply ]]; then
  mkdir -p .git/hooks
  if [[ ! -e $hook ]]; then
    (set -C; printf '%s\n' "$hook_text" > "$hook")
  fi
  chmod 700 "$hook"
  echo "已启用本仓库 main 拉取后的自动部署。下次执行 git pull --ff-only"
fi
printf '%s\n' "$revision" > "$state/deployed-revision"
echo "部署验收通过 main ${revision:0:12}"
