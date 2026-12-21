#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
profile="${1:-desktop}"
case "$profile" in desktop|web) ;; *) echo 'Use desktop or web'; exit 2;; esac
home="${DSH_HOME:-$HOME/.dsh}"
dest="$home/profiles/$profile"
runtime="$home/dsh-runtimes/dsh-primary-runtime/dependencies"
if [[ ! -f "$dest/package.json" || ! -f "$runtime/pnpm/bin/pnpm.cjs" ]]; then
 echo "请先启动 DeepSeek Harness 并初始化 $profile 环境。"; exit 1
fi
export PATH="$runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
archive="dsh-ai-video-generator-0.1.4.tgz"
test -f "$archive"
backup="$(mktemp -d "$dest/domery-video-backup-XXXXXX")"
cp "$dest/package.json" "$backup"
if test -e "$dest/pnpm-lock.yaml"; then cp "$dest/pnpm-lock.yaml" "$backup"; fi
echo "配置备份 $backup"
mkdir -p "$home/dsh-ai-video-generator/packages"
saved="$home/dsh-ai-video-generator/packages/$archive"
cp "$archive" "$saved"
node "$runtime/pnpm/bin/pnpm.cjs" --dir "$dest" add -w --offline --ignore-scripts "file:$saved"
node - "$dest/package.json" <<'JS'
const fs=require('node:fs'),file=process.argv[2]
const pkg=JSON.parse(fs.readFileSync(file,'utf8'))
const bundles=pkg.dsh?.profile?.bundles
if(!Array.isArray(bundles))throw Error('Unknown profile format')
const legacy=['dsh-ai-mola-video','dsh-ai-domery-video']
const current='dsh-ai-video-generator'
const next=bundles.filter(id=>!legacy.includes(id))
if(!next.includes(current)) next.push(current)
if(JSON.stringify(next)!==JSON.stringify(bundles)){
 pkg.dsh.profile.bundles=next
 fs.writeFileSync(file+'.domery-tmp',JSON.stringify(pkg,null,2)+'\n')
 fs.renameSync(file+'.domery-tmp',file)
}
JS
for legacy in dsh-ai-mola-video dsh-ai-domery-video; do
 if node -e 'process.exit(require(process.argv[1]).dependencies?.[process.argv[2]] ? 0 : 1)' "$dest/package.json" "$legacy"; then
  node "$runtime/pnpm/bin/pnpm.cjs" --dir "$dest" remove -w --config.offline=true --config.ignore-scripts=true "$legacy"
 fi
done
echo "AI Video Generator by Domery 已安装。请重启 DeepSeek Harness，在插件设置中检查 Domery 登录状态。"
