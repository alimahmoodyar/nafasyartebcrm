"""Check the same build constant used in the admin header. No credentials or form submissions."""
import http.cookiejar
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

class StopRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def check():
    source = (Path(__file__).resolve().parents[1] / 'lib/release-number.ts').read_text(encoding='utf-8')
    expected = int(re.search(r'releaseNumber\s*=\s*(\d+)', source)[1])
    path = '/warranty/activate?release_check=' + str(time.time_ns())
    url = 'https://newcrm.nafasyar.com' + path
    client = urllib.request.build_opener(StopRedirect(), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    for _ in range(3):
        try:
            with client.open(urllib.request.Request(url, headers={'Cache-Control': 'no-cache'}), timeout=10) as response:
                html = response.read(500000)
        except urllib.error.HTTPError as error:
            if error.code == 307 and error.headers.get('Location') in (url, path):
                continue
            raise
        found = re.findall(rb'/warranty-form/activation\.js\?v=(\d+)"', html)
        if len(found) != 1:
            raise ValueError('no unique release marker')
        actual = int(found[0])
        print('Expected', expected, 'server', actual, 'at', time.strftime('%Y-%m-%d %H:%M:%S %z'))
        return 0 if expected == actual else 1
    raise ValueError('redirect loop')

if __name__ == '__main__':
    try:
        sys.exit(check())
    except Exception as error:
        print('Unable to verify live version:', type(error).__name__, getattr(error, 'code', ''), file=sys.stderr)
        sys.exit(2)
