# GFP - Business Search (dedicated OpenSearch cluster)

Kept deliberately separate from the observability OpenSearch cluster. That one
holds logs (short retention, high write rate, aggregation-heavy). This one
holds business records (long retention, moderate write rate, relevance-heavy).
Sharing a cluster mixes their sizing and retention decisions — this folder is
the "don't do that" answer.

## What runs here

| Container               | Port  | Purpose                                     |
|-------------------------|-------|---------------------------------------------|
| `gfp-search`            | 9210  | OpenSearch REST API — GFP backend hits this |
| `gfp-search-dashboards` | 5610  | OpenSearch Dashboards UI (Kibana-like)      |

Ports are intentionally different from the observability cluster's 9200/5601
so both can run on the same machine.

## Start / stop (Windows)

```bat
setup-search.bat
```

Boots the cluster and waits for it to be ready. Re-runnable.

```bat
docker compose -f docker-compose.yml down
```

Stops both containers. Data persists in the `gfp-search-data` volume.

## Wire the GFP backend to it

Edit `../backend/.env`:

```
SEARCH_ENABLED=true
SEARCH_URL=http://localhost:9210
SEARCH_INDEX_PREFIX=gfp
```

If OpenSearch runs on a different machine, replace `localhost` with its LAN IP.

## Security notes (before production)

The dev container ships with the security plugin disabled. Before production:

- Re-enable the security plugin (`DISABLE_SECURITY_PLUGIN=false`).
- Set an admin password on the OpenSearch node.
- Set `SEARCH_USERNAME` / `SEARCH_PASSWORD` in the GFP backend `.env`.
- If TLS is enabled at the cluster, set `SEARCH_VERIFY_SSL=true` and use `https://` in `SEARCH_URL`.

## Indices this cluster will host

Populated by the outbox worker inside the GFP backend — nothing to configure
here.

| Index            | Populated by                    | Used for                        |
|------------------|---------------------------------|---------------------------------|
| `gfp_records`    | Every form save (via outbox)    | Global search, per-form filters |
| `gfp_documents`  | Every document upload           | Document metadata search        |
| `gfp_masters`    | Master + code-master edits      | Instant autocomplete            |

Log search remains on the observability cluster - not this one.
