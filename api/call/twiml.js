// Twilio voice webhook: returns the TwiML menu for a confirmation call.
// Twilio POSTs here (with X-Twilio-Signature) when the customer answers.

import { sendXml, getPublicBaseUrl, readTwilioParams, validateTwilioSignature, xmlError } from '../_lib/twilio.js'
import { buildOrderTwiML } from '../_lib/confirm-call.js'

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
    const query = queryOf(req)
    const out = await buildOrderTwiML({
      scope: String(query.scope || 'order'),
      orderId: query.id,
      attempt: query.a,
      repeat: query.repeat === '1',
      baseUrl: getPublicBaseUrl(req),
    })
    return sendXml(res, out.status || 200, out.xml)
  } catch (error) {
    console.error('[call-twiml]', error?.message || error)
    return sendXml(res, 500, xmlError('Service error.'))
  }
}
