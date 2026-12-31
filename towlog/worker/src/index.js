// TowLog voice server: turns a short WAV recording from the app into text with Azure Speech.
// iPhone home-screen apps cannot use the browser's own speech recognition, so the app records
// the audio itself and sends it here. The Azure key stays in Cloudflare secrets.
const LANGS = ['fa-IR', 'en-CA', 'en-US'];
const MAX_BYTES = 2_100_000; // ~60 s of 16 kHz mono 16-bit PCM

const json = (obj, cors, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || 'https://mfatipey-netizen.github.io').split(',').map(s => s.trim());
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);

    if (url.pathname === '/api/health') return json({ ok: true, stt: !!env.AZURE_SPEECH_KEY }, cors);
    if (url.pathname !== '/api/stt' || req.method !== 'POST') return json({ error: 'not found' }, cors, 404);
    if (!allowed.includes(origin)) return json({ error: 'origin not allowed' }, cors, 403);
    if (!env.AZURE_SPEECH_KEY) return json({ error: 'AZURE_SPEECH_KEY is not set' }, cors, 503);

    const lang = LANGS.includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'en-CA';
    const audio = await req.arrayBuffer();
    if (!audio.byteLength) return json({ error: 'empty audio' }, cors, 400);
    if (audio.byteLength > MAX_BYTES) return json({ error: 'recording too long' }, cors, 413);

    const region = env.AZURE_SPEECH_REGION || 'canadacentral';
    const r = await fetch(
      `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${lang}&format=simple`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
          'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
          Accept: 'application/json',
        },
        body: audio,
      }
    );
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: `speech service ${r.status}` }, cors, 502);
    return json({ text: j.DisplayText || '', status: j.RecognitionStatus || '' }, cors);
  },
};
