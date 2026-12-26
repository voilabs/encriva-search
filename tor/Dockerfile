FROM alpine:3.22
RUN apk add --no-cache tor
COPY torrc /etc/tor/torrc
COPY entrypoint.sh /entrypoint.sh
# CRLF-safe (the file may be checked out on Windows); /onion holds only the public onion address,
# shared read-only with the Encriva container (a named volume takes this owner when first made).
RUN sed -i 's/\r$//' /entrypoint.sh && chmod 755 /entrypoint.sh \
 && mkdir -p /onion && chown tor:tor /onion && chmod 755 /onion
USER tor
EXPOSE 8118
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s \
  CMD nc -z 127.0.0.1 8118 || exit 1
CMD ["/entrypoint.sh"]
