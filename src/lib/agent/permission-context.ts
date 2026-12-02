import { AsyncLocalStorage } from 'node:async_hooks'

export interface PermissionExecutionContext {
  automationId?: string
  runId?: string
  deferWhenOffline?: boolean
}

const permissionContextStorage = new AsyncLocalStorage<PermissionExecutionContext>()

/** Runs an async block under a scoped automation/run context so offline requests defer cleanly. */
export function runWithPermissionContext<T>(
  ctx: PermissionExecutionContext,
  fn: () => Promise<T>
): Promise<T> {
  return permissionContextStorage.run(ctx, fn)
}

export function getPermissionExecutionContext(): PermissionExecutionContext | undefined {
  return permissionContextStorage.getStore()
}

/** True when executing inside an unattended automation or background company heartbeat. */
export function isBackgroundRunContext(): boolean {
  const ctx = permissionContextStorage.getStore()
  return Boolean(ctx?.automationId || ctx?.deferWhenOffline)
}
