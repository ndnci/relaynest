/**
 * Business error with a stable code. The exception handler translates `code`
 * through @adonisjs/i18n (`errors.<code>`) and maps it to an HTTP status.
 */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
    readonly params: Record<string, string | number> = {},
    readonly details?: unknown
  ) {
    super(code)
    this.name = 'ApiError'
  }

  static notFound(resource: string) {
    return new ApiError('not_found', 404, { resource })
  }
}
