#!/usr/bin/env bash
set -euo pipefail

# 部署节日雪宣传页到阿里云 ECS（与相册同步助手同一台服务器、同一个域名）。
# 默认发布到 https://lzhenvip.cn/FestiveSnow/
#
# 用法：
#   ./deploy-ecs.sh            上传静态文件并确保 Nginx 已配置 /FestiveSnow/
#   ./deploy-ecs.sh --dry-run  只打印将要执行的命令
#
# 可通过环境变量覆盖：
#   ECS_HOST=root@1.2.3.4 ECS_TARGET=/var/www/festivesnow/ SITE_PREFIX=/FestiveSnow/ SSH_PORT=22 ./deploy-ecs.sh

ECS_HOST="${ECS_HOST:-root@47.113.206.42}"
ECS_TARGET="${ECS_TARGET:-/var/www/festivesnow/}"
SITE_PREFIX="${SITE_PREFIX:-/FestiveSnow/}"
SSH_PORT="${SSH_PORT:-22}"
DRY_RUN=0

if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILES=(index.html tip-wechat.jpg tip-paypal.png)
DOC_FILES=(preview-christmas.png preview-spring.png preview-panel.png)

for f in "${FILES[@]}"; do
  if [[ ! -f "$SCRIPT_DIR/$f" ]]; then
    echo "缺少文件: $SCRIPT_DIR/$f" >&2
    exit 1
  fi
done
for f in "${DOC_FILES[@]}"; do
  if [[ ! -f "$SCRIPT_DIR/docs/$f" ]]; then
    echo "缺少文件: $SCRIPT_DIR/docs/$f" >&2
    exit 1
  fi
done

ensure_nginx() {
  ssh -p "$SSH_PORT" "$ECS_HOST" "SITE_PREFIX='$SITE_PREFIX' ECS_TARGET='$ECS_TARGET' python3 -" <<'PY'
import os, re, shutil, subprocess, sys, time

prefix = os.environ['SITE_PREFIX'].rstrip('/') + '/'
target = os.environ['ECS_TARGET'].rstrip('/') + '/'
conf = None
for root in ('/etc/nginx/conf.d', '/etc/nginx/sites-enabled', '/etc/nginx'):
    if not os.path.isdir(root):
        continue
    for name in sorted(os.listdir(root)):
        path = os.path.join(root, name)
        if not os.path.isfile(path) or not (name.endswith('.conf') or name == 'nginx.conf'):
            continue
        try:
            text = open(path, encoding='utf-8', errors='ignore').read()
        except OSError:
            continue
        if 'server_name' in text and 'lzhenvip.cn' in text:
            conf = path
            break
    if conf:
        break
if not conf:
    print('未找到 lzhenvip.cn 的 Nginx 配置', file=sys.stderr)
    sys.exit(1)

text = open(conf, encoding='utf-8').read()
if re.search(r'location\s+(\^~\s+)?' + re.escape(prefix) + r'\s*\{', text):
    print(f'Nginx 已包含 {prefix} 配置: {conf}')
    sys.exit(0)

def find_server_block(s):
    i = 0
    n = len(s)
    while True:
        m = re.search(r'\bserver\s*\{', s[i:])
        if not m:
            return None
        start = i + m.start()
        brace = s.find('{', start)
        depth = 0
        j = brace
        while j < n:
            c = s[j]
            if c == '#':
                nl = s.find('\n', j)
                j = n if nl < 0 else nl + 1
                continue
            if c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0:
                    break
            j += 1
        block = s[start:j + 1]
        if re.search(r'server_name[^;]*\blzhenvip\.cn\b', block):
            return brace, j
        i = j + 1

span = find_server_block(text)
if not span:
    print('未找到 lzhenvip.cn 的 server 块', file=sys.stderr)
    sys.exit(1)
close_brace = span[1]
indent = '    '
block = (
    f"\n{indent}# FestiveSnow 节日雪宣传页\n"
    f"{indent}location ^~ {prefix} {{\n"
    f"{indent}    alias {target};\n"
    f"{indent}    index index.html;\n"
    f"{indent}}}\n"
)
new_text = text[:close_brace] + block + text[close_brace:]
backup = f'{conf}.bak.{int(time.time())}'
shutil.copy2(conf, backup)
with open(conf, 'w', encoding='utf-8') as fh:
    fh.write(new_text)
check = subprocess.run(['nginx', '-t'], capture_output=True, text=True)
if check.returncode != 0:
    shutil.copy2(backup, conf)
    print('nginx -t 失败，已恢复备份:', check.stderr, file=sys.stderr)
    sys.exit(1)
reload = subprocess.run(['systemctl', 'reload', 'nginx'], capture_output=True, text=True)
if reload.returncode != 0:
    reload = subprocess.run(['nginx', '-s', 'reload'], capture_output=True, text=True)
if reload.returncode != 0:
    print('Nginx 重载失败:', reload.stderr, file=sys.stderr)
    sys.exit(1)
print(f'Nginx 已配置并重载: {conf}')
PY
}

if (( DRY_RUN )); then
  echo "ssh -p $SSH_PORT $ECS_HOST \"mkdir -p '$ECS_TARGET' '${ECS_TARGET}docs'\""
  echo "scp -P $SSH_PORT ${FILES[*]/#/$SCRIPT_DIR/} $ECS_HOST:$ECS_TARGET"
  echo "scp -P $SSH_PORT ${DOC_FILES[*]/#/$SCRIPT_DIR/docs/} $ECS_HOST:${ECS_TARGET}docs/"
  echo "ssh -p $SSH_PORT $ECS_HOST \"chmod 755 '$ECS_TARGET' '${ECS_TARGET}docs' && chmod 644 '$ECS_TARGET'index.html '$ECS_TARGET'tip-wechat.jpg '$ECS_TARGET'tip-paypal.png '${ECS_TARGET}docs/'*.png\""
  echo "# + 检查并写入 Nginx location $SITE_PREFIX -> $ECS_TARGET"
  exit 0
fi

ssh -p "$SSH_PORT" "$ECS_HOST" "mkdir -p '$ECS_TARGET' '${ECS_TARGET}docs'"
scp -P "$SSH_PORT" "${FILES[@]/#/$SCRIPT_DIR/}" "$ECS_HOST:$ECS_TARGET"
scp -P "$SSH_PORT" "${DOC_FILES[@]/#/$SCRIPT_DIR/docs/}" "$ECS_HOST:${ECS_TARGET}docs/"
ssh -p "$SSH_PORT" "$ECS_HOST" "chmod 755 '$ECS_TARGET' '${ECS_TARGET}docs' && chmod 644 '$ECS_TARGET'index.html '$ECS_TARGET'tip-wechat.jpg '$ECS_TARGET'tip-paypal.png '${ECS_TARGET}docs/'*.png"
ensure_nginx

echo "已部署到 https://lzhenvip.cn${SITE_PREFIX}"
