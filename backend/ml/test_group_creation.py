#!/usr/bin/env python3
"""
Group Creation API Test Suite
Tests all group creation functionality with proper error handling
"""

import requests
import json
import time
import sys

# Configuration
BACKEND_URL = "http://localhost:8000"
TEST_TOKEN = None  # Set this to your auth token for testing

class GroupCreationTester:
    def __init__(self, base_url=BACKEND_URL, token=None):
        self.base_url = base_url
        self.token = token
        self.headers = {
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {token}' if token else ''
        }
        self.test_results = []

    def test_valid_group_creation(self):
        """Test: Valid group creation with all required fields"""
        print("\n✅ Test 1: Valid Group Creation")
        try:
            payload = {
                "groupName": "Test Group",
                "description": "This is a test group"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 201 and response.json().get('success'):
                print(f"   ✓ Status: {response.status_code}")
                print(f"   ✓ Group ID: {response.json()['data']['group']['id']}")
                print(f"   ✓ Group Name: {response.json()['data']['group']['name']}")
                self.test_results.append(("Valid Creation", True))
                return response.json()['data']['group']['id']
            else:
                print(f"   ✗ Failed: {response.status_code} - {response.text}")
                self.test_results.append(("Valid Creation", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Valid Creation", False))

    def test_missing_group_name(self):
        """Test: Missing group name - should fail"""
        print("\n❌ Test 2: Missing Group Name")
        try:
            payload = {
                "description": "Test without name"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 400:
                print(f"   ✓ Correctly rejected: {response.json()['message']}")
                self.test_results.append(("Missing Name Error", True))
            else:
                print(f"   ✗ Should have failed but got: {response.status_code}")
                self.test_results.append(("Missing Name Error", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Missing Name Error", False))

    def test_group_name_too_long(self):
        """Test: Group name > 100 characters - should fail"""
        print("\n❌ Test 3: Group Name Too Long")
        try:
            payload = {
                "groupName": "A" * 101,  # 101 characters
                "description": "Test too long name"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 400:
                print(f"   ✓ Correctly rejected: {response.json()['message']}")
                self.test_results.append(("Name Too Long Error", True))
            else:
                print(f"   ✗ Should have failed but got: {response.status_code}")
                self.test_results.append(("Name Too Long Error", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Name Too Long Error", False))

    def test_description_too_long(self):
        """Test: Description > 500 characters - should fail"""
        print("\n❌ Test 4: Description Too Long")
        try:
            payload = {
                "groupName": "Valid Name",
                "description": "B" * 501  # 501 characters
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 400:
                print(f"   ✓ Correctly rejected: {response.json()['message']}")
                self.test_results.append(("Description Too Long Error", True))
            else:
                print(f"   ✗ Should have failed but got: {response.status_code}")
                self.test_results.append(("Description Too Long Error", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Description Too Long Error", False))

    def test_xss_attempt_name(self):
        """Test: XSS payload in group name - should be sanitized"""
        print("\n🛡️  Test 5: XSS Prevention (Group Name)")
        try:
            payload = {
                "groupName": "<script>alert('XSS')</script>",
                "description": "Testing XSS prevention"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 201:
                group_name = response.json()['data']['group']['name']
                if '<script>' not in group_name:
                    print(f"   ✓ XSS payload sanitized")
                    print(f"   ✓ Sanitized name: {group_name}")
                    self.test_results.append(("XSS Prevention (Name)", True))
                else:
                    print(f"   ✗ XSS payload not sanitized: {group_name}")
                    self.test_results.append(("XSS Prevention (Name)", False))
            else:
                print(f"   ⚠️  Request failed: {response.status_code}")
                self.test_results.append(("XSS Prevention (Name)", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("XSS Prevention (Name)", False))

    def test_html_tags_sanitization(self):
        """Test: HTML tags in description - should be removed"""
        print("\n🛡️  Test 6: HTML Sanitization (Description)")
        try:
            payload = {
                "groupName": "HTML Test",
                "description": "<img src=x onerror='alert(1)'> Test <b>bold</b>"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 201:
                description = response.json()['data']['group']['description']
                if '<img' not in description and '<b>' not in description:
                    print(f"   ✓ HTML tags removed")
                    print(f"   ✓ Sanitized description: {description}")
                    self.test_results.append(("HTML Sanitization", True))
                else:
                    print(f"   ✗ HTML not fully sanitized: {description}")
                    self.test_results.append(("HTML Sanitization", False))
            else:
                print(f"   ⚠️  Request failed: {response.status_code}")
                self.test_results.append(("HTML Sanitization", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("HTML Sanitization", False))

    def test_duplicate_group_name(self):
        """Test: Duplicate group name - should fail"""
        print("\n❌ Test 7: Duplicate Group Name")
        try:
            payload = {
                "groupName": "Duplicate Test Group",
                "description": "First creation"
            }
            
            # Create first group
            response1 = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response1.status_code != 201:
                print(f"   ⚠️  Initial creation failed: {response1.status_code}")
                self.test_results.append(("Duplicate Prevention", False))
                return
            
            # Try to create duplicate
            response2 = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response2.status_code == 409:
                print(f"   ✓ Correctly rejected duplicate: {response2.json()['message']}")
                self.test_results.append(("Duplicate Prevention", True))
            else:
                print(f"   ⚠️  Unexpected status: {response2.status_code}")
                self.test_results.append(("Duplicate Prevention", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Duplicate Prevention", False))

    def test_empty_name(self):
        """Test: Empty or whitespace-only name - should fail"""
        print("\n❌ Test 8: Empty Group Name")
        try:
            payload = {
                "groupName": "   ",  # Only whitespace
                "description": "Test empty name"
            }
            response = requests.post(
                f"{self.base_url}/api/groups/create",
                json=payload,
                headers=self.headers,
                timeout=5
            )
            
            if response.status_code == 400:
                print(f"   ✓ Correctly rejected empty name: {response.json()['message']}")
                self.test_results.append(("Empty Name Error", True))
            else:
                print(f"   ✗ Should have failed but got: {response.status_code}")
                self.test_results.append(("Empty Name Error", False))
        except Exception as e:
            print(f"   ✗ Error: {e}")
            self.test_results.append(("Empty Name Error", False))

    def run_all_tests(self):
        """Run all test cases"""
        print("=" * 60)
        print("GROUP CREATION API TEST SUITE")
        print("=" * 60)
        
        if not self.token:
            print("\n⚠️  WARNING: No authentication token provided.")
            print("   Some tests may fail due to missing authorization.")
            print("   Set TEST_TOKEN in this script to run full tests.\n")
        
        self.test_valid_group_creation()
        time.sleep(0.5)
        self.test_missing_group_name()
        time.sleep(0.5)
        self.test_group_name_too_long()
        time.sleep(0.5)
        self.test_description_too_long()
        time.sleep(0.5)
        self.test_xss_attempt_name()
        time.sleep(0.5)
        self.test_html_tags_sanitization()
        time.sleep(0.5)
        self.test_empty_name()
        # self.test_duplicate_group_name()  # Commented as it needs existing group from same user
        
        self.print_summary()

    def print_summary(self):
        """Print test summary"""
        print("\n" + "=" * 60)
        print("TEST SUMMARY")
        print("=" * 60)
        
        passed = sum(1 for _, result in self.test_results if result)
        total = len(self.test_results)
        
        print(f"\nResults: {passed}/{total} tests passed\n")
        
        for test_name, result in self.test_results:
            status = "✅ PASS" if result else "❌ FAIL"
            print(f"  {status}: {test_name}")
        
        print("\n" + "=" * 60)
        if passed == total:
            print("✅ ALL TESTS PASSED!")
        else:
            print(f"❌ {total - passed} test(s) failed")
        print("=" * 60)

if __name__ == "__main__":
    tester = GroupCreationTester(base_url=BACKEND_URL, token=TEST_TOKEN)
    tester.run_all_tests()
