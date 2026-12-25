# The image of the demo. Oath itself is a library and has none.
#
# The Blood compiler needs glibc, so it can't run on Alpine. The WebAssembly build needs LLVM 21.
FROM docker.io/debian:forky-slim@sha256:bb5ddb306e3f22778718ecf5a431d5238d01301ff307429a3f0ca9f3fbd0015c AS tools
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clang curl git lld musl-dev
WORKDIR /opt/blood
RUN set -eu; case "$TARGETARCH" in \
      amd64) arch=x86_64; sha=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a ;; \
      arm64) arch=arm64; sha=d91624e00ac7560d213b17b6e0e44bd147710971a15a4fbd6985bf6efb506d7e ;; \
      *) exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-linux-${arch}.tar.gz" -o blood.tar.gz; \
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
    cp demo/iris/web/* /iris/

FROM scratch AS iris
COPY --from=iris-build /iris/ /
