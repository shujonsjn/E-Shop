// Twilio <Dial> action callback: tells us whether the helpline answered (3 press).

import { sendXml, getPublicBaseUrl, readTwilioParams, validateTwilioSignature, xmlError } from '../_lib/twilio.js'
import { handleDialResult } from '../_lib/confirm-call.js'

export const config = { maxDuration: 20 }

const queryOf = (req) => {
  try {
    return Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
  } catch {
    return {}
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendXml(res, 405, xmlError('Method not allowed.'))
  const params = await readTwilioParams(req)
  if (!validateTwilioSignature(req, params)) {
    return sendXml(res, 403, xmlError('Forbidden.'))
  }
  try {
    const out = await handleDialResult({
      query: queryOf(req),
      params,
      baseUrl: getPublicBaseUrl(req),
    })
    return sendXml(res, out.status || 200, out.xml)
  } catch (error) {
    console.error('[call-dial-result]', error?.message || error)
    return sendXml(res, 500, xmlError('Service error.'))
  }
}
