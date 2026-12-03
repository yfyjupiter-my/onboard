# --- Stage 1 (T8.1): compile Tailwind with the pinned standalone CLI. No Node, no CDN at runtime.
# The binary is verified against its published SHA256 (supply chain); a mismatch fails the build.
# Bump both ARGs together: sha256 from the release's sha256sums.txt (tailwindcss-linux-x64).
FROM python:3.12-slim AS css
ARG TAILWIND_VERSION=v4.3.5
ARG TAILWIND_SHA256=e47695cee3f0d90623a91f3939b08bdee610eb5ad99340adff9d4145b284d6cc
ADD --checksum=sha256:${TAILWIND_SHA256} --chmod=755 \
    https://github.com/tailwindlabs/tailwindcss/releases/download/${TAILWIND_VERSION}/tailwindcss-linux-x64 \
    /usr/local/bin/tailwindcss
WORKDIR /src
# Only what assets/tailwind.css scans (@source) — templates + our own JS, never vendor/.
COPY assets ./assets
COPY templates ./templates
COPY core/templates ./core/templates
COPY static/js ./static/js
RUN tailwindcss -i assets/tailwind.css -o static/css/app.css --minify

# --- Stage 2: runtime. Gets only the compiled app.css, not the binary.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
      curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
COPY --from=css /src/static/css/app.css static/css/app.css
RUN chmod +x entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["./entrypoint.sh"]
