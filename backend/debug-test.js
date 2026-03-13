const http = require('http');

async function testPrediction(text) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ text });
    const options = {
      hostname: 'localhost',
      port: 4000,
      path: '/api/analyze/text',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve(parsed);
        } catch (e) {
          console.error('JSON Parse Error:', e.message);
          console.error('Raw data:', data.substring(0, 200));
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const testCases = [
    { text: 'faggot nigger terrorist', expectedClass: 'hate_speech', description: 'Hate speech test' },
    { text: 'you are stupid and dumb', expectedClass: 'offensive_language', description: 'Offensive language test' },
  ];

  console.log('\n🧪 Running ML Prediction Tests\n');

  for (const test of testCases) {
    try {
      console.log(`📝 Test: ${test.description}`);
      console.log(`   Input: "${test.text}"`);
      
      const response = await testPrediction(test.text);
      
      console.log(`   ✅ Full Response:`, JSON.stringify(response, null, 2));
      
      if (response && typeof response === 'object') {
        console.log(`      - Language Type: ${response.language_type || 'N/A'}`);
        console.log(`      - Confidence: ${response.confidence ? (response.confidence * 100).toFixed(2) + '%' : 'N/A'}`);
      }
    } catch (err) {
      console.error(`   ❌ Error: ${err.message}`);
    }
    console.log('');
  }
}

main().catch(console.error);
