#!/bin/sh
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  exec python3 iniciar-curso.py
fi
printf '%s\n' 'Para iniciar el curso localmente necesitas Python 3. También puedes abrir index.html y ver las clases desde los enlaces a YouTube.'
read -r answer
