import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { PrismaInstrumentation } from '@prisma/instrumentation';

/** Starts tracing when an OTLP endpoint is configured. Returns a function that flushes and stops. */
export function startTelemetry(): () => Promise<void> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) return async () => {};
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      'service.name': 'fernhill-shop',
      'vcs.ref.head.revision': process.env.GIT_REVISION ?? 'unknown',
    }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }), { scheduledDelayMillis: 400, maxExportBatchSize: 256, maxQueueSize: 8192 })],
  });
  provider.register();
  registerInstrumentations({ instrumentations: [new PrismaInstrumentation()] });
  return () => provider.shutdown();
}
