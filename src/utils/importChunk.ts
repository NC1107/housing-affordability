// Browsers remember a dynamic import that failed to fetch, so asking for the same URL again never reaches the network.
// A retry has to name the chunk differently; when the browser does not say which chunk failed, a reload is the only way out.
const failedChunks = new Map<string, string | null>()

const CHUNK_URL = /https?:\/\/[^\s'"]+?\.m?js/

function failedChunkUrl(error: unknown): string | null {
  const match = CHUNK_URL.exec(error instanceof Error ? error.message : '')
  return match ? match[0] : null
}

export async function importChunk<T>(key: string, load: () => Promise<T>): Promise<T> {
  const previous = failedChunks.get(key)
  if (previous === null) {
    window.location.reload()
    return new Promise<T>(() => {})
  }
  try {
    const module = previous ? ((await import(/* @vite-ignore */ `${previous}?retry=${Date.now()}`)) as T) : await load()
    failedChunks.delete(key)
    return module
  } catch (error) {
    failedChunks.set(key, failedChunkUrl(error))
    throw error
  }
}
