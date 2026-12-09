import { affordRoute } from '../src/afford/pages'

const handle = affordRoute('html')

// onRequest takes every other method too, so it gets the handler's 405 with an Allow header instead of the static site's answer.
export const onRequestGet = handle

export const onRequest = handle
