import type { DeploymentEvent, Subscription } from './types.js';

export async function fanOutEvent(
  event: DeploymentEvent,
  subscriptions: Subscription[],
): Promise<void> {
  if (subscriptions.length === 0) return;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        await fetch(sub.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-MFE-Event': 'deployment',
            'X-MFE-Subscription-Id': sub.id,
          },
          body: JSON.stringify(event),
          signal: controller.signal,
        });
      } catch {
        // Best-effort fan-out; failures are non-fatal
      } finally {
        clearTimeout(timer);
      }
    }),
  );
}
