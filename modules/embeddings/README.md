# Embedding providers

Atlas owns provider selection. This module adapts local and hosted text encoders to a portable interface. It has no memory, graph, desktop settings or project imports. Composition in `server.mjs` supplies the selected adapter. Only the desktop passes an explicit remote setting and its separate secret. This module owns no persistent data or routes.

`embeddingProvider({mode, key, platform, transport})` returns a public non-secret `id` and `encode(texts, signal)`. The result is an ordered array of `{space, vector}` or null for missing items. Each space identifies a compatible model, revision and language when needed. Local mode calls the installed macOS Natural Language sentence models with stdin and an eight-second deadline. Chinese and English vectors occupy separate spaces. Other devices, keyword mode and unknown configurations return the keyword-only sentinel. Local failures never trigger a remote request.

Remote mode uses [OpenAI embeddings](https://developers.openai.com/api/reference/resources/embeddings/methods/create/) with text-embedding-3-small and 512 dimensions. It checks response indexes and values, rejects redirects and observes a 12-second deadline. The caller bounds the input, applies permission and redaction rules, controls caching, and can fall back to keywords. Errors and vectors stay out of stored activity.

2026-12-27 · Split vendor code from the consumer so another host can supply an encoder without Atlas. Run `node --test modules/embeddings/*.test.mjs modules/memory/retrieval.test.mjs architecture.test.mjs` with fake transports. No keys, native model downloads or network requests required.

### Index compatibility · 2026-12-27

Adapters expose model and revision to the memory consumer. Apple spaces include language and model revision with the OS release in the profile. Remote vectors carry the model name and 512-dimension profile. Atlas can offer the remote adapter when a key is configured. Local selection never falls back to remote. The portable consumer owns normalization, persistence and invalidation.

### Optional multilingual project model · 2026-12-27

Run `sh modules/embeddings/install-e5.sh` on a Mac with uv to install the pinned [quantized ONNX conversion](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78) and an isolated Python 3.12 runtime under Atlas Application Support. An optional first argument selects the host configuration directory. The installer verifies both assets against pinned SHA-256 digests. Only installation requires network access. The runtime depends on the Python interpreter used by uv. Re-run setup if the interpreter is removed.

`installedE5(configDirectory)` discovers a completed installation and exposes the optional `e5` adapter. Absent assets leave the adapter unavailable. The fixed worker receives text over stdin, limits inference to CPU and emits normalized 384-dimensional vectors. English and Chinese share the same model space. Following the [E5 model card](https://huggingface.co/intfloat/multilingual-e5-small), symmetric comparisons use the query prefix on both sides and attention-masked average pooling. A model, prefix or pooling change requires a new revision. Failures stay local. Unit tests inject the worker and use disposable model markers.
