FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-pip curl ca-certificates \
  && pip3 install --break-system-packages --no-cache-dir faster-whisper \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.mjs ./server.mjs
COPY whisper_local.py ./whisper_local.py

ENV PORT=8787
ENV WHISPER_MODEL=small
ENV WHISPER_MODEL_DIR=/data/whisper-models
ENV WHISPER_THREADS=3
EXPOSE 8787
CMD ["node", "server.mjs"]
