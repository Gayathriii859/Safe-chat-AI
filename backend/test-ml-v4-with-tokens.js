#!/usr/bin/env node
/**
 * Generate valid test JWT token and test ML integration
 */

const jwt = require('jsonwebtoken');
const http = require('http');
const crypto = require('crypto');

const JWT_SECRET = 'change_this_secret'; // From backend/index.js
const testUserId = 'test-user-' + crypto.randomBytes(8).toString('hex');

// Generate a valid JWT token
const token = jwt.sign(
  { id: testUserId, email: 'test@example.com' },
  JWT_SECRET,
  { expiresIn: '1h' }
);

console.log('✅ Generated test token:', token);
console.log('   User ID:', testUserId);

const testSamples = [
  {
    text: 'this is awesome',
    label: 'neutral'
  },
  {
    text: 'faggot nigger terrorist',
    label: 'hate_speech'
  },
  {
    text: 'you are stupid',
    label: 'offensive'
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
        'Authorization': `Bearer ${token}`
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
          resolve({ success: res.statusCode === 200, status: res.statusCode, data: response });
        } catch (e) {
          resolve({ success: false, status: res.statusCode, error: data });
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
  console.log('\n🧪 Testing ML Model v4 Integration\n');
  console.log('=' .repeat(70));

  for (const sample of testSamples) {
    try {
      console.log(`\n📝 Text: "${sample.text}"`);
      const result = await testAnalyzeEndpoint(sample.text);
      
      if (result.success) {
        console.log(`   ✓ Status: ${result.status}`);
        const pred = result.data.predictions || {};
        console.log(`   Toxicity Level: ${pred.toxicity_level || pred.language_type || 'N/A'}`);
        console.log(`   Confidence: ${((pred.confidence || 0) * 100).toFixed(2)}%`);
        console.log(`   Cyberbullying: ${pred.cyberbullying}`);
      } else {
        console.log(`   ✗ Status: ${result.status}`);
        if (result.data.error) {
          console.log(`   Error: ${result.data.error}`);
        } else {
          console.log(`   Response:`, result.error?.substring(0, 100));
        }
      }
    } catch (e) {
      console.log(`   ✗ Exception: ${e.message}`);
    }
  }

  console.log('\n' + '=' .repeat(70));
}

runTests().then(() => {
  console.log('\n✅ ML v4 Integration testing complete!');
}).catch(err => {
  console.error('❌ Test error:', err);
  process.exit(1);
});
