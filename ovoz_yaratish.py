#!/usr/bin/env python3
"""Aqlli Ot — ilova gaplarini ovoz fayllariga aylantiradi (audio/<id>.mp3).

Ovoz manbai (birinchi topilgani ishlatiladi):
  OVOZ_XIZMAT=gapiring                  — Gapiring (bepul, ochiq model, kalit kerak emas) [standart]
  AISHA_API_KEY                         — Aisha AI (Gulnoza ovozi)
  AZURE_SPEECH_KEY + AZURE_SPEECH_REGION — Microsoft Azure (Madina ovozi)
Kalitlar faqat muhit o'zgaruvchisidan olinadi, hech qachon faylga yozilmaydi.

Gapiring: "Gapiring by Gapi, an adaptation of Kyutai Pocket TTS" — model CC BY 4.0, kod MIT.

Xususiyatlari:
  * Avval yaratilgan fayllarni o'tkazib yuboradi — istalgan vaqtda qayta ishga tushirsa bo'ladi.
  * Balans/limit tugasa, tayyor fayllarni saqlab, xabar berib to'xtaydi.
  * Oxirida nechta gap ovozsiz qolganini aytadi.
"""
import json, os, sys, time, subprocess, shutil, tempfile, urllib.request, urllib.error, urllib.parse
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.abspath(__file__))
LIST = os.path.join(ROOT, 'ovoz_matnlari.json')
OUT = os.path.join(ROOT, 'audio')

AISHA = os.environ.get('AISHA_API_KEY', '').strip()
AISHA_BASE = os.environ.get('AISHA_BASE', 'https://back.aisha.group')  # faqat sinov uchun o'zgartiriladi
AZ_KEY = os.environ.get('AZURE_SPEECH_KEY', '').strip()
AZ_REGION = os.environ.get('AZURE_SPEECH_REGION', '').strip()


class LimitReached(Exception):
    pass


def http(url, data=None, headers=None, method=None, timeout=90):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def to_mp3(raw, ext):
    """WAV (yoki boshqa) faylni kichik MP3 ga aylantiradi."""
    if ext == 'mp3':
        return raw
    if not shutil.which('ffmpeg'):
        sys.exit("ffmpeg topilmadi. O'rnating: https://ffmpeg.org (GitHub Actions'da o'zi bor).")
    with tempfile.TemporaryDirectory() as d:
        src, dst = os.path.join(d, 'in.' + ext), os.path.join(d, 'out.mp3')
        open(src, 'wb').write(raw)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', src, '-ac', '1', '-ar', '24000', '-b:a', '48k', dst], check=True)
        return open(dst, 'rb').read()


def aisha_tts(text):
    body = urllib.parse.urlencode({'transcript': text, 'language': 'uz', 'model': 'Gulnoza', 'mood': 'Cheerful', 'speed': os.environ.get('OVOZ_TEZLIK', '1.0')}).encode()
    try:
        st, res = http(AISHA_BASE + '/api/v1/tts/post/', body, {'X-Api-Key': AISHA, 'Accept-Language': 'uz', 'Content-Type': 'application/x-www-form-urlencoded'}, 'POST')
    except urllib.error.HTTPError as e:
        msg = e.read().decode('utf8', 'ignore')[:300]
        if e.code == 402:
            raise LimitReached("Aisha balansi tugadi (402). " + msg)
        if e.code in (401, 403):
            sys.exit("Aisha kaliti noto'g'ri yoki ruxsat yo'q (%d): %s" % (e.code, msg))
        raise RuntimeError('Aisha xatosi %d: %s' % (e.code, msg))
    j = json.loads(res)
    path = j.get('audio_path') or j.get('audio_url')
    if not path:
        raise RuntimeError('Aisha javobida audio yo\'q: %s' % str(j)[:300])
    url = path if path.startswith('http') else AISHA_BASE + path
    try:
        _, raw = http(url, headers={'X-Api-Key': AISHA})
    except urllib.error.HTTPError:
        _, raw = http(url)
    return to_mp3(raw, os.path.splitext(urllib.parse.urlparse(url).path)[1].lstrip('.').lower() or 'wav')


_GAP = None
def gapiring_tts(text):
    """Bepul ochiq model (CPU). Birinchi chaqiriqda model Hugging Face'dan bir marta yuklanadi."""
    global _GAP
    if _GAP is None:
        from gapiring import Gapiring
        _GAP = Gapiring(os.environ.get('GAPIRING_MODEL', 'large'), threads=int(os.environ.get('GAPIRING_THREADS', os.cpu_count() or 2)))
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, 'o.wav')
        kw = {'pace': 'slow'} if os.environ.get('GAPIRING_PACE', 'slow') == 'slow' else {}
        _GAP.save(wav, text, voice=os.environ.get('GAPIRING_VOICE', 'f1'), role='assistant', manner=os.environ.get('GAPIRING_MANNER', 'warm'), seed=0, **kw)
        return to_mp3(open(wav, 'rb').read(), 'wav')


def azure_tts(text):
    ssml = ("<speak version='1.0' xml:lang='uz-UZ'><voice name='uz-UZ-MadinaNeural'>"
            "<prosody rate='-8%'>" + escape(text) + "</prosody></voice></speak>").encode('utf8')
    url = 'https://%s.tts.speech.microsoft.com/cognitiveservices/v1' % AZ_REGION
    try:
        _, raw = http(url, ssml, {'Ocp-Apim-Subscription-Key': AZ_KEY, 'Content-Type': 'application/ssml+xml',
                                  'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'aqlli-ot'}, 'POST')
    except urllib.error.HTTPError as e:
        msg = e.read().decode('utf8', 'ignore')[:300]
        if e.code == 429:
            raise RuntimeError('429')  # tezlik cheklovi — biroz kutib qayta urinamiz
        if e.code == 403 and 'quota' in msg.lower():
            raise LimitReached('Azure oylik bepul limiti tugadi. ' + msg)
        if e.code in (401, 403):
            sys.exit("Azure kaliti yoki hududi (region) noto'g'ri (%d): %s" % (e.code, msg))
        raise RuntimeError('Azure xatosi %d: %s' % (e.code, msg))
    return raw


def main():
    xizmat = os.environ.get('OVOZ_XIZMAT', '').strip().lower()
    if xizmat == 'gapiring' or (not xizmat and not AISHA and not (AZ_KEY and AZ_REGION)):
        tts, name = gapiring_tts, 'Gapiring (bepul ochiq model, f1 ovozi)'
    elif AISHA:
        tts, name = aisha_tts, 'Aisha AI (Gulnoza)'
    elif AZ_KEY and AZ_REGION:
        tts, name = azure_tts, 'Azure (Madina)'
    else:
        msg = "Kalit topilmadi. AISHA_API_KEY yoki AZURE_SPEECH_KEY va AZURE_SPEECH_REGION ni kiriting."
        if os.environ.get('OVOZ_IXTIYORIY'):
            print("OGOHLANTIRISH: " + msg + " Sayt ovozsiz joylanadi.")
            return
        sys.exit(msg)
    items = json.load(open(LIST, encoding='utf8'))
    os.makedirs(OUT, exist_ok=True)
    todo = [x for x in items if not os.path.exists(os.path.join(OUT, x['id'] + '.mp3'))]
    # Parallel ishlash: OVOZ_QISMLAR ta bo'lak, bu jarayon OVOZ_QISM-raqamlisini oladi
    n, k = int(os.environ.get('OVOZ_QISMLAR', '1')), int(os.environ.get('OVOZ_QISM', '0'))
    if n > 1:
        mine = {x['id'] for i, x in enumerate(items) if i % n == k}   # doimiy taqsimot: ro'yxatdagi o'rni bo'yicha
        todo = [x for x in todo if x['id'] in mine]
        print('Bo\'lak %d/%d' % (k + 1, n), flush=True)
    deadline = time.time() + float(os.environ.get('OVOZ_VAQT', '0')) * 60 if os.environ.get('OVOZ_VAQT') else None
    chars = sum(len(x['matn']) for x in todo)
    print('Xizmat: %s | jami gap: %d | qolgani: %d (%d belgi)' % (name, len(items), len(todo), chars), flush=True)
    done = 0
    try:
        for k, x in enumerate(todo, 1):
            if deadline and time.time() > deadline:
                print('\nVaqt chegarasi: tayyorlari saqlanadi, qolgani keyingi safar davom etadi.', flush=True)
                break
            for attempt in range(5):
                try:
                    mp3 = tts(x['matn'])
                    break
                except LimitReached:
                    raise
                except Exception as e:  # tarmoq uzilishi va h.k.
                    if attempt == 4:
                        raise
                    wait = 3 * (attempt + 1)
                    print('  qayta urinish (%s), %ds kutamiz...' % (str(e)[:80], wait), flush=True)
                    time.sleep(wait)
            tmp = os.path.join(OUT, x['id'] + '.part')
            open(tmp, 'wb').write(mp3)
            os.replace(tmp, os.path.join(OUT, x['id'] + '.mp3'))
            done += 1
            if k % 25 == 0 or k == len(todo):
                print('  %d/%d tayyor' % (k, len(todo)), flush=True)
    except LimitReached as e:
        print('\nTO\'XTADI: ' + str(e), flush=True)
    left = sum(1 for x in todo if not os.path.exists(os.path.join(OUT, x['id'] + '.mp3')))
    print('\nBu safar yaratildi: %d. Ovozsiz qolgan gaplar: %d.' % (done, left))
    if left:
        print("Qolganlari keyingi ishga tushirishda davom etadi — tayyorlari qayta yaratilmaydi.")
    else:
        print('HAMMA GAPLAR OVOZLI. ✔')


if __name__ == '__main__':
    main()
