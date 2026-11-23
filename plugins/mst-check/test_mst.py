# SPDX-License-Identifier: Apache-2.0
import unittest
from mst import check

class CheckTest(unittest.TestCase):
    def test_valid_ten_digits(self):
        for code in ['0300588569', '0101248141', '0100109106']:
            self.assertEqual(check(code, allow_branch=False), ('valid', code))

    def test_wrong_check_digit(self):
        self.assertEqual(check('0300588568', allow_branch=False)[0], 'invalid')

    def test_spaces_and_dashes_are_ignored(self):
        self.assertEqual(check(' 0300-588-569 ', allow_branch=False), ('valid', '0300588569'))

    def test_branch_code(self):
        self.assertEqual(check('0300588569-001', allow_branch=True), ('valid', '0300588569001'))
        self.assertEqual(check('0300588569001', allow_branch=False)[0], 'invalid')
        self.assertEqual(check('0300588569000', allow_branch=True)[0], 'invalid')

    def test_garbage(self):
        for code in ['', 'abc', '123', None, '03005885690012', 300588569, True, '\u00b2' * 10, '\u0660\u0663\u0660\u0660\u0665\u0668\u0668\u0665\u0666\u0669']:
            self.assertEqual(check(code, allow_branch=True)[0], 'invalid')

if __name__ == '__main__':
    unittest.main()
