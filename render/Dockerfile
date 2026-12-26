# Isolated live renderer for SpyView: one throwaway Chromium per session, egress only through Tor.
FROM oven/bun:1.3-debian
RUN apt-get update && apt-get install -y --no-install-recommends chromium pulseaudio pulseaudio-utils fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /etc/chromium/policies/managed
COPY policy.json /etc/chromium/policies/managed/ose.json
WORKDIR /srv
COPY controller.js ./
USER bun
EXPOSE 9300
ENV XDG_RUNTIME_DIR=/tmp/xdg PULSE_SERVER=unix:/tmp/pulse/native
CMD ["bun", "controller.js"]
