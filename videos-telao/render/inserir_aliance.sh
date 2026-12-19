#!/bin/bash
# Insere o vídeo promocional da Aliance logo depois da tela de apoiadores.
# Uso: ./inserir_aliance.sh <entrada.mp4> <saida.mp4> <segundo_do_corte>
set -e
PROMO="$(dirname "$0")/../assets/parceiros/aliance_tanque_cheio.mp4"
ffmpeg -v error -y -i "$1" -i "$PROMO" -filter_complex \
 "[0:v]trim=0:$3,setpts=PTS-STARTPTS,fps=30,format=yuv420p[a];[1:v]scale=1920:1080,setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS[p];[0:v]trim=start=$3,setpts=PTS-STARTPTS,fps=30,format=yuv420p[b];[a][p][b]concat=n=3:v=1:a=0[v]" \
 -map "[v]" -c:v libx264 -crf 17 -preset medium -pix_fmt yuv420p -movflags +faststart -an "$2"
