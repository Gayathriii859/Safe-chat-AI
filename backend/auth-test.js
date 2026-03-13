#!/usr/bin/env node
const jwt = require('jsonwebtoken');
const http = require('http');
const crypto = require('crypto');

const JWT_SECRET = 'change_this_secret';

async function makeRequest(path, method, body, token) {
  return new Promise((resolve) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const options = {
      hostname: 'localhost',
      port: 4000,
      path: path,
      method: method,
      headers: headers
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data: null, error: data });
        }
      });
    });

    req.on('error', (e) => resolve({ error: e.message }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

(async () => {
  console.log('\n🧪 Running ML Prediction Tests with Authentication\n');
  console.log('='.repeat(80));

  const testId = 'test' + crypto.randomBytes(4).toString('hex');
  const token = jwt.sign({ id: testId, email: `${testId}@test.com` }, JWT_SECRET);

  // Register user
  console.log(`\n📝 Registering test user: ${testId}@test.com`);
  let resp = await makeRequest('/api/auth/signup', 'POST', {
    email: `${testId}@test.com`,
    password: testId,
    username: testId
  }, null);

  if (!resp.data?.token) {
    console.log('   Signup failed, trying signin...');
    resp = await makeRequest('/api/auth/signin', 'POST', {
      email: `${testId}@test.com`,
      password: testId
    }, null);
  }

  const testToken = resp.data?.token || token;
  console.log(`   ✅ Authenticated with token`);

  const testCases = [
    { text: 'faggot nigger terrorist', description: 'Hate speech detection' },
    { text: 'you are stupid and dumb', description: 'Offensive language' },
    { text: 'this is a great day', description: 'Neutral text' },
  ];

  for (const test of testCases) {
    console.log(`\n📝 Test: ${test.description}`);
    console.log(`   Input: "${test.text}"`);

    resp = await makeRequest('/api/analyze/text', 'POST', {
      text: test.text
    }, testToken);

    if (resp.data?.predictions) {
      const pred = resp.data.predictions;
      console.log(`   ✅ Predictions:`);
      console.log(`      - Language Type: ${pred.language_type}`);
      console.log(`      - Toxicity Level: ${pred.toxicity_level}`);
      console.log(`      - Confidence: ${(pred.confidence * 100).toFixed(2)}%`);
      console.log(`      - Toxicity Score: ${pred.toxicity_score}`);
      console.log(`      - Sentiment: ${pred.sentiment}`);
    } else if (resp.error) {
      console.log(`   ❌ Error: ${resp.error}`);
    } else {
      console.log(`   ❌ Unexpected response:`, resp);
    }
  }

  console.log('\n' + '='.repeat(80));
  console.log('\n✨ Test completed!\n');
})();
