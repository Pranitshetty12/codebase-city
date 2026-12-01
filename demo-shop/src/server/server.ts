import { startTelemetry } from '../telemetry/setup.ts';

const stopTelemetry = startTelemetry();
const { buildApp } = await import('./app.ts');
const app = await buildApp();
await app.listen({ port: Number(process.env.PORT ?? 4100), host: '127.0.0.1' });
console.log('ready');

const stop = async (): Promise<void> => {
  await app.close();
  await stopTelemetry();
  process.exit(0);
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
// Lets a script stop the server cleanly on every platform.
if (process.env.STOP_ON_STDIN) process.stdin.resume().once('end', stop);
