# =====================================================
# AccessPilot – Root Makefile
# Shortcuts for local dev and GCP deployment
# =====================================================

# Load .env in server directory if it exists
-include server/.env
export

# Cloud config (override via env or server/.env)
GCLOUD_PROJECT   ?= your-gcp-project-id
GCLOUD_REGION    ?= us-central1
CLOUD_RUN_SERVICE ?= accesspilot-server
IMAGE            ?= gcr.io/$(GCLOUD_PROJECT)/$(CLOUD_RUN_SERVICE)

# ── Local development ─────────────────────────────────

.PHONY: install
install:							## Install all dependencies
	cd extension && npm install
	cd server    && npm install

.PHONY: dev-server
dev-server:							## Start backend in watch mode
	cd server && npm run dev

.PHONY: build-extension
build-extension:					## Build Chrome extension into extension/dist
	cd extension && npm run build

.PHONY: dev-extension
dev-extension:						## Build extension in watch mode
	cd extension && npm run dev

.PHONY: dev
dev:								## Start server + extension watch (requires tmux or two terminals)
	@echo "Run these in separate terminals:"
	@echo "  make dev-server"
	@echo "  make dev-extension"

# ── Testing ───────────────────────────────────────────

.PHONY: test-plan
test-plan:							## Quick smoke-test: POST /plan to local server
	curl -s -X POST http://localhost:8080/plan \
	  -H "Content-Type: application/json" \
	  -d '{"commandText":"scroll down","screenshotBase64":"","url":"https://example.com"}' \
	  | python3 -m json.tool

.PHONY: test-health
test-health:						## Check server health
	curl -s http://localhost:8080/healthz | python3 -m json.tool

# ── Docker ────────────────────────────────────────────

.PHONY: docker-build
docker-build:						## Build Docker image for Cloud Run
	docker build -t $(IMAGE) ./server

.PHONY: docker-run
docker-run:							## Run Docker image locally (set GEMINI_API_KEY in server/.env)
	docker run --rm -p 8080:8080 \
	  --env-file server/.env \
	  $(IMAGE)

# ── Google Cloud Deploy ───────────────────────────────

.PHONY: gcloud-setup
gcloud-setup:						## Configure gcloud project
	gcloud config set project $(GCLOUD_PROJECT)
	gcloud services enable run.googleapis.com \
	                       cloudbuild.googleapis.com \
	                       containerregistry.googleapis.com \
	                       aiplatform.googleapis.com

.PHONY: deploy
deploy:								## Build + deploy to Cloud Run (requires gcloud auth)
	gcloud builds submit ./server \
	  --tag $(IMAGE) \
	  --project $(GCLOUD_PROJECT)
	gcloud run deploy $(CLOUD_RUN_SERVICE) \
	  --image $(IMAGE) \
	  --platform managed \
	  --region $(GCLOUD_REGION) \
	  --allow-unauthenticated \
	  --set-env-vars GEMINI_API_KEY=$(GEMINI_API_KEY),GEMINI_MODEL=gemini-1.5-flash \
	  --port 8080 \
	  --project $(GCLOUD_PROJECT)
	@echo "✅ Deployed! Copy the Cloud Run URL into the extension's Backend URL field."

.PHONY: deploy-url
deploy-url:							## Print the Cloud Run service URL
	gcloud run services describe $(CLOUD_RUN_SERVICE) \
	  --region $(GCLOUD_REGION) \
	  --format "value(status.url)" \
	  --project $(GCLOUD_PROJECT)

# ── Help ──────────────────────────────────────────────
.PHONY: help
help:								## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'
