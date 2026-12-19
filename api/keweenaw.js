import { getCountyReport } from '../scripts/county.js'

export async function GET() {
  try {
    return Response.json(await getCountyReport(), {
      headers: {
        'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
      },
    })
  } catch (error) {
    console.warn('Keweenaw report unavailable', error.message)
    return Response.json({ error: 'County report unavailable' }, { status: 503 })
  }
}
