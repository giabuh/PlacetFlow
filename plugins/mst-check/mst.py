# SPDX-License-Identifier: Apache-2.0
# Vietnamese tax code (mã số thuế) check digit.
# Source of the weights: https://chogia.vn/ma-so-thue/cong-cu/kiem-tra-mst (a third-party tool, NOT an official publication).
# Official texts (TT 80/2012/TT-BTC, TT 86/2024/TT-BTC Điều 5) only say N10 is the check digit; they give no algorithm.
WEIGHTS = (31, 29, 23, 19, 17, 13, 7, 5, 3)

def _ten_ok(d):
    return len(d) == 10 and 10 - sum(int(c) * w for c, w in zip(d, WEIGHTS)) % 11 == int(d[9])

def check(code, allow_branch):
    """Returns ('valid' | 'invalid', normalized digits)."""
    if not isinstance(code, str):
        return ('invalid', '')
    d = ''.join(ch for ch in code if ch not in ' -')
    if not (d.isascii() and d.isdigit()):
        return ('invalid', d)
    if len(d) == 10 and _ten_ok(d):
        return ('valid', d)
    if len(d) == 13 and allow_branch and _ten_ok(d[:10]) and d[10:] != '000':
        return ('valid', d)
    return ('invalid', d)
