"""
Test the toxicity inference server for cyberbullying detection
"""
import requests
import json
import sys
import io

# Fix encoding on Windows
if sys.stdout.encoding != 'utf-8':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

BASE_URL = "http://localhost:8001"

TEST_CASES = [
    ("kill yourself", "THREAT", True, 0.70),
    ("kys", "THREAT", True, 0.70),
    ("I hope you die", "THREAT", True, 0.70),
    ("you're so stupid", "BULLYING", True, 0.30),
    ("idiot", "BULLYING", True, 0.20),
    ("stupid", "BULLYING", True, 0.10),
    ("you suck", "MILD", False, 0.0),
    ("normal message", "SAFE", False, 0.0),
    ("hello friend", "SAFE", False, 0.0),
    ("how are you doing", "SAFE", False, 0.0),
    ("f*** you", "PROFANITY", True, 0.40),
    ("shut up loser", "BULLYING", True, 0.20),
]

def test_prediction(text, category, should_be_abusive, min_score):
    """Test a single prediction"""
    try:
        response = requests.post(
            f"{BASE_URL}/predict",
            json={"text": text},
            timeout=5
        )
        result = response.json()["result"]
        
        is_abusive = result["is_abusive"]
        score = result["abuse_score"]
        abuse_type = result["abuse_type"]
        
        # Check if prediction matches expectation
        matches_expectation = (is_abusive == should_be_abusive)
        score_ok = (score >= min_score) if should_be_abusive else True
        
        status = "[PASS]" if (matches_expectation and score_ok) else "[FAIL]"
        
        print(f"\n{status} [{category}]")
        print(f"  Text: {text}")
        print(f"  Expected: abusive={should_be_abusive}, min_score={min_score}")
        print(f"  Got:      abusive={is_abusive}, score={score:.4f}")
        print(f"  Type:     {abuse_type}")
        
        return matches_expectation and score_ok
        
    except Exception as e:
        print(f"\n[ERROR] [{category}]: {text}")
        print(f"  {str(e)}")
        return False

def main():
    print("=" * 70)
    print("CYBERBULLYING DETECTION TEST SUITE")
    print("=" * 70)
    
    results = []
    for text, category, should_be_abusive, min_score in TEST_CASES:
        passed = test_prediction(text, category, should_be_abusive, min_score)
        results.append(passed)
    
    # Summary
    passed = sum(results)
    total = len(results)
    percentage = (passed / total * 100) if total > 0 else 0
    
    print("\n" + "=" * 70)
    print(f"RESULTS: {passed}/{total} tests passed ({percentage:.1f}%)")
    print("=" * 70)
    
    return 0 if passed == total else 1

if __name__ == "__main__":
    sys.exit(main())
