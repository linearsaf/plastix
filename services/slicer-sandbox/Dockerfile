FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    LIBGL_ALWAYS_SOFTWARE=1

# Runtime libraries for the Bambu Studio Linux build, plus Python for mesh checks and IPC.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl \
    libgl1 libgl1-mesa-dri libglu1-mesa libegl1 libgles2 libopengl0 \
    libgtk-3-0t64 libwebkit2gtk-4.1-0 libgomp1 libxkbcommon0 \
    libnss3 libasound2t64 libcurl4t64 libglib2.0-0t64 libsm6 libxrender1 \
    libfontconfig1 libfreetype6 libdbus-1-3 libexpat1 fonts-dejavu-core locales \
    python3 python3-venv \
    && locale-gen en_US.UTF-8 \
    && rm -rf /var/lib/apt/lists/*

ENV LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8

# Pinned Bambu Studio release (Ubuntu 24.04 AppImage), extracted so FUSE is not needed.
ARG BAMBU_STUDIO_VERSION=02.09.02.62
ARG BAMBU_STUDIO_URL=https://github.com/bambulab/BambuStudio/releases/download/v02.09.02.62/BambuStudio_ubu24-v02.09.02.62-20261124164959.AppImage
ARG BAMBU_STUDIO_SHA256=01a9d25179df6495ecb3d402628232b31a10cff1f8991f052988383adf680eea
RUN curl -fSL --retry 3 -o /tmp/BambuStudio.AppImage "${BAMBU_STUDIO_URL}" \
    && echo "${BAMBU_STUDIO_SHA256}  /tmp/BambuStudio.AppImage" | sha256sum -c - \
    && chmod +x /tmp/BambuStudio.AppImage \
    # Zero the AppImage magic in the ELF padding so binfmt emulation (amd64 on Apple Silicon) accepts it.
    && printf '\0\0\0' | dd of=/tmp/BambuStudio.AppImage bs=1 seek=8 conv=notrunc 2>/dev/null \
    && cd /opt && /tmp/BambuStudio.AppImage --appimage-extract >/dev/null \
    && mv /opt/squashfs-root /opt/bambu-studio \
    && rm -f /tmp/BambuStudio.AppImage \
    && chmod -R a+rX /opt/bambu-studio

COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt \
    && rm -f /tmp/requirements.txt

RUN groupadd --gid 10001 slicer \
    && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /tmp/home --shell /usr/sbin/nologin slicer \
    && mkdir -p /app /profiles /var/slicer-jobs /run/slicer-ipc \
    && chown 10001:10001 /var/slicer-jobs /run/slicer-ipc

WORKDIR /app
COPY profiles/ /profiles/
COPY *.py pytest.ini /app/
COPY tests/ /app/tests/

ENV PATH="/opt/venv/bin:${PATH}" \
    HOME=/tmp/home \
    BAMBU_STUDIO_VERSION=${BAMBU_STUDIO_VERSION} \
    SLICER_PROFILES_DIR=/profiles \
    SLICER_IPC_SOCKET=/run/slicer-ipc/slicer.sock \
    SLICER_JOBS_DIR=/var/slicer-jobs

USER 10001:10001
CMD ["python3", "/app/runner.py", "--serve"]
