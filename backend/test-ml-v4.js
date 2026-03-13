#!/usr/bin/env node
/**
 * Test ML Integration with v4 Model
 * Tests the analyze endpoints with various text samples
 */

const http = require('http');

// Generate a fake JWT token for testing
const fakeToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QtdXNlciIsImlhdCI6MTcwMDAwMDAwMH0.fake';

const testSamples = [
  {
    text: 'have a wonderful day',
    expected: 'neutral'
  },
  {
    text: 'faggot nigger terrorist',
    expected: 'hate_speech'
  },
  {
    text: 'you are stupid',
    expected: 'offensive_language'
  },
  {
    text: 'i love coding',
    expected: 'neutral'
  },
  {
    text: 'this is really offensive language',
    expected: 'offensive_language'
  },
];

async function testAnalyzeEndpoint(text) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({ text });

    const options = {
      hostname: 'localhost',
      port: 4000,
      path: '/api/analyze/text',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        'Authorization': `Bearer ${fakeToken}`
      }
    };

    const req = http.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          resolve({ success: true, data: response });
        } catch (e) {
          resolve({ success: false, error: `Invalid JSON: ${data}` });
        }
      });
    });

    req.on('error', (e) => {
      reject(e);
    });

    req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('🧪 Testing ML Model Integration (v4)\n');
  console.log('=' .repeat(70));

  let passed = 0;
  let failed = 0;

  for (const sample of testSamples) {
    try {
      console.log(`\n📝 Testing: "${sample.text}"`);
      console.log(`   Expected: ${sample.expected}`);

      const result = await testAnalyzeEndpoint(sample.text);

      if (result.success) {
        const prediction = result.data.predictions || {};
        console.log(`   ✓ Response received`);
        if (prediction.toxicity_level) {
          console.log(`   Detected: ${prediction.toxicity_level}`);
          console.log(`   Confidence: ${prediction.confidence * 100}%`);
          passed++;
        } else {
          console.log(`   ⚠️  No toxicity_level in response`);
          failed++;
        }
      } else {
        console.log(`   ✗ Error: ${result.error}`);
        failed++;
      }
    } catch (e) {
      console.log(`   ✗ Exception: ${e.message}`);
      failed++;
    }
  }

  console.log('\n' + '=' .repeat(70));
  console.log(`\n✅ Passed: ${passed}/${testSamples.length}`);
  console.log(`❌ Failed: ${failed}/${testSamples.length}`);
  console.log('\n' + '=' .repeat(70));

  process.exit(failed > 0 ? 1 : 0);
}

runTests();
