# SPDX-License-Identifier: Apache-2.0
# The mst-check plugin service: signs in to Keycloak with its own client credentials, takes jobs from the PlacetFlow
# plugin broker (docs/schema/plugin-api.openapi.yaml), checks the tax code and reports a port. Stdlib only.
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

from mst import check

IDLE, BACKOFF_MAX = 3, 30


class Fatal(Exception):
    """Not retryable by waiting (a 4xx the service cannot fix for this job)."""


def handle(job):
    """Pure: job -> body for POST /jobs/{id}/complete."""
    code = (job.get('inputs') or {}).get('taxCode')
    allow = (job.get('config') or {}).get('allowBranch') == 'yes'
    port, digits = check(code, allow)
    return {'port': port, 'writes': {'normalized': digits[:2000]}}


def fail_body(exc):
    """Pure: exception -> body for POST /jobs/{id}/fail (message 1..500 chars)."""
    return {'message': (f'{type(exc).__name__}: {exc}' or 'error')[:500]}


class Client:
    def __init__(self, base, token_url, client_id, secret, opener=urllib.request.urlopen, clock=time.monotonic):
        self.base, self.token_url, self.client_id, self.secret = base.rstrip('/'), token_url, client_id, secret
        self.open, self.clock = opener, clock
        self._token, self._until = None, 0

    def _send(self, req):
        """-> (status, parsed json or None). HTTP errors come back as a status; network errors raise OSError."""
        try:
            with self.open(req, timeout=30) as res:
                status, raw = res.status, res.read()
        except urllib.error.HTTPError as e:
            status, raw = e.code, e.read()
        try:
            return status, json.loads(raw) if raw else None
        except ValueError:
            return status, None

    def token(self, force=False):
        if not force and self._token and self.clock() < self._until:
            return self._token
        data = urllib.parse.urlencode({'grant_type': 'client_credentials', 'client_id': self.client_id, 'client_secret': self.secret}).encode()
        status, body = self._send(urllib.request.Request(self.token_url, data=data))
        if status != 200 or not isinstance(body, dict) or not body.get('access_token'):
            raise OSError(f'token request failed: HTTP {status}')  # never include the body: it may echo credentials
        self._token = body['access_token']
        self._until = self.clock() + max(0, int(body.get('expires_in', 60)) - 30)
        return self._token

    def post(self, path, payload):
        for attempt in (0, 1):
            req = urllib.request.Request(self.base + '/api/plugin' + path, data=json.dumps(payload).encode(), method='POST',
                                         headers={'content-type': 'application/json', 'authorization': 'Bearer ' + self.token(force=attempt == 1)})
            status, body = self._send(req)
            if status != 401:
                return status, body
        return status, body


def log(msg):
    print(msg, flush=True)


def step(client):
    """One acquire round. Returns True when a job was handled (so the loop asks again at once)."""
    status, body = client.post('/jobs/acquire', {})
    if status == 429 or status >= 500:
        raise OSError(f'acquire: HTTP {status}')
    if status != 200:
        log(f'acquire refused: HTTP {status}')  # 401 after refresh, 403: the plugin is disabled or has no access
        raise OSError(f'acquire: HTTP {status}')
    jobs = (body or {}).get('jobs') or []
    for job in jobs:
        jid = urllib.parse.quote(str(job['jobId']), safe='')
        try:
            status, _ = client.post(f'/jobs/{jid}/complete', handle(job))
            outcome = 'completed' if status == 200 else f'complete refused HTTP {status}'
        except OSError:
            raise
        except Exception as exc:  # one bad job must not stop the loop
            status, _ = client.post(f'/jobs/{jid}/fail', fail_body(exc))
            outcome = f'failed ({type(exc).__name__}), fail HTTP {status}'
        log(f'job {job["jobId"]}: {outcome}')
    return bool(jobs)


def main(env=os.environ, sleep=time.sleep):
    if not env.get('PLUGIN_CLIENT_SECRET'):
        # Wait instead of exiting: an exited container makes scripts/up.sh report a failed start.
        log('PLUGIN_CLIENT_SECRET is empty: set PLUGIN_MST_SECRET in .env (see README.md), then recreate this service; waiting')
        while True:
            sleep(3600)
    client = Client(env['PLACETFLOW_URL'], env['KEYCLOAK_TOKEN_URL'], env['PLUGIN_CLIENT_ID'], env['PLUGIN_CLIENT_SECRET'])
    errors = 0
    while True:
        try:
            busy = step(client)
            errors, delay = 0, 0 if busy else IDLE
        except OSError as e:
            errors += 1
            delay = min(BACKOFF_MAX, IDLE * 2 ** errors)  # 6, 12, 24, 30 s
            log(f'backing off {delay}s: {e}')
        if delay:
            sleep(delay)


if __name__ == '__main__':
    main()
