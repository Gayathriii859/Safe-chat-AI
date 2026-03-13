#!/usr/bin/env node
/**
 * Debug ML Integration Response
 */

const http = require('http');

const fakeToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QtdXNlciIsImlhdCI6MTcwMDAwMDAwMH0.fake';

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
        console.log('Status Code:', res.statusCode);
        console.log('Response Headers:', res.headers);
        console.log('Response Body:');
        try {
          const parsed = JSON.parse(data);
          console.log(JSON.stringify(parsed, null, 2));
        } catch (e) {
          console.log(data);
        }
        resolve();
      });
    });

    req.on('error', (e) => {
      console.error('Request error:', e);
      reject(e);
    });

    req.write(postData);
    req.end();
  });
}

testAnalyzeEndpoint('faggot nigger terrorist');
