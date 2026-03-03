const twilio = require('twilio');

let client = null;

function getTwilioClient() {
  if (client) return client;

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;

  if (!sid || !token || sid === 'your_account_sid') {
    console.log('[WhatsApp] Twilio credentials not configured.');
    return null;
  }

  client = twilio(sid, token);
  return client;
}

async function sendWhatsAppMessage(toPhone, message) {
  const twilio = getTwilioClient();
  if (!twilio) {
    return { success: false, error: 'Twilio not configured. Add TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN to .env' };
  }

  // Strip non-digits, then format as whatsapp:+<number>
  const digits = toPhone.replace(/\D/g, '');
  const to = `whatsapp:+${digits}`;
  const from = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886'; // default = Twilio sandbox

  try {
    const msg = await twilio.messages.create({ from, to, body: message });
    console.log(`[WhatsApp] Sent to ${to} | SID: ${msg.sid}`);
    return { success: true, sid: msg.sid };
  } catch (err) {
    console.error(`[WhatsApp] Failed to send to ${to}: ${err.message}`);
    return { success: false, error: err.message };
  }
}

module.exports = { sendWhatsAppMessage };
