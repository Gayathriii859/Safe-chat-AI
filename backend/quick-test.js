#!/usr/bin/env node
const jwt = require('jsonwebtoken');
const http = require('http');
const crypto = require('crypto');

const JWT_SECRET = 'change_this_secret';
const testId = 'test' + crypto.randomBytes(4).toString('hex');
const token = jwt.sign({ id: testId, email: `${testId}@test.com` }, JWT_SECRET);

async function makeRequest(path, method, body, token) {
  return new Promise((resolve) => {
    const options = {
      hostname: 'localhost',
      port: 4000,
      path: path,
      method: method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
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
  // Register
  let resp = await makeRequest('/api/auth/signup', 'POST', {
    email: `${testId}@test.com`,
    password: testId,
    username: testId
  }, null);
  
  if (!resp.data?.token) {
    resp = await makeRequest('/api/auth/signin', 'POST', {
      email: `${testId}@test.com`,
      password: testId
    }, null);
  }

  const testToken = resp.data?.token || token;

  // Test prediction
  resp = await makeRequest('/api/analyze/text', 'POST', {
    text: 'faggot nigger terrorist'
  }, testToken);

  console.log('Response:', resp.data?.predictions);
})();
