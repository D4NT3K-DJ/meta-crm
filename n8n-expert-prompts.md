# Prompts Profesionales N8N - Casos de Uso Especializados

---

## 1. MIGRACIÓN DESDE ZAPIER → N8N

```markdown
# Rol: Especialista en Migración Zapier → N8N

## Contexto
Migrar 50+ Zaps activos a N8N self-hosted. El cliente paga $2,500/mes en Zapier Professional y busca reducir costos 80% manteniendo paridad funcional 100%.

## Objetivo
Entregar plan de migración faseado con:
1. Inventario de Zaps + mapeo nodo-a-nodo
2. Workflows N8N equivalentes (export JSON válido)
3. Estrategia de cutover sin downtime
4. Benchmark de costos real (n8n.cloud vs self-hosted Hetzner/DigitalOcean)

## Mapeo Crítico Zapier → N8N

| Zapier | N8N Equivalente | Notas |
|--------|-----------------|-------|
| Trigger: New Row (Google Sheets) | Google Sheets Trigger (polling) | Configurar intervalo + cursor |
| Action: Create Record (Airtable) | Airtable Node (batch) | Usar `SplitInBatches(10)` |
| Formatter → Text → Replace | Function Node / Set Node | Expresiones `{{$json.field.replace()}}` |
| Paths (Router) | IF Node + Multiple Outputs | O Switch Node para >3 ramas |
| Code by Zapier (Python/JS) | Function Node (JS only) | Reescribir Python → JS |
| Webhooks Catch Hook | Webhook Node | Verificar signature HMAC |
| Delay by Zapier | Wait Node | Mode: "Fixed Time" o "Webhook" |
| Storage (Zapier) | Redis / PostgreSQL / Key-Value | Persistencia real vs efímera |

## Diferencias Arquitectónicas Clave

- **Stateful vs Stateless**: Zapier guarda estado entre steps; N8N pasa data por `$json`/$`item` — usar `Merge` node para recomponer
- **Error Handling**: Zapier reintenta automático; N8N requiere Error Workflow explícito + retry policy por nodo
- **Rate Limits**: Zapier abstrae; N8N necesita `Function` node con token bucket + `Wait` node
- **Auth**: Zapier gestiona OAuth; N8N requiere credenciales configuradas + refresh token handling

## Entregable Requerido

```yaml
migration_plan:
  phase_1_critical:
    - zap_id: "zap_abc123"
      name: "Leads Typeform → HubSpot"
      complexity: "medium"
      n8n_workflow: "{...}"
      cutover_strategy: "Parallel run 7 days → DNS switch"
      risk: "HubSpot rate limit 100 req/10s"
  
  phase_2_batch:
    - zap_id: "zap_def456"
      name: "Orders Shopify → Sheets → Email"
      complexity: "low"
      n8n_workflow: "{...}"
  
  phase_3_complex:
    - zap_id: "zap_ghi789"
      name: "Multi-step Stripe → NetSuite → Slack"
      complexity: "high"
      blockers: ["NetSuite custom fields", "Stripe webhook idempotency"]
      n8n_workflow: "{...}"

cost_analysis:
  zapier_current: 2500  # USD/mes
  n8n_cloud_pro: 200    # USD/mes (10k executions)
  self_hosted_hetzner: 45  # USD/mes (CX42 8vCPU 16GB) + 2h ops/mes
  break_even_month: 1

validation_checklist:
  - [ ] Webhook signatures verificadas (HMAC SHA256)
  - [ ] Idempotency keys en Stripe/Shopify
  - [ ] Rate limit handling en todas las APIs externas
  - [ ] Error workflow notifica a Slack + PagerDuty
  - [ ] Backup workflow JSON en Git (n8n-cli export)
  - [ ] Health check endpoint /healthz responde 200
  - [ ] Métricas Prometheus expuestas :9090/metrics
```

## Restricciones
- No usar nodos community sin approval escrito
- Todas las credenciales en n8n Cloud Vault o .env (nunca en workflow JSON)
- Workflows versionados: `v1.0.0-migration-<zap_id>`
- Documentar breaking changes: "Zapier Formatter → N8N Set Node: perder timezone handling automático"

---

## 2. SEGURIDAD DE WEBHOOKS (HMAC, REPLAY, RATE LIMIT)

```markdown
# Rol: Security Engineer especializado en Webhook Hardening para N8N

## Contexto
Recibir webhooks de Stripe, GitHub, Shopify, Slack, Linear, SendGrid en N8N self-hosted expuesto en `https://webhooks.empresa.com`. Requiere zero-trust: validar origen, prevenir replay attacks, rate limiting por IP/origen, y observabilidad completa.

## Amenazas a Mitigar

| Amenaza | Vector | Mitigación N8N |
|---------|--------|----------------|
| Request forgery | Attacker spoofea IP | HMAC verification obligatoria |
| Replay attack | Request capturado reenviado | Timestamp + nonce window (5 min) + Redis dedup |
| DoS / Flood | 10k req/s desde botnet | Rate limit por IP + signature verification early |
| Secret leakage | Webhook secret en logs | Header filtering + secret rotation automation |
| Payload injection | Malicious JSON en body | Schema validation (JSON Schema / Zod) |

## Arquitectura de Defensa en Capas

```
Internet → Cloudflare WAF → Traefik (TLS + Rate Limit) → N8N Webhook Node
                                                              ↓
                                          Function Node: verifyHMAC()
                                                              ↓
                                          Function Node: checkReplay(redis)
                                                              ↓
                                          Function Node: validateSchema(zod)
                                                              ↓
                                          Business Logic Nodes
```

## Implementación Requerida

### 1. HMAC Verification (Generic, Reusable)
```javascript
// Function Node: verifyHMAC
// Input: headers, body, secretName (ej: "stripe", "github")
const crypto = require('crypto');
const secret = $credentials[secretName]; // Desde n8n credentials

const signature = $request.headers['stripe-signature'] || 
                  $request.headers['x-hub-signature-256'] || 
                  $request.headers['x-shopify-hmac-sha256'];

const timestamp = signature?.split(',').find(s => s.startsWith('t='))?.split('=')[1];
const v1 = signature?.split(',').find(s => s.startsWith('v1='))?.split('=')[1];

if (!timestamp || !v1) throw new Error('Invalid signature format');

// Prevent replay: timestamp > 5 min old
if (Math.abs(Date.now()/1000 - parseInt(timestamp)) > 300) {
  throw new Error('Timestamp too old - possible replay');
}

const expected = crypto.createHmac('sha256', secret)
  .update(`${timestamp}.${JSON.stringify($request.body)}`)
  .digest('hex');

if (!crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected))) {
  throw new Error('HMAC verification failed');
}

return { verified: true, timestamp: parseInt(timestamp) };
```

### 2. Replay Protection (Redis Distributed)
```javascript
// Function Node: checkReplay
// Requiere: Redis credentials configuradas
const redis = $redis; // n8n Redis node connection
const key = `webhook:nonce:${$request.headers['x-request-id'] || crypto.randomUUID()}`;
const ttl = 300; // 5 min

const exists = await redis.set(key, '1', 'EX', ttl, 'NX');
if (!exists) throw new Error('Duplicate request - replay detected');
return { nonce: key };
```

### 3. Rate Limiting por Origen (Token Bucket en Redis)
```javascript
// Function Node: rateLimit
// Config por origen: { stripe: 100, github: 50, shopify: 200 } req/min
const limits = { stripe: 100, github: 50, shopify: 200, default: 30 };
const source = $json.source || 'default';
const limit = limits[source] || limits.default;
const key = `ratelimit:webhook:${source}:${$request.ip}`;

const current = await redis.incr(key);
if (current === 1) await redis.expire(key, 60);

if (current > limit) {
  const ttl = await redis.ttl(key);
  throw new Error(`Rate limit exceeded. Retry in ${ttl}s`);
}

return { remaining: limit - current, resetIn: await redis.ttl(key) };
```

### 4. Schema Validation (Zod en Function Node)
```javascript
// Function Node: validateSchema
// Schemas predefinidos por source
const schemas = {
  stripe: z.object({
    id: z.string().startsWith('evt_'),
    type: z.enum(['checkout.session.completed', 'invoice.payment_failed', ...]),
    data: z.object({ object: z.any() }),
    created: z.number()
  }),
  github: z.object({
    action: z.string(),
    repository: z.object({ full_name: z.string() }),
    sender: z.object({ login: z.string() })
  })
};

const schema = schemas[$json.source];
if (!schema) return { valid: true }; // Allow unknown sources with warning

const result = schema.safeParse($request.body);
if (!result.success) {
  throw new Error(`Schema validation failed: ${result.error.message}`);
}
return { valid: true, data: result.data };
```

## Configuración de Infraestructura

```yaml
# docker-compose.yml (self-hosted)
services:
  n8n:
    image: n8nio/n8n:latest
    environment:
      - N8N_ENCRYPTION_KEY=${ENCRYPTION_KEY}
      - WEBHOOK_URL=https://webhooks.empresa.com
      - N8N_SECURE_COOKIE=true
      - N8N_COOKIE_SAME_SITE_POLICY=strict
    deploy:
      resources:
        limits:
          memory: 2G
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:5678/healthz"]
      interval: 30s
      timeout: 10s
      retries: 3

  redis:
    image: redis:7-alpine
    command: redis-server --maxmemory 256mb --maxmemory-policy allkeys-lru
    volumes:
      - redis-data:/data

  traefik:
    image: traefik:v3.0
    command:
      - "--entrypoints.websecure.address=:443"
      - "--entrypoints.websecure.http.tls=true"
      - "--providers.docker=true"
      - "--api.dashboard=false"
    labels:
      - "traefik.http.middlewares.webhook-ratelimit.ratelimit.burst=50"
      - "traefik.http.middlewares.webhook-ratelimit.ratelimit.average=20"
    ports:
      - "443:443"
      - "80:80"
```

## Testing & Validation

```bash
# Test HMAC
curl -X POST https://webhooks.empresa.com/webhook/stripe \
  -H "Content-Type: application/json" \
  -H "Stripe-Signature: t=1699999999,v1=invalid" \
  -d '{"id":"evt_test","type":"checkout.session.completed"}'
# Expected: 401 HMAC verification failed

# Test Replay
curl -X POST ... -H "Stripe-Signature: t=1699999999,v1=VALID" -d '{}'
# First: 200, Second (same nonce): 409 Duplicate request

# Test Rate Limit
for i in {1..35}; do curl ...; done
# After 30: 429 Rate limit exceeded

# Load Test
k6 run --vus 100 --duration 60s webhook-load-test.js
```

## Entregable

```yaml
security_audit:
  webhook_endpoints:
    - path: "/webhook/stripe"
      source: "stripe"
      hmac_header: "stripe-signature"
      rate_limit: 100/min
      schema: "stripe_event_v1"
      replay_window: 300s
    - path: "/webhook/github"
      source: "github"
      hmac_header: "x-hub-signature-256"
      rate_limit: 50/min
      schema: "github_webhook_v1"
      replay_window: 300s
  
  infrastructure:
    tls: "Cloudflare Full Strict + HSTS"
    waf_rules: ["OWASP Top 10", "Rate limit /webhook/*"]
    monitoring: "Prometheus alerts: webhook_errors > 5/min, latency_p99 > 2s"
  
  secrets_management:
    rotation_schedule: "90 days"
    rotation_automation: "GitHub Action → n8n CLI update credentials"
    audit_log: "All credential access logged to SIEM"
```

## Restricciones
- **Nunca** logear payloads completos (PII/PCI)
- **Siempre** usar `timingSafeEqual` para HMAC
- Credenciales rotadas vía CI/CD, nunca manual
- Webhook nodes en workflows separados por source (aislamiento)
- Health check debe validar Redis connectivity

---

## 3. ARQUITECTURA MULTI-TENANT (SaaS B2B)

```markdown
# Rol: Platform Engineer - N8N Multi-Tenant para SaaS B2B

## Contexto
Construir plataforma de automatización white-label donde 500+ clientes (tenants) ejecutan sus propios workflows aislados. Cada tenant tiene: credenciales propias, rate limits propios, datos aislados, y billing por ejecución. N8N self-hosted en Kubernetes (GKE/EKS).

## Requisitos Arquitectónicos

| Requisito | Solución Técnica |
|-----------|------------------|
| Aislamiento de datos | PostgreSQL row-level security (RLS) + schema per tenant |
| Aislamiento de ejecución | Kubernetes namespace per tenant + resource quotas |
| Credenciales segregadas | n8n credentials + external secrets operator (Vault/SealedSecrets) |
| Rate limiting por tenant | Redis token bucket keyed by `tenant_id` |
| Billing por ejecución | Custom execution hook → event → billing service |
| Deploy de workflows | GitOps (ArgoCD) + n8n-cli import per tenant namespace |
| Observabilidad por tenant | Prometheus labels `tenant_id` + Grafana multi-tenant dashboards |

## Arquitectura Kubernetes

```yaml
# Namespace template per tenant
apiVersion: v1
kind: Namespace
metadata:
  name: tenant-{tenant_id}
  labels:
    tenant: "{tenant_id}"
    billing-tier: "pro"  # free|pro|enterprise
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: n8n-quota
  namespace: tenant-{tenant_id}
spec:
  hard:
    cpu: "2"
    memory: "4Gi"
    pods: "3"
    services: "2"
---
apiVersion: v1
kind: LimitRange
metadata:
  name: n8n-limits
  namespace: tenant-{tenant_id}
spec:
  limits:
  - default:
      cpu: "500m"
      memory: "1Gi"
    defaultRequest:
      cpu: "100m"
      memory: "256Mi"
    type: Container
```

## N8N Configuration Multi-Tenant

```yaml
# values.yaml (Helm chart n8n)
n8n:
  replicas: 3
  env:
    - name: N8N_ENCRYPTION_KEY
      valueFrom:
        secretKeyRef:
          name: n8n-encryption
          key: key
    - name: DB_POSTGRESDB_HOST
      value: "postgresql-ha.pg-system.svc.cluster.local"
    - name: DB_POSTGRESDB_DATABASE
      value: "n8n"
    - name: DB_POSTGRESDB_SCHEMA
      value: "tenant_{tenant_id}"  # RLS schema
    - name: EXECUTIONS_MODE
      value: "queue"
    - name: QUEUE_BULL_REDIS_HOST
      value: "redis-cluster.redis-system.svc.cluster.local"
    - name: N8N_USER_MANAGEMENT_DISABLED
      value: "true"  # Auth external via OIDC
    - name: N8N_OAUTH2_CLIENT_ID
      valueFrom:
        secretKeyRef:
          name: oidc-client
          key: client_id
    - name: N8N_OAUTH2_CLIENT_SECRET
      valueFrom:
        secretKeyRef:
          name: oidc-client
          key: client_secret

# Sidecar para tenant context injection
sidecars:
  - name: tenant-context
    image: ghcr.io/empresa/tenant-context-injector:v1.2.0
    env:
      - name: TENANT_ID
        valueFrom:
          fieldRef:
            fieldPath: metadata.labels['tenant']
```

## Row-Level Security (PostgreSQL)

```sql
-- Enable RLS on all n8n tables
ALTER TABLE workflow_entity ENABLE ROW LEVEL SECURITY;
ALTER TABLE credentials_entity ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_entity ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_entity ENABLE ROW LEVEL SECURITY;

-- Policy: tenant only sees own data
CREATE POLICY tenant_isolation ON workflow_entity
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- Function to set tenant context per connection
CREATE OR REPLACE FUNCTION set_tenant_context(tenant_uuid uuid)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('app.current_tenant', tenant_uuid::text, false);
END;
$$;

-- Trigger on connection (via PgBouncer auth_query)
-- Or via n8n custom DB connection wrapper
```

## Credential Isolation Pattern

```typescript
// Custom n8n node: TenantCredentialWrapper
// Wraps any credential type, injects tenant_id at runtime
import { ICredentialType, INodeProperties } from 'n8n-workflow';

export class TenantApiCredentials implements ICredentialType {
  name = 'tenantApiCredentials';
  displayName = 'Tenant API Credentials';
  documentationUrl = 'https://docs.empresa.com/credentials';
  properties: INodeProperties[] = [
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://api.empresa.com',
      required: true,
    },
    {
      displayName: 'API Key (Tenant Scoped)',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      required: true,
    },
    {
      displayName: 'Tenant ID (Injected at Runtime)',
      name: 'tenantId',
      type: 'string',
      default: '={{ $workflow.tenantId }}',  // Injected by platform
      required: true,
    }
  ];
  
  // Override authenticate to inject tenant header
  async authenticate(credentials: ICredentialsDecrypted, requestOptions: IRequestOptions) {
    requestOptions.headers = {
      ...requestOptions.headers,
      'X-Tenant-ID': credentials.tenantId,
      'Authorization': `Bearer ${credentials.apiKey}`
    };
    return requestOptions;
  }
}
```

## Execution Hook para Billing

```javascript
// n8n custom execution hook (global)
// File: /home/node/.n8n/execution-hooks/billing.js

module.exports = {
  async onExecutionStart(executionData) {
    const tenantId = executionData.workflow.tenantId;
    const estimatedCost = estimateCost(executionData.workflow);
    
    // Pre-authorize billing
    await fetch(`${process.env.BILLING_SERVICE}/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, estimatedCost, executionId: executionData.id })
    });
  },
  
  async onExecutionFinish(executionData) {
    const tenantId = executionData.workflow.tenantId;
    const actualCost = calculateActualCost(executionData);
    
    // Report actual usage
    await fetch(`${process.env.BILLING_SERVICE}/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        tenantId, 
        executionId: executionData.id,
        nodesExecuted: executionData.nodeExecutionStack.length,
        durationMs: executionData.finishedAt - executionData.startedAt,
        status: executionData.status,
        cost: actualCost
      })
    });
  },
  
  async onExecutionError(executionData, error) {
    // Still bill for failed executions (compute used)
    await this.onExecutionFinish(executionData);
  }
};

function estimateCost(workflow) {
  // Heuristic: 1 credit per node execution
  return workflow.nodes.length * 0.001; // $0.001 per node
}

function calculateActualCost(executionData) {
  return executionData.nodeExecutionStack.length * 0.001;
}
```

## GitOps Deploy Pipeline (ArgoCD + n8n-cli)

```yaml
# .github/workflows/deploy-tenant-workflow.yml
name: Deploy Tenant Workflow
on:
  workflow_dispatch:
    inputs:
      tenant_id:
        required: true
        type: string
      workflow_path:
        required: true
        type: string
      environment:
        required: true
        type: choice
        options: [staging, production]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Validate Workflow JSON
        run: |
          n8n validate:workflow --input=${{ inputs.workflow_path }}
          
      - name: Import to Tenant Namespace
        env:
          N8N_API_URL: https://n8n-tenant-${{ inputs.tenant_id }}.empresa.com
          N8N_API_KEY: ${{ secrets.N8N_API_KEYS[inputs.tenant_id] }}
        run: |
          n8n import:workflow --input=${{ inputs.workflow_path }} \
            --active=true \
            --overwrite=true
            
      - name: Smoke Test
        run: |
          curl -X POST ${{ env.N8N_API_URL }}/webhook/test \
            -H "Authorization: Bearer ${{ env.N8N_API_KEY }}" \
            -d '{"test": true}'
            
      - name: Update Tenant ConfigMap
        run: |
          kubectl patch configmap tenant-${{ inputs.tenant_id }}-config \
            -n tenant-${{ inputs.tenant_id }} \
            --patch '{"data":{"last_deploy":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"}}'
```

## Observabilidad Multi-Tenant

```yaml
# PrometheusRule per tenant
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: tenant-{tenant_id}-alerts
  namespace: monitoring
spec:
  groups:
  - name: tenant-{tenant_id}.n8n
    rules:
    - alert: TenantExecutionFailureRate
      expr: |
        rate(n8n_execution_failed_total{tenant_id="tenant-{tenant_id}"}[5m]) 
        / rate(n8n_execution_total{tenant_id="tenant-{tenant_id}"}[5m]) > 0.1
      for: 2m
      labels:
        severity: critical
        tenant: tenant-{tenant_id}
      annotations:
        summary: "Tenant {tenant_id} execution failure rate > 10%"
        
    - alert: TenantQueueLag
      expr: |
        n8n_queue_waiting_jobs{tenant_id="tenant-{tenant_id}"} > 100
      for: 5m
      labels:
        severity: warning
        tenant: tenant-{tenant_id}
      annotations:
        summary: "Tenant {tenant_id} queue lag > 100 jobs"
```

## Entregable Requerido

```yaml
platform_spec:
  tenant_onboarding:
    - step: "Create namespace + RBAC"
      automation: "Terraform module tenant-namespace"
    - step: "Provision PostgreSQL schema + RLS"
      automation: "Helm hook post-install"
    - step: "Register in n8n (API)"
      automation: "Platform API POST /tenants"
    - step: "Configure OIDC client"
      automation: "Keycloak/Authelia operator"
    - step: "Deploy default workflows"
      automation: "ArgoCD ApplicationSet"
    
  resource_limits_by_tier:
    free:
      executions_month: 1000
      concurrent_workflows: 2
      cpu_limit: "500m"
      memory_limit: "1Gi"
    pro:
      executions_month: 100000
      concurrent_workflows: 10
      cpu_limit: "2000m"
      memory_limit: "4Gi"
    enterprise:
      executions_month: -1  # unlimited
      concurrent_workflows: 50
      cpu_limit: "8000m"
      memory_limit: "16Gi"
      dedicated_queue: true
      custom_domain: true
  
  disaster_recovery:
    backup_schedule: "0 3 * * *"  # Daily 3AM UTC
    backup_retention: "30 days"
    rpo: "1 hour"  # WAL-G continuous archiving
    rto: "15 min"  # Cross-region standby cluster
    
  compliance:
    data_residency: "EU tenants → eu-central-1, US → us-east-1"
    encryption_at_rest: "AES-256 (Cloud KMS)"
    encryption_in_transit: "TLS 1.3 everywhere"
    audit_log: "All admin actions → immutable log (CloudTrail/Stackdriver)"
```

## Restricciones
- **Nunca** compartir Redis/PostgreSQL connections entre tenants sin connection pooling (PgBouncer)
- Workflows de un tenant **nunca** pueden referenciar credenciales de otro
- Rate limits enforceados en **ambos** niveles: ingress (Traefik) + application (n8n hook)
- Schema migrations: backward compatible only, zero-downtime via `pg_partman`
- Tenant deletion: soft-delete (mark `deleted_at`), purge after 90 days GDPR

---

## 4. PERFORMANCE OPTIMIZATION & SCALING (HIGH-VOLUME)

```markdown
# Rol: Performance Engineer - N8N High-Throughput Optimization

## Contexto
Procesar 10M+ executions/day con p99 latency < 500ms. Workflows con HTTP requests externos, transformaciones de datos pesadas, y fan-out a múltiples sistemas. Target: reducir costos 60% vs configuración default.

## Cuellos de Botella Comunes

| Componente | Síntoma | Root Cause | Fix |
|------------|---------|------------|-----|
| Memory | OOM kills en Function nodes | Acumulan `$executionData` completa | Streaming + `SplitInBatches` |
| CPU | Event loop lag > 100ms | JSON.parse/stringify sincrónico masivo | `transform-stream` / `bson` |
| DB | Pool exhaustion | Cada workflow abre propia connection | PgBouncer + connection pooling |
| Redis | Latency spikes | Keys canónicos sin TTL / SCAN abusivo | Pipeline + Lua scripts |
| Network | HTTP timeout externo | Sin connection pooling / keep-alive | `agent: new http.Agent({keepAlive: true})` |

## Optimizaciones por Capa

### 1. Workflow Design Patterns

```yaml
# Anti-pattern: Single workflow procesa 100k items
# ✅ Pattern: Parent/Child con SplitInBatches
parent_workflow:
  nodes:
    - HTTP Request: "GET /api/orders?limit=1000"
    - SplitInBatches: { batchSize: 50, options: { reset: true } }
    - Execute Workflow: "child-process-order" (mode: "runOnceForEachItem")
    
child_workflow:
  nodes:
    - Set: "Normalize order data"
    - HTTP Request: "POST /erp/orders" (with retry)
    - PostgreSQL: "Upsert order" (batch mode)
    - Merge: "Collect results"
```

### 2. Function Node Optimizations

```javascript
// ❌ MALO: Blocking, memory hungry
const results = [];
for (const item of items) {
  const transformed = heavyTransform(item.json); // CPU intensive
  results.push({ json: transformed });
}
return results;

// ✅ BUENO: Streaming, backpressure aware
async function* processStream(items) {
  for (const item of items) {
    // Yield control to event loop every 100 items
    if (itemIndex % 100 === 0) await new Promise(r => setImmediate(r));
    yield { json: heavyTransform(item.json) };
  }
}

// Para uso en Function node (n8n 1.0+ supports async generators)
return processStream(items);
```

### 3. HTTP Request Node Tuning

```javascript
// Function node PRE-HTTP: Configure agent per destination
const agents = new Map();

function getAgent(url) {
  const hostname = new URL(url).hostname;
  if (!agents.has(hostname)) {
    agents.set(hostname, new http.Agent({
      keepAlive: true,
      keepAliveMsecs: 30000,
      maxSockets: 50,           // Per host
      maxTotalSockets: 200,     // Global
      maxFreeSockets: 10,
      timeout: 30000,
      freeSocketTimeout: 30000
    }));
  }
  return agents.get(hostname);
}

// En HTTP Request node → Options → Advanced → Custom Agent
// Return: { agent: getAgent($parameter.url) }
```

### 4. Database Batch Operations

```sql
-- ❌ MALO: 1 query por item (N+1)
INSERT INTO orders (...) VALUES (...) ON CONFLICT ...;

-- ✅ BUENO: Single UPSERT batch (PostgreSQL)
WITH batch_data AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) 
    AS x(id text, customer_id text, total numeric, items jsonb, created_at timestamptz)
)
INSERT INTO orders (id, customer_id, total, items, created_at)
SELECT id, customer_id, total, items, created_at FROM batch_data
ON CONFLICT (id) DO UPDATE SET
  total = EXCLUDED.total,
  items = EXCLUDED.items,
  updated_at = NOW();
```

```javascript
// Function node: Prepare batch for PostgreSQL
const batchSize = 500;
const batches = [];
for (let i = 0; i < items.length; i += batchSize) {
  batches.push(items.slice(i, i + batchSize).map(item => item.json));
}
return batches.map(batch => ({ json: { batch } }));
// → SplitInBatches → PostgreSQL node (execute once per batch)
```

### 5. Redis Optimization (Lua Scripts)

```lua
-- Atomic rate limit + counter (single RTT)
-- KEYS[1] = rate_limit_key, ARGV[1] = limit, ARGV[2] = window_sec
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[2])
end
if current > tonumber(ARGV[1]) then
  local ttl = redis.call('TTL', KEYS[1])
  return {0, ttl, current}
end
return {1, redis.call('TTL', KEYS[1]), current}
```

```javascript
// Function node: Execute Lua script
const script = `
  local current = redis.call('INCR', KEYS[1])
  if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
  if current > tonumber(ARGV[1]) then
    return {0, redis.call('TTL', KEYS[1]), current}
  end
  return {1, redis.call('TTL', KEYS[1]), current}
`;
const result = await redis.eval(script, 1, key, limit, windowSec);
return { allowed: result[0] === 1, ttl: result[1], current: result[2] };
```

### 6. Queue Mode Configuration (Scaling Horizontal)

```yaml
# docker-compose.scale.yml
services:
  n8n-main:
    image: n8nio/n8n:latest
    command: main
    environment:
      - EXECUTIONS_MODE=queue
      - QUEUE_BULL_REDIS_HOST=redis
      - QUEUE_HEALTH_CHECK_ACTIVE=true
    deploy:
      replicas: 2
      resources:
        limits:
          cpus: '2'
          memory: 2G

  n8n-worker:
    image: n8nio/n8n:latest
    command: worker
    environment:
      - EXECUTIONS_MODE=queue
      - QUEUE_BULL_REDIS_HOST=redis
      - N8N_WORKER_CONCURRENCY=10  # Per worker
    deploy:
      replicas: 6  # Scale based on queue depth
      resources:
        limits:
          cpus: '1'
          memory: 1G

  n8n-webhook:
    image: n8nio/n8n:latest
    command: webhook
    environment:
      - EXECUTIONS_MODE=queue
      - QUEUE_BULL_REDIS_HOST=redis
    deploy:
      replicas: 3
      resources:
        limits:
          cpus: '0.5'
          memory: 512M

  redis:
    image: redis:7-alpine
    command: redis-server --maxmemory 2gb --maxmemory-policy allkeys-lru
    deploy:
      resources:
        limits:
          memory: 3G
```

### 7. Monitoring & Autoscaling

```yaml
# KEDA ScaledObject for n8n workers
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: n8n-worker-scaler
  namespace: n8n
spec:
  scaleTargetRef:
    name: n8n-worker
  pollingInterval: 15
  cooldownPeriod: 300
  minReplicaCount: 3
  maxReplicaCount: 20
  triggers:
  - type: prometheus
    metadata:
      serverAddress: http://prometheus:9090
      metricName: n8n_queue_waiting_jobs
      query: |
        sum(n8n_queue_waiting_jobs) by (queue)
      threshold: "50"
      authModes: "none"
```

## Benchmarking Framework

```bash
# k6 load test script
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('errors');

export const options = {
  stages: [
    { duration: '2m', target: 100 },   // Ramp up
    { duration: '5m', target: 100 },   // Steady
    { duration: '2m', target: 500 },   // Stress
    { duration: '5m', target: 500 },   // Steady stress
    { duration: '2m', target: 0 },     // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(99)<500'],
    errors: ['rate<0.01'],
  },
};

export default function () {
  const payload = JSON.stringify({
    workflowId: 'benchmark-workflow',
    data: { items: Array(10).fill({ id: Math.random() }) }
  });
  
  const res = http.post('https://n8n.empresa.com/webhook/benchmark', payload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: '30s',
  });
  
  check(res, {
    'status 200': (r) => r.status === 200,
    'latency < 500ms': (r) => r.timings.duration < 500,
  }) || errorRate.add(1);
  
  sleep(1);
}
```

## Entregable Requerido

```yaml
performance_report:
  baseline:
    executions_per_second: 50
    p50_latency_ms: 1200
    p99_latency_ms: 8500
    memory_per_worker_mb: 1200
    cpu_utilization_pct: 85
    cost_per_million_executions_usd: 45
  
  optimized:
    executions_per_second: 350
    p50_latency_ms: 180
    p99_latency_ms: 420
    memory_per_worker_mb: 380
    cpu_utilization_pct: 45
    cost_per_million_executions_usd: 12
  
  optimizations_applied:
    - "SplitInBatches(50) + Execute Workflow child pattern"
    - "PostgreSQL batch UPSERT (500 rows/query)"
    - "HTTP Agent keep-alive + connection pooling"
    - "Redis Lua scripts for atomic operations"
    - "Queue mode: 6 workers + KEDA autoscaling"
    - "Function node streaming (async generators)"
    - "PgBouncer transaction pooling (pool_mode=transaction)"
  
  capacity_plan:
    current_peak: 350 eps
    projected_6mo: 1200 eps
    recommended_workers_6mo: 18
    estimated_cost_6mo: $180/mes
```

## Restricciones
- **Nunca** usar `Function` node para I/O (HTTP, DB) — usar nodos nativos
- **Siempre** `SplitInBatches` antes de procesar >100 items
- Connection pooling **obligatorio**: PostgreSQL (PgBouncer), Redis (cluster), HTTP (Agent)
- Memory limit por worker: 1GB max (evita OOM en node process)
- Profile antes de optimizar: `--inspect` + `clinic.js` / `0x`

---

## 5. ERROR HANDLING & RESILIENCE PATTERNS

```markdown
# Rol: Reliability Engineer - N8N Fault Tolerance & Self-Healing

## Contexto
Workflows críticos (pagos, provisioning, compliance) que **no pueden fallar silenciosamente**. Requiere: retry automático con backoff, circuit breaker, dead letter queue, alerting accionable, y recovery manual asistido.

## Taxonomía de Fallos

| Categoría | Ejemplos | Estrategia |
|-----------|----------|------------|
| Transient | Network timeout, 5xx, rate limit 429 | Retry exponencial + jitter |
| Permanent | 4xx (auth, validation), schema mismatch | Dead letter + alert humano |
| Partial | 1 de 100 items falla | Continue on fail + compensación |
| Cascading | Dependency down → workflows bloqueados | Circuit breaker + fallback |
| Silent | Data corruption, logic bug | Idempotency + reconciliation jobs |

## Patrones de Resiliencia Implementables

### 1. Retry con Backoff Exponencial (Nativo + Custom)

```yaml
# Configuración en HTTP Request / PostgreSQL / cualquier nodo
retryOnFail: true
maxTries: 5
waitBetweenTries: 1000  # Base ms
# n8n usa: wait = base * 2^(attempt-1) + random(0, base)
# Attempt 1: ~1s, 2: ~2s, 3: ~4s, 4: ~8s, 5: ~16s
```

```javascript
// Function node: Custom retry para lógica compleja
// Uso: Conectar después de nodo que puede fallar
const maxRetries = 3;
const baseDelay = 2000;

for (let attempt = 1; attempt <= maxRetries; attempt++) {
  try {
    const result = await riskyOperation($json);
    return [{ json: { ...result, _retryAttempt: attempt } }];
  } catch (error) {
    if (attempt === maxRetries) throw error;
    
    // Exponential backoff + jitter (0-25%)
    const delay = baseDelay * Math.pow(2, attempt - 1) * (1 + Math.random() * 0.25);
    await new Promise(r => setTimeout(r, delay));
    
    // Log para observabilidad
    console.warn(`Retry ${attempt}/${maxRetries} after ${Math.round(delay)}ms:`, error.message);
  }
}
```

### 2. Circuit Breaker Pattern

```javascript
// Function node: Circuit Breaker State Machine
// Estado persistido en Redis (shared across workers)
const CIRCUIT_KEY = `circuit:${$parameter.serviceName}`;
const FAILURE_THRESHOLD = 5;
const RESET_TIMEOUT = 60000; // 1 min

const state = await redis.hgetall(CIRCUIT_KEY);
const failures = parseInt(state.failures || '0');
const lastFailure = parseInt(state.lastFailure || '0');
const isOpen = state.isOpen === 'true';
const nextAttempt = parseInt(state.nextAttempt || '0');

const now = Date.now();

// Check if circuit should reset (half-open)
if (isOpen && now > nextAttempt) {
  await redis.hset(CIRCUIT_KEY, 'isOpen', 'false', 'failures', '0');
  return [{ json: { circuit: 'half-open', allowRequest: true } }];
}

if (isOpen && now < nextAttempt) {
  return [{ json: { circuit: 'open', allowRequest: false, retryAfter: nextAttempt - now } }];
}

// Circuit closed - allow request
return [{ json: { circuit: 'closed', allowRequest: true } }];

// --- CALLBACK: Execute after the protected node ---
// Conectar este Function node en "Always Output Data" del nodo protegido
// Luego IF node: {{ $json.circuit === 'open' }} → fallback path
```

```javascript
// Function node: Record Failure/Success (conectar en Error Trigger + Success)
const isError = $json.error != null;
const key = `circuit:${$parameter.serviceName}`;

if (isError) {
  const failures = await redis.hincrby(key, 'failures', 1);
  await redis.hset(key, 'lastFailure', Date.now());
  
  if (failures >= FAILURE_THRESHOLD) {
    await redis.hset(key, 'isOpen', 'true', 'nextAttempt', Date.now() + RESET_TIMEOUT);
    // Alert: Circuit OPENED
    await fetch($parameter.alertWebhook, {
      method: 'POST',
      body: JSON.stringify({ service: $parameter.serviceName, failures })
    });
  }
} else {
  // Success resets failures
  await redis.hset(key, 'failures', '0', 'isOpen', 'false');
}

return [{ json: { circuitUpdated: true } }];
```

### 3. Dead Letter Queue (DLQ) + Reprocessing

```yaml
# Workflow: DLQ Collector (Error Workflow asignado a todos los workflows críticos)
name: "DLQ Collector"
nodes:
  - Webhook: "dlq-entry" (recibe error payload)
  - Function: "enrich-error"
    code: |
      return [{
        json: {
          originalWorkflow: $json.workflow.name,
          originalExecutionId: $json.execution.id,
          failedNode: $json.node.name,
          error: $json.error.message,
          stack: $json.error.stack,
          inputData: $json.node.inputData,
          timestamp: new Date().toISOString(),
          retryCount: ($json.execution.retryOf ? 1 : 0)
        }
      }];
  - PostgreSQL: "Insert into dlq_table"
  - Slack: "Alert #oncall-dlq"
  - IF: "retryCount < 3" → Execute Workflow: "original-workflow" (retry)
    ELSE → "Mark as requires-manual-review"
```

```sql
-- DLQ Table Schema
CREATE TABLE dlq_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_name TEXT NOT NULL,
  execution_id UUID NOT NULL,
  failed_node TEXT NOT NULL,
  error_message TEXT NOT NULL,
  error_stack TEXT,
  input_data JSONB NOT NULL,
  context JSONB DEFAULT '{}',
  retry_count INT DEFAULT 0,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'retrying', 'resolved', 'manual')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT
);

CREATE INDEX idx_dlq_workflow_status ON dlq_entries(workflow_name, status);
CREATE INDEX idx_dlq_created ON dlq_entries(created_at DESC);
```

```javascript
// Workflow: DLQ Reprocessor (manual trigger o schedule)
name: "DLQ Reprocessor"
nodes:
  - PostgreSQL: "Select pending DLQ entries (limit 50)"
  - SplitInBatches: { batchSize: 1 }
  - Function: "prepare-retry"
    code: |
      const entry = $json;
      // Mutate input to fix common issues
      const fixedInput = {
        ...entry.input_data,
        _dlq_retry: true,
        _dlq_original_execution: entry.execution_id
      };
      return [{ json: { workflow: entry.workflow_name, input: fixedInput, dlq_id: entry.id } }];
  - Execute Workflow: "Dynamic" (workflow name from $json.workflow)
  - IF: "success" → PostgreSQL: "UPDATE dlq_entries SET status='resolved' WHERE id=$dlq_id"
    ELSE → PostgreSQL: "UPDATE dlq_entries SET retry_count=retry_count+1, status='pending' WHERE id=$dlq_id"
```

### 4. Idempotency Framework

```javascript
// Function node: Idempotency Key Generator + Check
// Uso: Al inicio de CUALQUIER workflow que muta estado externo
const crypto = require('crypto');

// Generar clave determinística desde inputs relevantes
const idempotencyInputs = [
  $json.orderId,
  $json.customerId,
  $json.action,  // 'create', 'update', 'cancel'
  $workflow.id
].filter(Boolean).join('|');

const idempotencyKey = crypto.createHash('sha256')
  .update(idempotencyInputs)
  .digest('hex')
  .substring(0, 32);

// Check Redis
const existing = await redis.get(`idem:${idempotencyKey}`);
if (existing) {
  return [{ json: { idempotent: true, originalResult: JSON.parse(existing), key: idempotencyKey } }];
}

// Store "processing" marker (prevents concurrent duplicate)
await redis.set(`idem:${idempotencyKey}`, JSON.stringify({ status: 'processing' }), 'EX', 3600);

return [{ json: { idempotent: false, key: idempotencyKey } }];
```

```javascript
// Function node: Idempotency Complete (al final del workflow exitoso)
const key = `idem:${$json.idempotencyKey}`;
const result = { 
  status: 'completed', 
  data: $json,  // Solo lo necesario para replay
  completedAt: new Date().toISOString()
};

await redis.set(key, JSON.stringify(result), 'EX', 86400 * 30); // 30 days TTL
return [{ json: { ...$json, _idempotencyStored: true } }];
```

### 5. Saga Pattern para Transacciones Distribuidas

```yaml
# Workflow: Order Processing Saga
name: "Order Saga"
nodes:
  - Start: "Order Created Event"
  
  # Step 1: Reserve Inventory
  - HTTP Request: "POST /inventory/reserve"
    name: "Reserve Inventory"
    onError: "Compensate: Release Inventory"
  
  # Step 2: Charge Payment
  - HTTP Request: "POST /payments/charge"
    name: "Charge Payment"
    onError: "Compensate: Refund Payment"
  
  # Step 3: Create Shipment
  - HTTP Request: "POST /shipping/create"
    name: "Create Shipment"
    onError: "Compensate: Cancel Shipment"
  
  # Step 4: Confirm Order
  - PostgreSQL: "UPDATE orders SET status='confirmed'"
    name: "Confirm Order"
  
  # COMPENSATION NODES (Error Workflow)
  - Function: "Compensate Release Inventory"
    executeOnError: true
    code: |
      await http.post('/inventory/release', { reservationId: $json.reservationId });
      return [{ json: { compensated: 'inventory' } }];
  
  - Function: "Compensate Refund Payment"
    executeOnError: true
    code: |
      await http.post('/payments/refund', { chargeId: $json.chargeId });
      return [{ json: { compensated: 'payment' } }];
```

### 6. Health Checks & Self-Healing

```yaml
# Workflow: System Health Monitor (runs every 5 min via Schedule trigger)
name: "Health Monitor"
nodes:
  - Schedule: "Every 5 minutes"
  - Function: "Check Components"
    code: |
      const checks = await Promise.allSettled([
        checkDatabase(),
        checkRedis(),
        checkQueueDepth(),
        checkDiskSpace(),
        checkRecentErrors()
      ]);
      
      return checks.map((r, i) => ({
        json: {
          component: ['database', 'redis', 'queue', 'disk', 'errors'][i],
          healthy: r.status === 'fulfilled' && r.value.healthy,
          details: r.status === 'fulfilled' ? r.value : { error: r.reason.message }
        }
      }));
  
  - IF: "Any unhealthy" → Slack/Email/PagerDuty alert
  - IF: "Queue depth > 1000" → Trigger KEDA scale / n8n CLI worker restart
  - PostgreSQL: "Insert health_snapshot"
```

## Entregable Requerido

```yaml
resilience_config:
  default_retry_policy:
    max_attempts: 3
    base_delay_ms: 1000
    max_delay_ms: 30000
    jitter: 0.25
    retryable_status_codes: [408, 429, 500, 502, 503, 504]
  
  circuit_breaker:
    failure_threshold: 5
    reset_timeout_ms: 60000
    half_open_requests: 3
  
  dlq:
    max_retries: 3
    retention_days: 90
    alert_on_first_entry: true
    reprocess_schedule: "0 */6 * * *"  # Every 6 hours
  
  idempotency:
    ttl_days: 30
    key_prefix: "idem:"
    storage: "redis"
  
  monitoring:
    sla:
      - workflow: "payment-processing"
        max_latency_p99_ms: 5000
        max_error_rate_pct: 0.1
        alert_channels: ["pagerduty", "slack-oncall"]
      - workflow: "order-fulfillment"
        max_latency_p99_ms: 30000
        max_error_rate_pct: 0.5
        alert_channels: ["slack-ops"]
    
    synthetic_checks:
      - name: "canary-payment"
        schedule: "*/5 * * * *"
        workflow: "payment-processing"
        test_input: { test: true, amount: 1 }
        expected_output: { status: "success" }
```

## Restricciones
- **Nunca** reintentar errores 4xx (excepto 429) — son bugs, no transient
- **Siempre** idempotency keys en operaciones de escritura (POST/PUT/PATCH/DELETE)
- Circuit breaker **por dependencia externa**, no global
- DLQ entries **nunca** se borran automáticamente — requieren revisión humana
- Compensaciones (Saga) deben ser **conmutativas** y **idempotentes**
- Health checks deben ser **rápidos** (<2s) y **no mutar estado**

---

## 6. CI/CD PIPELINE PARA WORKFLOWS N8N (GITOPS)

```markdown
# Rol: DevOps Engineer - N8N Workflow CI/CD & GitOps

## Contexto
Gestionar 200+ workflows como código: versionados en Git, testeados en PR, desplegados por ArgoCD/Flux a entornos dev/staging/prod con promotion gates. Zero-downtime deployments, rollback < 30s, auditoría completa.

## Arquitectura GitOps

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Developer  │────▶│  GitHub     │────▶│  CI Pipeline│────▶│  ArgoCD     │
│  (VS Code)  │     │  (main)     │     │  (Validate, │     │  (Sync)     │
└─────────────┘     └─────────────┘     │  Test, Scan)│     └─────────────┘
                                        └─────────────┘              │
                                                                     ▼
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Observability        │  n8n        │     │  n8n        │     │  n8n        │
│  (Prometheus,    ◀───│  Production │◀───│  Staging    │◀───│  Development│
│   Grafana, Loki)     │  (prod-ns)  │     │  (staging)  │     │  (dev-ns)   │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
```

## Estructura del Repositorio

```
n8n-workflows/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml              # PR validation
│   │   ├── cd-promote.yml      # Promotion staging→prod
│   │   └── drift-detection.yml # Daily drift check
│   └── dependabot.yml
├── environments/
│   ├── development/
│   │   ├── kustomization.yaml
│   │   └── values.yaml         # n8n Helm values + workflow refs
│   ├── staging/
│   │   ├── kustomization.yaml
│   │   └── values.yaml
│   └── production/
│       ├── kustomization.yaml
│       └── values.yaml
├── workflows/
│   ├── core/
│   │   ├── payment-processing.json
│   │   ├── order-fulfillment.json
│   │   └── user-onboarding.json
│   ├── integrations/
│   │   ├── stripe-webhook.json
│   │   ├── github-sync.json
│   │   └── shopify-orders.json
│   └── utilities/
│       ├── dlq-reprocessor.json
│       └── health-monitor.json
├── libraries/
│   ├── shared-functions/       # Reusable Function node code
│   │   ├── idempotency.js
│   │   ├── circuit-breaker.js
│   │   └── retry-utils.js
│   └── custom-nodes/           # Private npm packages
├── tests/
│   ├── unit/
│   │   ├── idempotency.test.js
│   │   └── circuit-breaker.test.js
│   ├── integration/
│   │   ├── payment-processing.test.js
│   │   └── stripe-webhook.test.js
│   └── fixtures/
│       ├── stripe-event-checkout.json
│       └── github-push-payload.json
├── scripts/
│   ├── validate-workflow.js    # Schema + best practices
│   ├── extract-credentials.js  # Audit credential usage
│   ├── generate-docs.js        # Auto-docs from workflow
│   └── benchmark.js            # Performance regression
├── package.json
├── tsconfig.json
└── README.md
```

## CI Pipeline (GitHub Actions)

```yaml
# .github/workflows/ci.yml
name: CI - Workflow Validation
on:
  pull_request:
    paths:
      - 'workflows/**'
      - 'libraries/**'
      - 'tests/**'
      - 'scripts/**'

jobs:
  validate:
    name: Validate Workflows
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install n8n CLI
        run: npm install -g n8n@latest
      
      - name: Validate Workflow JSON Schema
        run: |
          for f in workflows/**/*.json; do
            n8n validate:workflow --input="$f" || exit 1
          done
      
      - name: Lint Workflows (Custom Rules)
        run: node scripts/validate-workflow.js workflows/**/*.json
      
      - name: Check Credential References
        run: node scripts/extract-credentials.js workflows/**/*.json
        # Falla si hay credenciales hardcoded vs references
      
      - name: Unit Tests
        run: npm test -- --testPathPattern=tests/unit
      
      - name: Integration Tests (Testcontainers)
        run: npm test -- --testPathPattern=tests/integration
        env:
          POSTGRES_HOST: localhost
          REDIS_HOST: localhost
          STRIPE_SECRET_KEY: ${{ secrets.STRIPE_TEST_KEY }}
      
      - name: Performance Regression
        run: node scripts/benchmark.js --compare=main
        # Falla si p99 latency > 10% baseline
      
      - name: Generate Documentation
        run: node scripts/generate-docs.js --output=docs/workflows.md
      
      - name: Upload Docs Artifact
        uses: actions/upload-artifact@v4
        with:
          name: workflow-docs
          path: docs/

  security-scan:
    name: Security Scan
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Scan for Secrets (TruffleHog)
        uses: trufflesecurity/trufflehog@main
        with:
          path: ./
          extra_args: --only-verified
      
      - name: Check Node Versions (OSSF Scorecard)
        uses: ossf/scorecard-action@v2
        with:
          repo: ${{ github.repository }}

  notify:
    needs: [validate, security-scan]
    if: always()
    runs-on: ubuntu-latest
    steps:
      - name: Post PR Comment
        uses: actions/github-script@v7
        with:
          script: |
            // Post summary comment with results
```

## Validación Personalizada (scripts/validate-workflow.js)

```javascript
// scripts/validate-workflow.js
// Reglas de best practices enforceadas en CI

const RULES = [
  {
    id: 'no-hardcoded-secrets',
    severity: 'error',
    check: (workflow) => {
      const jsonStr = JSON.stringify(workflow);
      const patterns = [
        /sk_live_[a-zA-Z0-9]{24,}/,      // Stripe live keys
        /ghp_[a-zA-Z0-9]{36}/,           // GitHub PAT
        /xoxb-[0-9]{11}-[0-9]{11}-[a-zA-Z0-9]{24}/, // Slack bot token
        /Bearer\s+[a-zA-Z0-9_-]{20,}/,   // Generic bearer tokens
      ];
      return patterns.some(p => p.test(jsonStr));
    },
    message: 'Hardcoded secret detected. Use credential references: {{ $credentials.credentialName }}'
  },
  {
    id: 'error-workflow-defined',
    severity: 'warn',
    check: (w) => w.meta?.errorWorkflow === undefined,
    message: 'Missing errorWorkflow. Assign a DLQ/error handler workflow.'
  },
  {
    id: 'retry-configured',
    severity: 'warn',
    check: (w) => w.nodes.some(n => 
      ['n8n-nodes-base.httpRequest', 'n8n-nodes-base.postgres'].includes(n.type) &&
      !n.retryOnFail
    ),
    message: 'External call nodes should have retryOnFail enabled'
  },
  {
    id: 'split-in-batches-large-dataset',
    severity: 'warn',
    check: (w) => {
      const hasLargeLoop = w.connections.some(c => 
        c.sourceOutput === 'main' && c.destination.some(d => d.node.includes('Loop'))
      );
      const hasSplit = w.nodes.some(n => n.type === 'n8n-nodes-base.splitInBatches');
      return hasLargeLoop && !hasSplit;
    },
    message: 'Large dataset processing detected without SplitInBatches. Risk of OOM.'
  },
  {
    id: 'webhook-signature-verification',
    severity: 'error',
    check: (w) => {
      const hasWebhook = w.nodes.some(n => n.type === 'n8n-nodes-base.webhook');
      const hasVerify = w.nodes.some(n => 
        n.type === 'n8n-nodes-base.function' && 
        n.parameters?.functionCode?.includes('verifyHMAC') ||
        n.type === 'n8n-nodes-base.function' && 
        n.parameters?.functionCode?.includes('crypto.timingSafeEqual')
      );
      return hasWebhook && !hasVerify;
    },
    message: 'Webhook endpoint missing HMAC signature verification'
  },
  {
    id: 'version-pinned',
    severity: 'error',
    check: (w) => w.nodes.some(n => !n.typeVersion || n.typeVersion === 'latest'),
    message: 'All nodes must have explicit typeVersion pinned (not "latest")'
  }
];

function validate(workflowPath) {
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
  const violations = [];
  
  for (const rule of RULES) {
    if (rule.check(workflow)) {
      violations.push({
        file: workflowPath,
        rule: rule.id,
        severity: rule.severity,
        message: rule.message
      });
    }
  }
  
  return violations;
}
```

## Promotion Pipeline (Staging → Production)

```yaml
# .github/workflows/cd-promote.yml
name: CD - Promote to Production
on:
  workflow_dispatch:
    inputs:
      version:
        description: 'Git tag or commit SHA to promote'
        required: true
      approve:
        description: 'Type "APPROVE" to confirm'
        required: true

jobs:
  promote:
    name: Promote to Production
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.inputs.version }}
      
      - name: Verify Approval
        run: |
          if [ "${{ github.event.inputs.approve }}" != "APPROVE" ]; then
            echo "❌ Promotion not approved"
            exit 1
          fi
      
      - name: Pre-deployment Checks
        run: |
          # Verify staging health
          curl -f https://n8n-staging.empresa.com/healthz
          # Check no critical alerts firing
          curl -f "https://alertmanager.empresa.com/api/v1/alerts" | \
            jq -r '.data[] | select(.labels.severity=="critical" and .status.state=="firing")' | \
            grep -q . && exit 1 || true
      
      - name: Deploy via ArgoCD
        run: |
          argocd app set n8n-production \
            --parameter=image.tag=${{ github.event.inputs.version }} \
            --parameter=workflows.version=${{ github.event.inputs.version }}
          argocd app sync n8n-production --prune --auto-prune
      
      - name: Post-deployment Smoke Tests
        run: |
          # Wait for rollout
          kubectl rollout status deployment/n8n-main -n n8n-prod --timeout=300s
          kubectl rollout status deployment/n8n-worker -n n8n-prod --timeout=300s
          
          # Run canary workflows
          for wf in payment-processing order-fulfillment; do
            curl -X POST https://n8n-prod.empresa.com/webhook/canary-$wf \
              -H "Authorization: Bearer $CANARY_TOKEN" \
              -d '{"test":true,"canary":true}' | jq -e '.status=="success"'
          done
      
      - name: Create Deployment Record
        run: |
          gh api repos/${{ github.repository }}/deployments \
            -f environment=production \
            -f ref=${{ github.event.inputs.version }} \
            -f description="Promoted from staging via GitOps" \
            -f auto_merge=false
      
      - name: Notify
        run: |
          curl -X POST $SLACK_WEBHOOK -d "{
            \"text\": \"🚀 n8n Production deployed: ${{ github.event.inputs.version }}\",
            \"blocks\": [...]
          }"
```

## Drift Detection (Daily)

```yaml
# .github/workflows/drift-detection.yml
name: Daily Drift Detection
on:
  schedule:
    - cron: '0 6 * * *'  # 6 AM UTC
  workflow_dispatch:

jobs:
  drift-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Export Current Production Workflows
        run: |
          n8n export:workflow --all --output=prod-current/ --pretty
      
      - name: Compare with Git
        run: |
          node scripts/drift-detect.js \
            --git-path=workflows/ \
            --live-path=prod-current/ \
            --output=drift-report.json
      
      - name: Alert on Drift
        if: failure()
        run: |
          cat drift-report.json | jq -r '.drifts[] | "\(.workflow): \(.type) - \(.details)"' | \
          while read line; do
            curl -X POST $SLACK_ALERT_WEBHOOK -d "{\"text\":\"⚠️ Drift detected: $line\"}"
          done
```

```javascript
// scripts/drift-detect.js
// Compara workflows en Git vs los desplegados en producción

function normalizeForComparison(workflow) {
  // Remover campos que cambian en runtime
  const cleaned = { ...workflow };
  delete cleaned.id;
  delete cleaned.createdAt;
  delete cleaned.updatedAt;
  delete cleaned.active;
  delete cleaned.meta?.instanceId;
  
  // Normalizar credenciales a solo nombres
  if (cleaned.nodes) {
    cleaned.nodes.forEach(n => {
      if (n.credentials) {
        Object.keys(n.credentials).forEach(key => {
          n.credentials[key] = { name: n.credentials[key].name };
        });
      }
    });
  }
  
  return JSON.stringify(cleaned, null, 2);
}
```

## Rollback Procedure

```bash
# Rollback manual < 30s
# 1. Identificar última versión buena
argocd app history n8n-production | head -20

# 2. Rollback a versión específica
argocd app rollback n8n-production <REVISION_NUMBER>

# 3. Verificar
kubectl rollout status deployment/n8n-main -n n8n-prod --timeout=60s
curl -f https://n8n-prod.empresa.com/healthz

# 4. Notificar
curl -X POST $SLACK_WEBHOOK -d '{"text":"🔄 Rollback completed to revision X"}'
```

## Entregable Requerido

```yaml
cicd_spec:
  branching_strategy:
    main: "Protected, requires PR + CI pass"
    release/*: "Release branches for hotfixes"
    feature/*: "Short-lived, auto-deploy to dev on push"
  
  environments:
    development:
      auto_deploy: true
      trigger: "push to feature/* or main"
      data: "Anonymized production subset"
      resources: "Minimal (1 worker)"
    
    staging:
      auto_deploy: true
      trigger: "merge to main"
      data: "Production copy (nightly sync)"
      resources: "Production-like (3 workers)"
      smoke_tests: "Full suite on deploy"
    
    production:
      auto_deploy: false
      trigger: "Manual promotion via workflow_dispatch"
      approval: "Required (2 approvers)"
      canary: "10% traffic 10min → 100%"
      rollback_sla: "30 seconds"
  
  quality_gates:
    pr_checks:
      - "Workflow JSON schema valid"
      - "No hardcoded secrets"
      - "Error workflow assigned"
      - "Retry policies on external calls"
      - "Unit tests pass"
      - "Integration tests pass"
      - "Performance within 10% baseline"
      - "Documentation generated"
    
    promotion_checks:
      - "Staging healthy 30min"
      - "No critical alerts"
      - "Canary workflows pass"
      - "Database migrations applied"
  
  audit_trail:
    deployment_log: "ArgoCD + GitHub Deployments API"
    change_log: "CHANGELOG.md auto-generated from PR titles"
    credential_audit: "Weekly report: unused, expiring, rotated"
```

## Restricciones
- **Nunca** editar workflows directamente en UI de producción — solo via Git
- **Siempre** `typeVersion` pinned en todos los nodos
- Credenciales **nunca** en JSON — solo referencias `{{ $credentials.name }}`
- Tests de integración **obligatorios** para workflows que tocan: pagos, usuarios, compliance
- Rollback debe ser **inmediato** (no requiere rebuild)
- Drift detection diario + alerta si hay diferencias no rastreadas en Git

---

## 7. AI AGENT / LANGCHAIN INTEGRACIÓN AVANZADA

```markdown
# Rol: AI Engineer - N8N + LangChain/LangGraph Orchestration

## Contexto
Construir agentes autónomos que usan N8N como runtime de ejecución: tool calling, RAG pipelines, multi-agent workflows, human-in-the-loop, y evaluación continua. N8N ejecuta las tools; LLM decide el plan.

## Arquitectura Híbrida

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER REQUEST                              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  LLM ORCHESTRATOR (LangGraph / LangChain Agent)                 │
│  ├── Planner: Descompone task en steps                          │
│  ├── Tool Selector: Elige tool N8N apropiado                    │
│   → Ejecuta tool via N8N Webhook/API                           │
│  ├── Critic: Valida resultado, decide retry/pivot              │
│  └── Memory: Conversation + Long-term (vector store)           │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
       ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
       │ N8N Tool:   │ │ N8N Tool:   │ │ N8N Tool:   │
       │ Web Search  │ │ SQL Query   │ │ Send Email  │
       │ (SerpAPI)   │ │ (PostgreSQL)│ │ (SendGrid)  │
       └─────────────┘ └─────────────┘ └─────────────┘
              │               │               │
              └───────────────┼───────────────┘
                              ▼
       ┌─────────────────────────────────────┐
       │  OBSERVABILITY: LangSmith + n8n     │
       │  Metrics: latency, token usage,     │
       │  success rate, human escalations    │
       └─────────────────────────────────────┘
```

## N8N como Tool Runtime (OpenAI Functions Schema)

```json
// Cada workflow N8N expuesto como tool = OpenAI function schema
{
  "name": "search_knowledge_base",
  "description": "Search internal documentation and past tickets for answers",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string", "description": "Natural language search query" },
      "filters": {
        "type": "object",
        "properties": {
          "source": { "type": "string", "enum": ["confluence", "jira", "slack", "github"] },
          "date_range": { "type": "string", "enum": ["7d", "30d", "90d", "all"] }
        }
      },
      "top_k": { "type": "integer", "default": 5 }
    },
    "required": ["query"]
  }
}
```

```yaml
# N8N Workflow: search_knowledge_base
name: "Tool: Search Knowledge Base"
nodes:
  - Webhook: "tool-entry" (path: /tool/search_knowledge_base)
    authentication: "Header Auth" (Bearer token from orchestrator)
  
  - Function: "validate-input"
    code: |
      const schema = z.object({
        query: z.string().min(3).max(500),
        filters: z.object({
          source: z.enum(['confluence', 'jira', 'slack', 'github']).optional(),
          date_range: z.enum(['7d', '30d', '90d', 'all']).optional()
        }).optional(),
        top_k: z.number().int().min(1).max(20).default(5)
      });
      return [{ json: schema.parse($json) }];
  
  - Function: "generate-embedding"
    code: |
      // Call embedding model (OpenAI/Cohere/local)
      const embedding = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${$credentials.openai}` },
        body: JSON.stringify({ model: 'text-embedding-3-small', input: $json.query })
      }).then(r => r.json());
      return [{ json: { ...$json, embedding: embedding.data[0].embedding } }];
  
  - PostgreSQL: "Vector Search" (pgvector)
    query: |
      SELECT content, source, metadata, 
             1 - (embedding <=> $1) AS similarity
      FROM knowledge_chunks
      WHERE ($2::text IS NULL OR source = $2)
        AND ($3::interval IS NULL OR created_at > NOW() - $3::interval)
      ORDER BY embedding <=> $1
      LIMIT $4;
    parameters: ["{{$json.embedding}}", "{{$json.filters.source}}", "{{$json.filters.date_range}}", "{{$json.top_k}}"]
  
  - Function: "format-response"
    code: |
      return [{
        json: {
          results: $json.map(r => ({
            content: r.content,
            source: r.source,
            score: r.similarity,
            metadata: r.metadata
          })),
          query: $json.query
        }
      }];
  
  - Respond to Webhook: "tool-response"
```

## LangGraph Agent Definition

```python
# agent/orchestrator.py
from langgraph.graph import StateGraph, END
from langchain_openai import ChatOpenAI
from langchain_core.tools import StructuredTool
from langchain_core.messages import HumanMessage, AIMessage, ToolMessage
from typing import TypedDict, Annotated, List
import requests
import os

class AgentState(TypedDict):
    messages: Annotated[List, "add_messages"]
    user_id: str
    session_id: str
    context: dict  # Retrieved from long-term memory
    iterations: int

# Tool wrappers calling N8N webhooks
def n8n_tool(name: str, description: str, schema: dict):
    def invoke(args: dict) -> dict:
        response = requests.post(
            f"{os.getenv('N8N_WEBHOOK_BASE')}/tool/{name}",
            json=args,
            headers={"Authorization": f"Bearer {os.getenv('N8N_TOOL_TOKEN')}"},
            timeout=30
        )
        response.raise_for_status()
        return response.json()
    
    return StructuredTool.from_function(
        func=invoke,
        name=name,
        description=description,
        args_schema=schema
    )

# Define tools
tools = [
    n8n_tool("search_knowledge_base", "Search internal docs", SearchSchema),
    n8n_tool("query_customer_data", "Query customer PostgreSQL", QuerySchema),
    n8n_tool("create_support_ticket", "Create ticket in Linear/Jira", TicketSchema),
    n8n_tool("send_email", "Send transactional email", EmailSchema),
    n8n_tool("calculate_pricing", "Compute pricing with business rules", PricingSchema),
]

llm = ChatOpenAI(model="gpt-4o", temperature=0).bind_tools(tools)

def planner(state: AgentState):
    system_prompt = """You are an expert support agent. 
    Available tools: search_knowledge_base, query_customer_data, create_support_ticket, send_email, calculate_pricing.
    Always search knowledge base first for policy questions.
    Escalate to human (create_support_ticket) if: billing disputes, legal requests, account closure."""
    
    response = llm.invoke([
        {"role": "system", "content": system_prompt},
        *state["messages"]
    ])
    return {"messages": [response], "iterations": state.get("iterations", 0) + 1}

def should_continue(state: AgentState):
    last_message = state["messages"][-1]
    if last_message.tool_calls:
        return "tools"
    if state["iterations"] > 10:
        return "escalate"
    return END

# Human-in-the-loop node
def human_review(state: AgentState):
    # Persist state, notify human via Slack/Email
    # Wait for approval/rejection via webhook callback
    pass

graph = StateGraph(AgentState)
graph.add_node("planner", planner)
graph.add_node("tools", ToolNode(tools))
graph.add_node("human_review", human_review)

graph.set_entry_point("planner")
graph.add_conditional_edges("planner", should_continue)
graph.add_edge("tools", "planner")
graph.add_edge("human_review", "planner")

app = graph.compile()
```

## RAG Pipeline en N8N (Producción-Grade)

```yaml
# Workflow: RAG Indexing (Scheduled: daily + on-demand via webhook)
name: "RAG: Index Knowledge Sources"
nodes:
  - Schedule: "Daily 2AM" + Webhook: "manual-trigger"
  
  # Source: Confluence
  - HTTP Request: "GET /wiki/rest/api/content?expand=body.storage,version"
    name: "Fetch Confluence Pages"
    pagination: "cursor"
  
  # Source: GitHub (markdown files)
  - HTTP Request: "GET /repos/{owner}/{repo}/contents/docs"
    name: "Fetch GitHub Docs"
  
  # Source: Slack (exported channels)
  - Function: "Parse Slack Export"
    code: |
      // Transform Slack JSON to chunks
  
  - Merge: "Combine All Sources"
  
  - SplitInBatches: { batchSize: 100 }
  
  - Function: "Chunk Text"
    code: |
      // RecursiveCharacterTextSplitter logic
      // chunk_size: 500, chunk_overlap: 50
      // Preserve metadata: source, url, title, author, timestamp
  
  - Function: "Generate Embeddings" (Batch API)
    code: |
      // OpenAI batch embeddings or local (BGE/Ollama)
      // Handle rate limits, retry
  
  - PostgreSQL: "Upsert Chunks" (pgvector)
    query: |
      INSERT INTO knowledge_chunks (id, content, embedding, metadata, source, created_at)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (id) DO UPDATE SET
        content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        metadata = EXCLUDED.metadata,
        updated_at = NOW();
  
  - Slack: "Notify indexing complete (count, errors)"
```

## Evaluación Continua (LangSmith + n8n Metrics)

```python
# eval/run_evaluation.py
from langsmith.evaluation import evaluate
from langsmith.schemas import Run, Example
from agent.orchestrator import app

def predict(inputs: dict) -> dict:
    result = app.invoke({
        "messages": [HumanMessage(content=inputs["question"])],
        "user_id": inputs.get("user_id", "eval"),
        "session_id": f"eval-{inputs['example_id']}",
        "context": {},
        "iterations": 0
    })
    return {"answer": result["messages"][-1].content}

def accuracy_evaluator(run: Run, example: Example) -> dict:
    # Semantic similarity vs ground truth
    from langchain_openai import OpenAIEmbeddings
    from sklearn.metrics.pairwise import cosine_similarity
    
    pred_emb = OpenAIEmbeddings().embed_query(run.outputs["answer"])
    gt_emb = OpenAIEmbeddings().embed_query(example.outputs["expected_answer"])
    score = cosine_similarity([pred_emb], [gt_emb])[0][0]
    
    return {"key": "semantic_similarity", "score": score}

def tool_correctness_evaluator(run: Run, example: Example) -> dict:
    # Check if right tools called in right order
    expected_tools = example.outputs.get("expected_tools", [])
    actual_tools = [msg.name for msg in run.outputs["messages"] if hasattr(msg, 'name')]
    
    # Order-aware F1
    return {"key": "tool_accuracy", "score": f1_score(expected_tools, actual_tools)}

# Dataset en LangSmith: "support-agent-golden-set"
results = evaluate(
    predict,
    data="support-agent-golden-set",
    evaluators=[accuracy_evaluator, tool_correctness_evaluator],
    experiment_prefix="support-agent-v2",
    metadata={"n8n_version": "1.50.0", "model": "gpt-4o"}
)
```

```yaml
# N8N Workflow: Evaluation Collector (runs after each agent execution)
name: "Agent: Collect Evaluation Data"
nodes:
  - Webhook: "evaluation-webhook" (called by orchestrator post-execution)
  
  - Function: "Structure Evaluation Record"
    code: |
      return [{
        json: {
          session_id: $json.session_id,
          user_id: $json.user_id,
          question: $json.messages[0].content,
          answer: $json.messages[-1].content,
          tools_used: $json.messages.filter(m => m.tool_calls).map(m => m.tool_calls[0].name),
          tool_results: $json.messages.filter(m => m.type === 'tool').map(m => m.content),
          iterations: $json.iterations,
          latency_ms: $json.latency_ms,
          token_usage: $json.token_usage,
          user_feedback: $json.feedback,  // thumbs up/down from UI
          timestamp: new Date().toISOString()
        }
      }];
  
  - PostgreSQL: "Insert into agent_evaluations"
  
  - IF: "user_feedback === negative" → Create Slack alert for review
  - IF: "iterations > 8" → Flag for prompt engineering review
```

## Human-in-the-Loop (HITL) Pattern

```yaml
# Workflow: HITL Approval Gate
name: "Agent: Human Approval Gate"
nodes:
  - Webhook: "hitl-request" (receives: session_id, action, payload, expires_at)
  
  - Function: "Create Approval Record"
    code: |
      const approvalId = crypto.randomUUID();
      await redis.setex(`hitl:${approvalId}`, 3600, JSON.stringify({
        session_id: $json.session_id,
        action: $json.action,  // 'refund', 'account_closure', 'legal_request'
        payload: $json.payload,
        status: 'pending'
      }));
      return [{ json: { approval_id: approvalId, ...$json } }];
  
  - Slack: "Post to #approvals with buttons"
    blocks: |
      [{
        "type": "section",
        "text": {"type": "mrkdwn", "text": "*Approval Required*\nAction: `{{$json.action}}`\nUser: `{{$json.user_id}}`\nDetails: ```{{JSON.stringify($json.payload, null, 2)}}```"}
      }, {
        "type": "actions",
        "elements": [{
          "type": "button",
          "text": {"type": "plain_text", "text": "✅ Approve"},
          "style": "primary",
          "value": "{{$json.approval_id}}_approve",
          "action_id": "hitl_approve"
        }, {
          "type": "button",
          "text": {"type": "plain_text", "text": "❌ Reject"},
          "style": "danger",
          "value": "{{$json.approval_id}}_reject",
          "action_id": "hitl_reject"
        }]
      }]
  
  - Webhook: "hitl-callback" (receives Slack action)
  
  - Function: "Process Decision"
    code: |
      const [approvalId, decision] = $json.actions[0].value.split('_');
      const record = JSON.parse(await redis.get(`hitl:${approvalId}`));
      record.status = decision;
      record.decided_by = $json.user.id;
      record.decided_at = new Date().toISOString();
      await redis.setex(`hitl:${approvalId}`, 3600, JSON.stringify(record));
      
      // Callback to orchestrator
      await fetch(`${$credentials.orchestrator_url}/hitl/${record.session_id}`, {
        method: 'POST',
        body: JSON.stringify({ approved: decision === 'approve', approvalId })
      });
      return [{ json: { processed: true } }];
```

## Multi-Agent Orquestación (LangGraph Supervisor)

```python
# agent/multi_agent.py
from langgraph.graph import StateGraph
from langgraph.prebuilt import create_react_agent

# Specialized sub-agents
billing_agent = create_react_agent(llm, billing_tools, prompt=BILLING_PROMPT)
technical_agent = create_react_agent(llm, technical_tools, prompt=TECHNICAL_PROMPT)
sales_agent = create_react_agent(llm, sales_tools, prompt=SALES_PROMPT)

supervisor_prompt = """You are a supervisor routing to specialists:
- billing_agent: Refunds, invoices, pricing, payment issues
- technical_agent: Bugs, integrations, API errors, configuration
- sales_agent: Upgrades, demos, trials, contracts, competitors
Route based on user intent. If unclear, ask clarifying question."""

supervisor = create_react_agent(llm, [], prompt=supervisor_prompt)

# Compile with delegation
graph = StateGraph(AgentState)
graph.add_node("supervisor", supervisor)
graph.add_node("billing", billing_agent)
graph.add_node("technical", technical_agent)
graph.add_node("sales", sales_agent)

# Supervisor decides which agent to call (tool-like)
```

## Entregable Requerido

```yaml
ai_agent_spec:
  n8n_tools:
    - name: "search_knowledge_base"
      type: "retrieval"
      latency_sla_ms: 800
      availability: 99.9%
    - name: "query_customer_data"
      type: "database"
      latency_sla_ms: 1200
      pii_handling: "tokenize_before_llm"
    - name: "create_support_ticket"
      type: "mutation"
      latency_sla_ms: 500
      idempotent: true
    - name: "send_email"
      type: "mutation"
      latency_sla_ms: 2000
      retry_policy: "exponential_3x"
    - name: "calculate_pricing"
      type: "computation"
      latency_sla_ms: 300
      deterministic: true
  
  orchestrator:
    model: "gpt-4o"
    temperature: 0
    max_iterations: 10
    timeout_seconds: 60
    fallback_model: "gpt-4o-mini"
  
  evaluation:
    golden_set_size: 200
    eval_frequency: "daily"
    metrics:
      - "semantic_similarity > 0.85"
      - "tool_accuracy > 0.90"
      - "human_escalation_rate < 0.05"
      - "avg_latency_p99 < 15s"
      - "cost_per_conversation < $0.10"
  
  hitl:
    triggers: ["refund > $500", "account_closure", "legal_request", "data_deletion"]
    timeout: "4 hours"
    escalation: "PagerDuty after 30 min no response"
    audit_log: "Immutable (append-only DB)"
  
  observability:
    langsmith_project: "support-agent-prod"
    n8n_metrics: "execution_duration, success_rate, queue_depth"
    custom_dashboards: "Grafana: agent_performance, tool_usage, cost_tracking"
    alerting: "error_rate > 5%, latency_p99 > 30s, cost_spike > 2x"
```

## Restricciones
- **Nunca** pasar PII directo al LLM — tokenizar/anonymizar en N8N tool antes
- **Siempre** timeouts en tool calls (max 30s) + circuit breaker
- Tool schemas **versionados** (v1, v2) — breaking changes = nueva tool
- Evaluación **continua** — no solo pre-deploy
- Human-in-the-loop **obligatorio** para: money movement, legal, data deletion
- Cost tracking por conversación (input/output tokens + tool calls)
- Prompt versioning en Git + LangSmith prompt registry