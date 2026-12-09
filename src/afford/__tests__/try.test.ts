import { it } from 'vitest'
import { handleAfford } from '../handler'
import { shippedAssets } from './assets'

it('try', async () => {
  for (const q of ['income=95000&state=MD&filing=single&mode=buy&cash=40000', 'income=160000&state=CO&filing=married&mode=buy&metro=denver-co', 'income=75000&state=TX&mode=rent', 'income=95000&zip=21201']) {
    const t = performance.now()
    const res = await handleAfford(new Request(`https://affordzip.com/afford.json?${q}`), { fetchAsset: shippedAssets() }, 'json')
    console.log(q, res.status, Math.round(performance.now() - t), 'ms')
    console.log((await res.text()).slice(0, 2500))
  }
}, 60000)
