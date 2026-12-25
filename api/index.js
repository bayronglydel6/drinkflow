import app from '../server/src/app.js'

function resolveExpressUrl(url) {
  const incomingUrl = new URL(url || '/', 'http://drinkflow.local')
  const routedPath = incomingUrl.searchParams.get('__drinkflow_path')
  if (!routedPath) return `${incomingUrl.pathname}${incomingUrl.search}`

  incomingUrl.searchParams.delete('__drinkflow_path')
  const remainingQuery = incomingUrl.searchParams.toString()
  return `${routedPath}${remainingQuery ? `?${remainingQuery}` : ''}`
}

export default function handler(request, response) {
  const expressUrl = resolveExpressUrl(request.url)
  request.url = expressUrl.startsWith('/api')
    ? expressUrl
    : `/api${expressUrl.startsWith('/') ? '' : '/'}${expressUrl}`
  return app(request, response)
}
