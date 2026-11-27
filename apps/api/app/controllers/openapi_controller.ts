import type { HttpContext } from '@adonisjs/core/http'
import { buildOpenApiDocument } from '#services/openapi'

export default class OpenApiController {
  async spec() {
    return buildOpenApiDocument()
  }

  /** Redoc viewer for the OpenAPI document. */
  async ui({ response }: HttpContext) {
    response.header('content-type', 'text/html; charset=utf-8')
    response.header(
      'content-security-policy',
      "default-src 'self'; script-src https://cdn.jsdelivr.net 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; worker-src blob:"
    )
    return `<!doctype html><html><head><title>Relaynest API</title><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><redoc spec-url="/api/v1/openapi.json"></redoc><script src="https://cdn.jsdelivr.net/npm/redoc@2.5.0/bundles/redoc.standalone.js"></script></body></html>`
  }
}
