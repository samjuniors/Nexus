import { AsyncLocalStorage } from 'node:async_hooks'

/** The company a run executes for, and the employees it may plan with or delegate to. */
export interface CompanyScope {
  companyId: string
  employeeIds: string[]
}

const companyScopeStorage = new AsyncLocalStorage<CompanyScope>()

/** Runs `fn` with planning/execution confined to one company (used by company heartbeats). */
export function runWithCompanyScope<T>(scope: CompanyScope, fn: () => Promise<T>): Promise<T> {
  return companyScopeStorage.run(scope, fn)
}

export function getCompanyScope(): CompanyScope | undefined {
  return companyScopeStorage.getStore()
}

/** Restricts an employee list to the current company scope (no scope = unchanged). */
export function scopeEmployees<T extends { id: string }>(employees: T[]): T[] {
  const scope = getCompanyScope()
  if (!scope) return employees
  const allowed = new Set(scope.employeeIds)
  return employees.filter((e) => allowed.has(e.id))
}
