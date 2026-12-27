# The image of the demo. Bloodoath itself is a library and has none.
#
# The Blood compiler needs glibc, so it can't run on Alpine. The WebAssembly build needs LLVM 21.
FROM docker.io/debian:forky-slim@sha256:bb5ddb306e3f22778718ecf5a431d5238d01301ff307429a3f0ca9f3fbd0015c AS tools
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clang curl git lld musl-dev
WORKDIR /opt/blood
RUN set -eu; case "$TARGETARCH" in \
      amd64) arch=x86_64; sha=0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84 ;; \
      arm64) arch=arm64; sha=68a0dd09f4386ee8a39c4120857e015fc94afa1830ca98341bb7a0fb294b2249 ;; \
      *) exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/anomalyco/blood/releases/download/v0.0.25/blood-0.0.25-linux-${arch}.tar.gz" -o blood.tar.gz; \
    echo "$sha  blood.tar.gz" | sha256sum -c -; \
    tar xzf blood.tar.gz; rm blood.tar.gz
ENV PATH=/opt/blood:$PATH BLOOD_CPU=generic
WORKDIR /src
COPY workspace.blood package.lock ./
COPY packages/ packages/
COPY demo/ demo/

# The demo in the browser: our view as WebAssembly, and the unchanged JavaScript of `ui.web`.
FROM tools AS iris-build
RUN --mount=type=cache,target=/root/.cache/blood,sharing=locked \
    set -eu; \
    blood pkg fetch; \
    mkdir /iris; \
    blood build iris --release --opt s --cdylib --target wasm32-unknown-unknown -o /iris/surface.wasm; \
    host=$(find .blood /root/.cache/blood -path '*js/host.js' | sed -n 1p); \
    for file in abi trap host window render editor; do cp "$(dirname "$host")/$file.js" /iris/; done; \
    cp "$(find .blood /root/.cache/blood -path '*linux/shaders.wgsl.inc' | sed -n 1p)" /iris/ui.wgsl; \
    cp demo/iris/web/* /iris/; \
    chmod -R a+rX /iris

# Only scripts/build-iris.sh uses this stage, to copy the files out. Nothing runs in it.
FROM scratch AS iris
COPY --from=iris-build /iris/ /

FROM tools AS build
RUN --mount=type=cache,target=/root/.cache/blood,sharing=locked \
    set -eu; \
    blood pkg fetch; \
    blood build heart.main --release --target "$(uname -m)-unknown-linux-musl" -o /oath-demo; \
    strip /oath-demo; \
    mkdir /licenses; \
    for file in $(find packages demo -name NOTICE); do cp "$file" "/licenses/NOTICE-$(basename "$(dirname "$file")")"; done

FROM docker.io/alpine:3@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
RUN addgroup -g 65532 oath && adduser -D -u 65532 -G oath oath && chmod 700 /home/oath
COPY --from=build /oath-demo /usr/local/bin/oath-demo
COPY --from=build /licenses/ /usr/share/licenses/oath-demo/
COPY LICENSE NOTICE /usr/share/licenses/oath-demo/
COPY --from=iris-build /iris/ /usr/share/oath-demo/iris/
ENV OATH_ASSETS_DIR=/usr/share/oath-demo/iris
# This is the user oath. Kubernetes can only verify that a user is not root by its number.
USER 65532:65532
WORKDIR /home/oath
EXPOSE 8080 9000
ENTRYPOINT ["oath-demo"]
CMD ["start"]
