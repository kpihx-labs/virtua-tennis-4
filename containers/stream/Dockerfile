FROM ubuntu:26.04@sha256:59ece4bf6b7ecc5850550e13c2703fd252715fa4b0108bddb402651f68274c4c AS downloads
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl cabextract && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL --retry 3 https://github.com/selkies-project/selkies/releases/download/2.3.2/selkies-2.3.2-x86_64-linux-gnu.tar.gz -o /tmp/selkies.tar.gz \
    && echo '781328904f983c90be4971f82d9f4202e6507c5ebc0115eda7a7620a5ef35ae1  /tmp/selkies.tar.gz' | sha256sum -c - \
    && mkdir /opt/selkies && tar -xzf /tmp/selkies.tar.gz --strip-components=1 -C /opt/selkies
ARG DXVK_VERSION
ARG DXVK_SHA256
RUN curl -fsSL --retry 3 "https://github.com/doitsujin/dxvk/releases/download/v${DXVK_VERSION}/dxvk-${DXVK_VERSION}.tar.gz" -o /tmp/dxvk.tar.gz \
    && echo "${DXVK_SHA256}  /tmp/dxvk.tar.gz" | sha256sum -c - \
    && mkdir /opt/dxvk && tar -xzf /tmp/dxvk.tar.gz --strip-components=1 -C /opt/dxvk

FROM ubuntu:26.04@sha256:59ece4bf6b7ecc5850550e13c2703fd252715fa4b0108bddb402651f68274c4c
ARG WINE_PACKAGE_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 "wine=${WINE_PACKAGE_VERSION}" "wine64=${WINE_PACKAGE_VERSION}" "libwine=${WINE_PACKAGE_VERSION}" \
    libvulkan1 mesa-vulkan-drivers mesa-va-drivers intel-media-va-driver libgl1-mesa-dri vulkan-tools \
    libpulse0 libx11-6 libxext6 libxfixes3 libxrandr2 libxtst6 libxcursor1 libxi6 libxdamage1 \
    libxkbcommon0 libxkbfile1 libgbm1 libdrm2 libegl1 libgl1 libwayland-client0 libasound2t64 \
    openssl x11-utils x11-xserver-utils openbox fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends pulseaudio-utils && rm -rf /var/lib/apt/lists/*
COPY --from=downloads /opt/selkies /opt/selkies
COPY --from=downloads /opt/dxvk /opt/dxvk
COPY scripts/inside.py scripts/session_lifetime.py /app/
EXPOSE 8080/tcp
CMD ["python3", "-B", "/app/inside.py"]
