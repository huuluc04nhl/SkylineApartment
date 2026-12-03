import 'server-only';

export function isAiAutomationEnabled(): boolean {
  return process.env.AI_AUTOMATION_ENABLED === 'true';
}
