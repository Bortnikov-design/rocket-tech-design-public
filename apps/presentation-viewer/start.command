#!/bin/zsh
set -e
cd -- "${0:A:h}"
viewer_node=$(command -v node || true)
if [[ -z "$viewer_node" ]]; then
  viewer_node="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [[ ! -x "$viewer_node" ]]; then
  echo "Для запуска нужен Node.js. Установите его и откройте этот файл ещё раз."
  read -k 1
  exit 1
fi
if [[ ! -f dist/index.html ]]; then
  echo "Сначала выполните npm install и npm run build в папке просмотрщика."
  read -k 1
  exit 1
fi
echo "Просмотрщик: http://127.0.0.1:4173"
echo "Чтобы остановить его, закройте это окно или нажмите Ctrl+C."
"$viewer_node" server.mjs &
viewer_pid=$!
trap 'kill "$viewer_pid" 2>/dev/null || true' EXIT INT TERM
open 'http://127.0.0.1:4173'
wait "$viewer_pid"
