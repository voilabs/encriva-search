# The deployer (deploy/deployer.ts). Its only network is an internal one shared with Tor: no route out.
FROM oven/bun:1.3-alpine
RUN apk add --no-cache skopeo docker-cli docker-cli-compose
WORKDIR /app
COPY deployer.ts ./
ENV HOME=/work TMPDIR=/work
RUN mkdir -p /work
EXPOSE 9400
# Absolute: docker-compose.yml sets the working folder to the compose folder.
CMD ["bun", "/app/deployer.ts"]
