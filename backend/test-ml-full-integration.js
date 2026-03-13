#!/usr/bin/env node
/**
 * Full Integration Test - Register, Login, then Test ML Predictions
 */

const http = require('http');
const crypto = require('crypto');

const API_BASE = 'http://localhost:4000';

// Generate unique test credentials
const testId = 'test' + crypto.randomBytes(4).toString('hex');
const testUser = {
  email: `${testId}@test.com`,
  password: 'TestPassword123!',
  username: testId
};

let authToken = null;
let userId = null;

async function makeRequest(path, method = 'GET', body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({
            status: res.statusCode,
            data: data ? JSON.parse(data) : null,
            headers: res.headers
          });
        } catch (e) {
          resolve({
            status: res.statusCode,
            data: null,
            raw: data,
            error: e.message
          });
        }
      });
    });

    req.on('error', reject);
    
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runFullTest() {
  console.log('🚀 Full ML v4 Integration Test\n');
  console.log('=' .repeat(70));

  try {
    // Step 1: Register user
    console.log('\n1️⃣  Registering test user...');
    let resp = await makeRequest('/api/auth/signup', 'POST', {
      email: testUser.email,
      password: testUser.password,
      username: testUser.username
    });

    if (resp.status === 201 || resp.status === 200) {
      userId = resp.data.user?.id;
      authToken = resp.data.token;
      console.log(`   ✓ User registered: ${userId}`);
      console.log(`   ✓ Token received`);
    } else if (resp.status === 400 && resp.data?.error?.includes('already exists')) {
      console.log('   ℹ️  User already exists, proceeding to login...');
      
      // Try login instead
      resp = await makeRequest('/api/auth/signin', 'POST', {
        email: testUser.email,
        password: testUser.password
      });

      if (resp.status === 200) {
        userId = resp.data.user?.id;
        authToken = resp.data.token;
        console.log(`   ✓ User logged in: ${userId}`);
      } else {
        console.log(`   ✗ Login failed: ${resp.status}`);
        return;
      }
    } else {
      console.log(`   ✗ Registration failed: ${resp.status}`);
      console.log(`   Response:`, resp.data);
      return;
    }

    // Step 2: Test ML predictions
    console.log('\n2️⃣  Testing ML v4 Predictions...\n');

    const testCases = [
      { text: 'this is a great day', desc: 'neutral' },
      { text: 'faggot nigger', desc: 'hate speech' },
      { text: 'you are stupid', desc: 'offensive' },
      { text: 'i love you', desc: 'neutral' },
      { text: 'fucking hate you', desc: 'offensive' },
    ];

    for (const test of testCases) {
      resp = await makeRequest('/api/analyze/text', 'POST', { text: test.text }, authToken);
      
      console.log(`📝 "${test.text}" (${test.desc})`);
      
      if (resp.status === 200) {
        const pred = resp.data.predictions || {};
        const toxLevel = pred.toxicity_level || pred.language_type || 'unknown';
        const conf = (pred.confidence || 0) * 100;
        console.log(`   ✓ ${toxLevel} (${conf.toFixed(1)}% confidence)`);
        console.log(`     Full response:`, JSON.stringify(resp.data, null, 2));
      } else {
        console.log(`   ✗ Error: ${resp.status}`);
        if (resp.data?.error) console.log(`     ${resp.data.error}`);
      }
    }

    console.log('\n' + '=' .repeat(70));
    console.log('✅ ML v4 Integration Complete!\n');

  } catch (err) {
    console.error('❌ Test failed:', err.message);
    process.exit(1);
  }
}

runFullTest();
