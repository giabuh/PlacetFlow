# SPDX-License-Identifier: Apache-2.0
import io
import json
import unittest
import unittest.mock
import urllib.error

import main


class FakeRes:
    def __init__(self, status, body):
        self.status, self._raw = status, json.dumps(body).encode() if body is not None else b''
    def read(self): return self._raw
    def __enter__(self): return self
    def __exit__(self, *a): return False


def fake_net(routes, calls):
    """routes: path suffix -> list of (status, body) answers, consumed in order (the last one repeats)."""
    def opener(req, timeout=None):
        key = req.full_url.rsplit('/', 1)[-1] if 'token' in req.full_url else req.full_url.split('/api/plugin')[1]
        calls.append((key, req.headers.get('Authorization'), req.data))
        answers = routes[key if key in routes else next(k for k in routes if key.endswith(k))]
        status, body = answers.pop(0) if len(answers) > 1 else answers[0]
        if status >= 400:
            raise urllib.error.HTTPError(req.full_url, status, 'x', {}, io.BytesIO(json.dumps(body).encode() if body else b''))
        return FakeRes(status, body)
    return opener


def client(routes, calls):
    return main.Client('http://gw', 'http://kc/token', 'plugin-mst-check', 's3cret', opener=fake_net(routes, calls), clock=lambda: 0)


TOKEN = {'token': [(200, {'access_token': 'T', 'expires_in': 300})]}
JOB = {'jobId': 'j1', 'config': {'allowBranch': 'no'}, 'inputs': {'taxCode': '0300588569'}}


class HandleTest(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(main.handle(JOB), {'port': 'valid', 'writes': {'normalized': '0300588569'}})

    def test_branch_needs_config(self):
        job = {**JOB, 'inputs': {'taxCode': '0300588569-001'}}
        self.assertEqual(main.handle(job)['port'], 'invalid')
        self.assertEqual(main.handle({**job, 'config': {'allowBranch': 'yes'}})['port'], 'valid')

    def test_missing_or_null_input_is_invalid(self):
        for job in ({'jobId': 'j', 'config': {}, 'inputs': {}}, {'jobId': 'j', 'config': {}, 'inputs': {'taxCode': None}}):
            self.assertEqual(main.handle(job), {'port': 'invalid', 'writes': {'normalized': ''}})

    def test_fail_body_is_capped_and_never_empty(self):
        self.assertEqual(len(main.fail_body(ValueError('x' * 900))['message']), 500)
        self.assertTrue(main.fail_body(ValueError(''))['message'])


class StepTest(unittest.TestCase):
    def test_complete_posts_the_result_with_the_bearer_token(self):
        calls = []
        c = client({**TOKEN, '/jobs/acquire': [(200, {'jobs': [JOB]})], '/jobs/j1/complete': [(200, {'ok': True})]}, calls)
        self.assertTrue(main.step(c))
        key, auth, data = calls[-1]
        self.assertEqual((key, auth), ('/jobs/j1/complete', 'Bearer T'))
        self.assertEqual(json.loads(data), main.handle(JOB))

    def test_empty_acquire_answer_is_idle(self):
        self.assertFalse(main.step(client({**TOKEN, '/jobs/acquire': [(200, None)]}, [])))

    def test_401_refreshes_the_token_once(self):
        calls = []
        c = client({**TOKEN, '/jobs/acquire': [(401, {'message': 'x'}), (200, {'jobs': []})]}, calls)
        self.assertFalse(main.step(c))
        self.assertEqual([k for k, *_ in calls].count('token'), 2)

    def test_403_on_complete_is_logged_and_the_loop_continues(self):
        for status in (403, 404, 400):
            c = client({**TOKEN, '/jobs/acquire': [(200, {'jobs': [JOB]})], '/jobs/j1/complete': [(status, {'message': 'no'})]}, [])
            self.assertTrue(main.step(c))

    def test_an_exception_in_a_job_is_reported_through_fail(self):
        calls = []
        c = client({**TOKEN, '/jobs/acquire': [(200, {'jobs': [JOB]})], '/jobs/j1/fail': [(200, {'ok': True})]}, calls)
        orig, main.handle = main.handle, lambda job: 1 / 0
        try:
            self.assertTrue(main.step(c))
        finally:
            main.handle = orig
        key, _, data = calls[-1]
        self.assertEqual(key, '/jobs/j1/fail')
        self.assertIn('ZeroDivisionError', json.loads(data)['message'])

    def test_token_failure_and_server_errors_raise_oserror_without_the_secret(self):
        with self.assertRaises(OSError) as cm:
            main.step(client({'token': [(500, {'error': 's3cret'})]}, []))
        self.assertNotIn('s3cret', str(cm.exception))
        with self.assertRaises(OSError):
            main.step(client({**TOKEN, '/jobs/acquire': [(503, None)]}, []))

    def test_network_error_is_oserror(self):
        def boom(req, timeout=None): raise urllib.error.URLError('down')
        with self.assertRaises(OSError):
            main.step(main.Client('http://gw', 'http://kc/token', 'c', 's', opener=boom))


class EmptySecretTest(unittest.TestCase):
    def test_empty_secret_waits_instead_of_exiting(self):
        class Stop(Exception):
            pass
        naps = []

        def sleep(s):
            naps.append(s)
            if len(naps) == 2:
                raise Stop

        env = {'PLACETFLOW_URL': 'http://x', 'KEYCLOAK_TOKEN_URL': 'http://k', 'PLUGIN_CLIENT_ID': 'plugin-mst-check', 'PLUGIN_CLIENT_SECRET': ''}
        with unittest.mock.patch.object(main, 'log'), self.assertRaises(Stop):
            main.main(env, sleep=sleep)
        self.assertEqual(naps, [3600, 3600])


if __name__ == '__main__':
    unittest.main()
